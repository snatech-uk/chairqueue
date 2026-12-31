package com.chairqueue.app;

import androidx.annotation.NonNull;
import com.google.firebase.messaging.RemoteMessage;
import io.capawesome.capacitorjs.plugins.firebase.messaging.MessagingService;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Messages from the server. One that holds a `card` changes the queue place on the lock screen,
 * even while the app is closed (functions/turn-alerts.js, sendLive); everything else goes on to the
 * messaging plugin as before.
 */
public class LiveMessages extends MessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        String card = message.getData().get("card");
        if (card == null) {
            super.onMessageReceived(message);
        } else if ("end".equals(card)) {
            LiveCard.end(this);
        } else {
            try {
                LiveCard.show(this, new JSONObject(card), message.getData().get("shop"), message.getData().get("url"));
            } catch (JSONException e) {
                // Not one of ours: the card stays as it was.
            }
        }
    }
}
