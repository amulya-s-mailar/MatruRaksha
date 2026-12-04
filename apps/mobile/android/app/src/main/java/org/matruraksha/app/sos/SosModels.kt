package org.matruraksha.app.sos

/** Delivery states — identical names to the TypeScript DeliveryStatus enum. */
object Status {
    const val QUEUED = "QUEUED"
    const val ATTEMPTED = "ATTEMPTED"
    const val SENT_TO_PROVIDER = "SENT_TO_PROVIDER"
    const val DELIVERED = "DELIVERED"
    const val FAILED = "FAILED"

    private val rank = mapOf(FAILED to 0, QUEUED to 1, ATTEMPTED to 2, SENT_TO_PROVIDER to 3, DELIVERED to 4)

    /** Same rule as shared/nextDeliveryStatus: never regress; DELIVERED is final; failure wins otherwise; retry after failure allowed. */
    fun next(current: String, incoming: String): String {
        if (current == DELIVERED) return current
        if (incoming == FAILED) return FAILED
        if (current == FAILED) return incoming
        return if ((rank[incoming] ?: 0) >= (rank[current] ?: 0)) incoming else current
    }
}

data class Recipient(val attemptId: String, val phone: String)

data class AttemptState(
    val eventId: String,
    val attemptId: String,
    val phone: String,
    var status: String = Status.QUEUED,
    var attemptCount: Int = 0,
    var error: String? = null,
    var parts: Int = 1,
    var partsSent: Int = 0,
    var partsDelivered: Int = 0,
)

object PhoneRules {
    private val e164India = Regex("^\\+91[6-9]\\d{9}$")

    /** Only valid Indian mobile numbers in +91 form are ever passed to SmsManager. */
    fun isSendable(phone: String): Boolean = e164India.matches(phone)

    fun mask(phone: String): String {
        val d = phone.filter { it.isDigit() }.takeLast(10)
        return if (d.length < 4) "x".repeat(d.length) else d.take(2) + "x".repeat(d.length - 4) + d.takeLast(2)
    }

    /** GSM TP-Status 0x00..0x1F = "short message transaction completed" (delivered). */
    fun deliveryOk(tpStatus: Int?): Boolean = tpStatus == null || tpStatus in 0x00..0x1F
}
