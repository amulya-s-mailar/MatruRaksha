package org.matruraksha.app

import android.os.Bundle
import com.getcapacitor.BridgeActivity
import org.matruraksha.app.sos.MatruSosPlugin

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // Local plugins must be registered before super.onCreate().
        registerPlugin(MatruSosPlugin::class.java)
        super.onCreate(savedInstanceState)
    }
}
