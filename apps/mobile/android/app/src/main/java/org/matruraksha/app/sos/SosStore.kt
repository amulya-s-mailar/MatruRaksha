package org.matruraksha.app.sos

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Persists SMS attempt state in SharedPreferences so results that arrive while the WebView/JS is not
 * running (app killed, screen locked) are not lost; JS reconciles via MatruSos.getSosStatus().
 */
class SosStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("matruraksha_sos", Context.MODE_PRIVATE)

    @Synchronized
    fun put(a: AttemptState) {
        val all = JSONObject(prefs.getString(a.eventId, "{}") ?: "{}")
        all.put(a.attemptId, JSONObject().apply {
            put("phone", a.phone); put("status", a.status); put("attemptCount", a.attemptCount)
            put("error", a.error ?: JSONObject.NULL); put("parts", a.parts); put("partsSent", a.partsSent); put("partsDelivered", a.partsDelivered)
        })
        prefs.edit().putString(a.eventId, all.toString()).apply()
        prefs.edit().putLong("ts_${a.eventId}", System.currentTimeMillis()).apply()
    }

    @Synchronized
    fun get(eventId: String, attemptId: String): AttemptState? {
        val o = JSONObject(prefs.getString(eventId, "{}") ?: "{}").optJSONObject(attemptId) ?: return null
        return AttemptState(eventId, attemptId, o.optString("phone"), o.optString("status"), o.optInt("attemptCount"),
            if (o.isNull("error")) null else o.optString("error"), o.optInt("parts", 1), o.optInt("partsSent"), o.optInt("partsDelivered"))
    }

    @Synchronized
    fun list(eventId: String): List<AttemptState> {
        val all = JSONObject(prefs.getString(eventId, "{}") ?: "{}")
        return all.keys().asSequence().mapNotNull { get(eventId, it) }.toList()
    }

    fun toJson(a: AttemptState): JSONObject = JSONObject().apply {
        put("eventId", a.eventId); put("attemptId", a.attemptId); put("status", a.status); put("attemptCount", a.attemptCount)
        if (a.error != null) put("error", a.error)
    }

    fun listJson(eventId: String): JSONArray = JSONArray().apply { list(eventId).forEach { put(toJson(it)) } }

    /** Drop records older than 30 days. */
    @Synchronized
    fun prune() {
        val cutoff = System.currentTimeMillis() - 30L * 24 * 3600 * 1000
        val editor = prefs.edit()
        prefs.all.keys.filter { it.startsWith("ts_") }.forEach { k ->
            if (prefs.getLong(k, 0) < cutoff) { editor.remove(k); editor.remove(k.removePrefix("ts_")) }
        }
        editor.apply()
    }
}
