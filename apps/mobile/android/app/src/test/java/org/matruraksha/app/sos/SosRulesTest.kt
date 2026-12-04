package org.matruraksha.app.sos

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SosRulesTest {
    @Test fun onlyValidIndianMobilesAreSendable() {
        assertTrue(PhoneRules.isSendable("+919845012345"))
        assertFalse(PhoneRules.isSendable("+911000000101")) // synthetic demo number
        assertFalse(PhoneRules.isSendable("9845012345"))
    }

    @Test fun statusNeverRegressesAndDeliveredIsFinal() {
        assertEquals(Status.DELIVERED, Status.next(Status.DELIVERED, Status.FAILED))
        assertEquals(Status.SENT_TO_PROVIDER, Status.next(Status.SENT_TO_PROVIDER, Status.ATTEMPTED))
        assertEquals(Status.ATTEMPTED, Status.next(Status.FAILED, Status.ATTEMPTED))
        assertEquals(Status.FAILED, Status.next(Status.SENT_TO_PROVIDER, Status.FAILED))
    }

    @Test fun deliveryReportStatus() {
        assertTrue(PhoneRules.deliveryOk(0))
        assertTrue(PhoneRules.deliveryOk(null))
        assertFalse(PhoneRules.deliveryOk(0x40))
    }

    @Test fun masking() {
        assertEquals("98xxxxxx45", PhoneRules.mask("+919845012345"))
    }
}
