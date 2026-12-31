package com.chairqueue.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.Arrays;
import org.json.JSONObject;

/**
 * The customer's place in the queue as a card that stays on the lock screen and in the notification
 * list: when to set off, about how long is left, and a bar in three parts (in the queue, setting
 * off, in the shop). The app draws the first one; the server's messages bring the changes
 * (LiveMessages). `state` is LiveState in src/lib/alerts.ts: the names must stay the same.
 */
final class LiveCard {

    private static final String CHANNEL = "place";
    private static final int ID = 4201;
    private static final int RED = Color.rgb(215, 38, 61);
    private static final int GREY = Color.rgb(190, 192, 197);
    /** With no news for this long the card takes itself away, so it can never show an old place for hours. */
    private static final long STALE = 90 * 60_000L;

    private LiveCard() {}

    static boolean show(Context context, JSONObject state, String shop, String url) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        if (!manager.areNotificationsEnabled()) return false;
        // Quiet: the turn alerts make the sound, this only shows.
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Your place in the queue", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Stays on the lock screen while you are in a queue");
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);

        String stage = state.optString("stage", "waiting");
        int step = Math.max(1, Math.min(3, state.optInt("step", 1)));
        long turnAt = state.optLong("turnAt", 0);
        boolean ahead = turnAt > System.currentTimeMillis();

        String trip = state.optString("trip");
        String text = trip.isEmpty() ? state.optString("detail") : state.optString("detail") + " · " + trip;

        NotificationCompat.ProgressStyle bar = new NotificationCompat.ProgressStyle()
            .setStyledByProgress(false)
            .setProgressSegments(Arrays.asList(part(step >= 1), part(step >= 2), part(step >= 3)))
            .setProgress(step * 100);

        NotificationCompat.Builder card = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_alert)
            .setColor(RED)
            .setContentTitle(state.optString("headline"))
            .setContentText(text)
            .setSubText(shop)
            .setStyle(bar)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setRequestPromotedOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setTimeoutAfter(STALE)
            .setContentIntent(open(context, url));
        // The phone counts down to the turn by itself, so the time left is right between messages.
        if (ahead) card.setShowWhen(true).setWhen(turnAt).setUsesChronometer(true).setChronometerCountDown(true);
        else card.setShowWhen(false);
        if ("turn".equals(stage)) card.setShortCriticalText("Now");
        else if ("go".equals(stage)) card.setShortCriticalText("Go now");
        try {
            manager.notify(ID, card.build());
            return true;
        } catch (SecurityException e) {
            return false; // notifications were switched off a moment ago
        }
    }

    static void end(Context context) {
        NotificationManagerCompat.from(context).cancel(ID);
    }

    private static NotificationCompat.ProgressStyle.Segment part(boolean reached) {
        return new NotificationCompat.ProgressStyle.Segment(100).setColor(reached ? RED : GREY);
    }

    // Opens the ticket, through the same address the app already accepts (chairqueue://queue/...).
    private static PendingIntent open(Context context, String url) {
        String path = url != null && url.matches("/queue/[a-z0-9-]{1,30}/") ? url.substring(1) : "account/";
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("chairqueue://" + path), context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, ID, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
