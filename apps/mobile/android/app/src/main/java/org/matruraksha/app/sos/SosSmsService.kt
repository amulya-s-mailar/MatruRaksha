package org.matruraksha.app.sos

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.telephony.SmsManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import org.json.JSONArray
import org.matruraksha.app.MainActivity
import org.matruraksha.app.R

/**
 * Short foreground service that sends the emergency SMS and retries failures, so delivery continues
 * when the user locks the screen or leaves the app. Uses the "shortService" type (Android 14+, ~3 min,
 * no special permission) — enough for up to 3 attempts per recipient.
 *
 * Statuses are honest: SENT_TO_PROVIDER only when the carrier accepted all parts (sent PendingIntent
 * RESULT_OK), DELIVERED only when delivery reports for all parts were received.
 */
class SosSmsService : Service() {
    companion object {
        const val EXTRA_EVENT = "eventId"
        const val EXTRA_MESSAGE = "message"
        const val EXTRA_RECIPIENTS = "recipients"
        const val EXTRA_MAX_RETRIES = "maxRetries"
        const val ACTION_STOP_EVENT = "org.matruraksha.app.sos.STOP_EVENT"
        private const val CHANNEL = "sos_service"
        private const val NOTIF_ID = 4108
        private const val RETRY_DELAY_MS = 20_000L
        private const val TAG = "MatruSos"

        @Volatile
        var instance: SosSmsService? = null

        fun start(context: Context, eventId: String, message: String, recipients: List<Recipient>, maxRetries: Int) {
            val arr = JSONArray().apply { recipients.forEach { put(org.json.JSONObject().put("attemptId", it.attemptId).put("phone", it.phone)) } }
            val i = Intent(context, SosSmsService::class.java)
                .putExtra(EXTRA_EVENT, eventId).putExtra(EXTRA_MESSAGE, message)
                .putExtra(EXTRA_RECIPIENTS, arr.toString()).putExtra(EXTRA_MAX_RETRIES, maxRetries)
            androidx.core.content.ContextCompat.startForegroundService(context, i)
        }
    }

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var store: SosStore
    private val messages = mutableMapOf<String, String>()
    private val maxRetries = mutableMapOf<String, Int>()
    private val stoppedEvents = mutableSetOf<String>()
    private var requestCode = 1000

    override fun onCreate() {
        super.onCreate()
        instance = this
        store = SosStore(this)
        createChannel()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startInForeground()
        if (intent?.action == ACTION_STOP_EVENT) {
            intent.getStringExtra(EXTRA_EVENT)?.let { stoppedEvents.add(it) }
            maybeStop()
            return START_NOT_STICKY
        }
        val eventId = intent?.getStringExtra(EXTRA_EVENT) ?: return START_NOT_STICKY.also { maybeStop() }
        val message = intent.getStringExtra(EXTRA_MESSAGE) ?: return START_NOT_STICKY.also { maybeStop() }
        val arr = JSONArray(intent.getStringExtra(EXTRA_RECIPIENTS) ?: "[]")
        messages[eventId] = message
        maxRetries[eventId] = intent.getIntExtra(EXTRA_MAX_RETRIES, 3).coerceIn(1, 5)
        stoppedEvents.remove(eventId)
        for (k in 0 until arr.length()) {
            val o = arr.getJSONObject(k)
            val existing = store.get(eventId, o.getString("attemptId"))
            val a = existing ?: AttemptState(eventId, o.getString("attemptId"), o.getString("phone"))
            send(a)
        }
        return START_NOT_STICKY
    }

    private fun smsManager(): SmsManager =
        if (Build.VERSION.SDK_INT >= 31) getSystemService(SmsManager::class.java) else @Suppress("DEPRECATION") SmsManager.getDefault()

    private fun send(a: AttemptState) {
        if (a.eventId in stoppedEvents) return
        if (!PhoneRules.isSendable(a.phone)) {
            update(a.copy(status = Status.FAILED, error = "invalid_number"))
            return
        }
        val text = messages[a.eventId] ?: return
        try {
            val sms = smsManager()
            val parts = sms.divideMessage(text)
            a.parts = parts.size
            a.partsSent = 0
            a.partsDelivered = 0
            a.attemptCount += 1
            a.status = Status.next(a.status, Status.ATTEMPTED)
            a.error = null
            update(a)
            val sent = ArrayList<PendingIntent>()
            val delivered = ArrayList<PendingIntent>()
            for (p in parts.indices) {
                sent.add(resultIntent(SmsResultReceiver.ACTION_SENT, a, p))
                delivered.add(resultIntent(SmsResultReceiver.ACTION_DELIVERED, a, p))
            }
            sms.sendMultipartTextMessage(a.phone, null, parts, sent, delivered)
            Log.i(TAG, "SOS SMS handed to SmsManager for ${PhoneRules.mask(a.phone)} (attempt ${a.attemptCount})")
        } catch (e: Exception) {
            onFailure(a, e.javaClass.simpleName)
        }
    }

    private fun resultIntent(action: String, a: AttemptState, part: Int): PendingIntent {
        val i = Intent(this, SmsResultReceiver::class.java).setAction(action)
            .putExtra(EXTRA_EVENT, a.eventId).putExtra("attemptId", a.attemptId).putExtra("part", part).putExtra("attemptNo", a.attemptCount)
        return PendingIntent.getBroadcast(this, requestCode++, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    /** Called by SmsResultReceiver when a part failed to send. */
    fun onFailure(a: AttemptState, error: String) {
        val max = maxRetries[a.eventId] ?: 3
        update(a.copy(status = Status.FAILED, error = error))
        if (a.attemptCount < max && a.eventId !in stoppedEvents) {
            handler.postDelayed({ store.get(a.eventId, a.attemptId)?.let { if (it.status == Status.FAILED) send(it) } }, RETRY_DELAY_MS)
        } else {
            maybeStop()
        }
    }

    fun update(a: AttemptState) {
        store.put(a)
        SosEvents.emit(store.toJson(a))
        maybeStop()
    }

    /** Stop once nothing is pending (all attempts sent, delivered or permanently failed). */
    fun maybeStop() {
        handler.removeCallbacks(stopRunnable)
        handler.postDelayed(stopRunnable, 1500)
    }

    private val stopRunnable = Runnable {
        val pending = messages.keys.filter { it !in stoppedEvents }.flatMap { store.list(it) }.any { a ->
            a.status == Status.QUEUED || a.status == Status.ATTEMPTED || (a.status == Status.FAILED && a.attemptCount < (maxRetries[a.eventId] ?: 3) && a.error != "invalid_number")
        }
        if (!pending) {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        // shortService time limit reached (Android 14+): persist and stop cleanly.
        Log.w(TAG, "SOS short service timed out")
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        instance = null
        handler.removeCallbacksAndMessages(null)
        store.prune()
        super.onDestroy()
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "Emergency SOS sending", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Shown while MatruRaksha is sending emergency SMS"
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            })
        }
    }

    private fun startInForeground() {
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_matruraksha)
            .setContentTitle("MatruRaksha SOS")
            .setContentText("Sending emergency SMS… Call 108 if you need an ambulance.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(open)
            .build()
        val type = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE else 0
        ServiceCompat.startForeground(this, NOTIF_ID, n, type)
    }
}
