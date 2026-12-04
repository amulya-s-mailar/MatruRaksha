package org.matruraksha.app.sos

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback

/**
 * Native emergency features for MatruRaksha (JS: src/lib/sos/native.ts).
 * Direct SMS requires the SEND_SMS runtime permission. Google Play restricts SEND_SMS to approved
 * use cases — for Play distribution apply for the exception or rely on the SMS-composer fallback
 * (openSmsComposer), which needs no permission. See docs/SOS_IMPLEMENTATION.md.
 */
@CapacitorPlugin(
    name = "MatruSos",
    permissions = [Permission(alias = "sms", strings = [Manifest.permission.SEND_SMS])],
)
class MatruSosPlugin : Plugin() {
    private lateinit var store: SosStore

    override fun load() {
        store = SosStore(context)
        SosEvents.listener = { o -> notifyListeners("smsStatus", JSObject.fromJSONObject(o), true) }
    }

    override fun handleOnDestroy() {
        SosEvents.listener = null
    }

    private fun telephony(): Boolean {
        val pm = context.packageManager
        return if (Build.VERSION.SDK_INT >= 33) pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY_MESSAGING)
        else pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
    }

    private fun smsState(): String = when (getPermissionState("sms")) {
        PermissionState.GRANTED -> "granted"
        PermissionState.DENIED -> "denied"
        else -> "prompt"
    }

    @PluginMethod
    fun getCapabilities(call: PluginCall) {
        val pm = context.getSystemService(PowerManager::class.java)
        call.resolve(JSObject().apply {
            put("telephony", telephony())
            put("smsPermission", smsState())
            put("ignoringBatteryOptimizations", pm?.isIgnoringBatteryOptimizations(context.packageName) ?: false)
            put("sdkInt", Build.VERSION.SDK_INT)
        })
    }

    @PluginMethod
    fun requestSmsPermission(call: PluginCall) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            call.resolve(JSObject().put("smsPermission", "granted"))
        } else {
            requestPermissionForAlias("sms", call, "smsPermissionCallback")
        }
    }

    @PermissionCallback
    private fun smsPermissionCallback(call: PluginCall) {
        call.resolve(JSObject().put("smsPermission", smsState()))
    }

    @PluginMethod
    fun sendSos(call: PluginCall) {
        val eventId = call.getString("eventId") ?: return call.reject("eventId required")
        val message = call.getString("message") ?: return call.reject("message required")
        if (!telephony()) return call.reject("no_telephony")
        if (getPermissionState("sms") != PermissionState.GRANTED) return call.reject("permission_denied")
        val arr = call.getArray("recipients") ?: JSArray()
        val recipients = (0 until arr.length()).map { i ->
            val o = arr.getJSONObject(i)
            Recipient(o.getString("attemptId"), o.getString("phone"))
        }
        if (recipients.isEmpty()) return call.resolve(JSObject().put("started", false))
        try {
            SosSmsService.start(context, eventId, message, recipients, call.getInt("maxRetries", 3) ?: 3)
            call.resolve(JSObject().put("started", true))
        } catch (e: Exception) {
            call.reject("service_start_failed: ${e.javaClass.simpleName}")
        }
    }

    @PluginMethod
    fun getSosStatus(call: PluginCall) {
        val eventId = call.getString("eventId") ?: return call.reject("eventId required")
        call.resolve(JSObject().put("attempts", JSArray.from(store.listJson(eventId).let { a -> (0 until a.length()).map { a.get(it) }.toTypedArray() })))
    }

    @PluginMethod
    fun stopSos(call: PluginCall) {
        val eventId = call.getString("eventId") ?: return call.reject("eventId required")
        if (SosSmsService.instance != null) {
            context.startService(Intent(context, SosSmsService::class.java).setAction(SosSmsService.ACTION_STOP_EVENT).putExtra(SosSmsService.EXTRA_EVENT, eventId))
        }
        call.resolve()
    }

    @PluginMethod
    fun dial(call: PluginCall) {
        val number = call.getString("number") ?: return call.reject("number required")
        // ACTION_DIAL opens the dialer with the number filled in — no CALL_PHONE permission needed.
        val i = Intent(Intent.ACTION_DIAL, Uri.parse("tel:${Uri.encode(number)}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { context.startActivity(i); call.resolve() } catch (e: Exception) { call.reject("no_dialer") }
    }

    @PluginMethod
    fun openSmsComposer(call: PluginCall) {
        val phones = call.getArray("phones")?.toList<String>() ?: emptyList()
        val message = call.getString("message") ?: ""
        val i = Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:${phones.joinToString(";")}"))
            .putExtra("sms_body", message).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { context.startActivity(i); call.resolve() } catch (e: Exception) { call.reject("no_sms_app") }
    }

    @PluginMethod
    fun openBatteryOptimizationSettings(call: PluginCall) {
        val i = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try { context.startActivity(i); call.resolve() } catch (e: Exception) { call.reject("unavailable") }
    }
}
