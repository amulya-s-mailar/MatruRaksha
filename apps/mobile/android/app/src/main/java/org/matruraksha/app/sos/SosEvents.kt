package org.matruraksha.app.sos

import org.json.JSONObject

/** Bridge from the service / broadcast receiver to the Capacitor plugin (when the app is running). */
object SosEvents {
    @Volatile
    var listener: ((JSONObject) -> Unit)? = null

    fun emit(o: JSONObject) {
        try { listener?.invoke(o) } catch (_: Throwable) { /* plugin gone */ }
    }
}
