package com.chairqueue.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** The queue place on the lock screen. Leaves the card up, so scripts/app/android-look.sh can take its picture. */
@RunWith(AndroidJUnit4.class)
public class LiveCardTest {

    private final Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();

    private StatusBarNotification[] cards() throws InterruptedException {
        Thread.sleep(1500);
        return app.getSystemService(NotificationManager.class).getActiveNotifications();
    }

    @Test
    public void showsChangesAndEnds() throws Exception {
        long turnAt = System.currentTimeMillis() + 24 * 60_000;
        JSONObject state = new JSONObject().put("headline", "3rd in line").put("detail", "Set off at about 3:05 pm").put("trip", "2.0 miles · 8 min by car · 38 min on foot").put("turnAt", turnAt).put("step", 1).put("stage", "waiting");
        assertTrue(LiveCard.show(app, state, "Hampton Barbers", "/queue/hampton-vale/"));
        assertEquals(1, cards().length);
        LiveCard.end(app);
        assertEquals(0, cards().length);
        assertTrue(LiveCard.show(app, state, "Hampton Barbers", "/queue/hampton-vale/"));
        LiveCard.show(app, state.put("headline", "Time to set off").put("detail", "2nd in line").put("step", 2).put("stage", "go"), "Hampton Barbers", "/queue/hampton-vale/");
        StatusBarNotification[] now = cards();
        assertEquals(1, now.length);
        Notification card = now[0].getNotification();
        assertEquals("Time to set off", card.extras.getString(Notification.EXTRA_TITLE));
        assertTrue(now[0].isOngoing());
        // Everything Android asks of a card that sits at the top of the lock screen (a Live Update).
        assertTrue(card.extras.getBoolean("android.requestPromotedOngoing"));
        assertFalse(card.extras.getBoolean(Notification.EXTRA_COLORIZED));
        // The first release of Android 16 had other rules (it wanted a coloured card) and did not show
        // Live Updates yet, so the phone's own answer counts from 16's later releases (36.1) on.
        if (Build.VERSION.SDK_INT >= 36 && Build.VERSION.SDK_INT_FULL >= 3_600_001) assertTrue("may sit at the top of the lock screen", card.hasPromotableCharacteristics());
    }
}
