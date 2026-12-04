package org.matruraksha.app.sos

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.telephony.SmsManager
import android.telephony.SmsMessage

/**
 * Receives SmsManager "sent" and "delivered" callbacks. Works even if the service already stopped,
 * because state lives in SosStore. Delivery reports depend on the carrier and may never arrive —
 * in that case the attempt honestly stays SENT_TO_PROVIDER.
 */
class SmsResultReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_SENT = "org.matruraksha.app.sos.SMS_SENT"
        const val ACTION_DELIVERED = "org.matruraksha.app.sos.SMS_DELIVERED"
    }

    override fun onReceive(context: Context, intent: Intent) {
        val store = SosStore(context)
        val eventId = intent.getStringExtra(SosSmsService.EXTRA_EVENT) ?: return
        val attemptId = intent.getStringExtra("attemptId") ?: return
        val attemptNo = intent.getIntExtra("attemptNo", 0)
        val a = store.get(eventId, attemptId) ?: return
        if (attemptNo != a.attemptCount) return // stale callback from an earlier attempt

        when (intent.action) {
            ACTION_SENT -> {
                if (resultCode == Activity.RESULT_OK) {
                    a.partsSent += 1
                    if (a.partsSent >= a.parts) a.status = Status.next(a.status, Status.SENT_TO_PROVIDER)
                    publish(context, store, a)
                } else {
                    val err = when (resultCode) {
                        SmsManager.RESULT_ERROR_NO_SERVICE -> "no_service"
                        SmsManager.RESULT_ERROR_RADIO_OFF -> "radio_off"
                        SmsManager.RESULT_ERROR_NULL_PDU -> "null_pdu"
                        SmsManager.RESULT_ERROR_GENERIC_FAILURE -> "generic_failure"
                        else -> "sms_error_$resultCode"
                    }
                    val svc = SosSmsService.instance
                    if (svc != null) svc.onFailure(a, err) else publish(context, store, a.copy(status = Status.FAILED, error = err))
                }
            }
            ACTION_DELIVERED -> {
                val pdu = intent.getByteArrayExtra("pdu")
                val status: Int? = try {
                    if (pdu == null) null
                    else if (Build.VERSION.SDK_INT >= 23) SmsMessage.createFromPdu(pdu, intent.getStringExtra("format"))?.status
                    else @Suppress("DEPRECATION") SmsMessage.createFromPdu(pdu)?.status
                } catch (_: Exception) { null }
                if (resultCode == Activity.RESULT_OK && PhoneRules.deliveryOk(status)) {
                    a.partsDelivered += 1
                    if (a.partsDelivered >= a.parts) a.status = Status.next(a.status, Status.DELIVERED)
                    publish(context, store, a)
                } else if (status != null && status >= 0x40) {
                    // permanent delivery error reported by the network
                    publish(context, store, a.copy(status = Status.next(a.status, Status.FAILED), error = "delivery_failed_$status"))
                }
            }
        }
    }

    private fun publish(context: Context, store: SosStore, a: AttemptState) {
        val svc = SosSmsService.instance
        if (svc != null) svc.update(a) else {
            store.put(a)
            SosEvents.emit(store.toJson(a))
        }
    }
}
