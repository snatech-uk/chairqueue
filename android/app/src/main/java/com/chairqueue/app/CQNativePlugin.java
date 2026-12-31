package com.chairqueue.app;

import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.net.Uri;
import android.provider.Settings;
import android.view.ContextThemeWrapper;
import android.view.Gravity;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.view.ViewGroup;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.coordinatorlayout.widget.CoordinatorLayout;
import androidx.core.content.ContextCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.material.bottomnavigation.BottomNavigationView;
import com.google.android.material.navigation.NavigationBarView;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * ChairQueue's own Android features, called from src/lib/native.ts: the tab bar, the fingerprint or
 * face lock for staff, the queue place on the lock screen, and the phone's settings for the app.
 */
@CapacitorPlugin(name = "CQNative")
public class CQNativePlugin extends Plugin {

    private static final int LOCK = BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    private BottomNavigationView bar;
    private final List<String> names = new ArrayList<>();
    private boolean wantsBar = false;
    private boolean setting = false;

    // ---------- tab bar ----------

    @PluginMethod
    public void setTabs(PluginCall call) {
        JSArray tabs = call.getArray("tabs", new JSArray());
        String selected = call.getString("selected", "");
        getActivity()
            .runOnUiThread(() -> {
                try {
                    if (bar == null) makeBar();
                    List<String> ids = new ArrayList<>();
                    for (int i = 0; i < tabs.length(); i++) ids.add(tabs.getJSONObject(i).getString("id"));
                    setting = true;
                    Menu menu = bar.getMenu();
                    if (!ids.equals(names)) {
                        names.clear();
                        names.addAll(ids);
                        menu.clear();
                        for (int i = 0; i < tabs.length(); i++) {
                            JSONObject tab = tabs.getJSONObject(i);
                            menu.add(Menu.NONE, i + 1, i, tab.getString("label")).setIcon(icon(tab.optString("icon")));
                        }
                    }
                    int at = names.indexOf(selected);
                    // A screen that is not one of the tabs: none is lit.
                    menu.setGroupCheckable(0, at >= 0, true);
                    if (at >= 0) menu.getItem(at).setChecked(true);
                    setting = false;
                    wantsBar = true;
                    showBar();
                    bar.bringToFront();
                    bar.post(() -> {
                        float density = getContext().getResources().getDisplayMetrics().density;
                        JSObject out = new JSObject();
                        out.put("height", Math.max(0, bar.getHeight() - bar.getPaddingBottom()) / density);
                        call.resolve(out);
                    });
                } catch (JSONException e) {
                    setting = false;
                    call.reject("bad tabs");
                }
            });
    }

    @PluginMethod
    public void hideTabs(PluginCall call) {
        getActivity()
            .runOnUiThread(() -> {
                wantsBar = false;
                showBar();
                call.resolve();
            });
    }

    private void makeBar() {
        ContextThemeWrapper look = new ContextThemeWrapper(getActivity(), com.google.android.material.R.style.Theme_Material3_Light_NoActionBar);
        bar = new BottomNavigationView(look);
        int red = Color.rgb(215, 38, 61);
        ColorStateList ink = new ColorStateList(
            new int[][] { { android.R.attr.state_checked }, {} },
            new int[] { red, Color.rgb(85, 88, 94) }
        );
        bar.setItemIconTintList(ink);
        bar.setItemTextColor(ink);
        bar.setItemActiveIndicatorColor(ColorStateList.valueOf(Color.rgb(253, 236, 238)));
        bar.setItemRippleColor(ColorStateList.valueOf(Color.argb(30, 215, 38, 61)));
        bar.setBackgroundColor(Color.WHITE);
        bar.setLabelVisibilityMode(NavigationBarView.LABEL_VISIBILITY_LABELED);
        bar.setElevation(8 * getContext().getResources().getDisplayMetrics().density);
        bar.setOnItemSelectedListener(this::pressed);
        bar.setOnItemReselectedListener(this::pressed);
        CoordinatorLayout.LayoutParams at = new CoordinatorLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        at.gravity = Gravity.BOTTOM;
        View web = getBridge().getWebView();
        ((ViewGroup) web.getParent()).addView(bar, at);
        // Out of the way while the keyboard is up.
        web.getViewTreeObserver().addOnGlobalLayoutListener(this::showBar);
    }

    private boolean pressed(@NonNull MenuItem item) {
        int at = item.getItemId() - 1;
        if (!setting && at >= 0 && at < names.size()) {
            JSObject out = new JSObject();
            out.put("id", names.get(at));
            notifyListeners("tab", out);
        }
        // The page says which tab is lit once it has opened.
        return setting;
    }

    private void showBar() {
        if (bar == null) return;
        WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(bar);
        boolean typing = insets != null && insets.isVisible(WindowInsetsCompat.Type.ime());
        int want = wantsBar && !typing ? View.VISIBLE : View.GONE;
        if (bar.getVisibility() != want) bar.setVisibility(want);
    }

    private int icon(String name) {
        switch (name) {
            case "shops":
                return R.drawable.tab_shops;
            case "ticket":
                return R.drawable.tab_ticket;
            case "scan":
                return R.drawable.tab_scan;
            case "loyalty":
                return R.drawable.tab_loyalty;
            case "queue":
                return R.drawable.tab_queue;
            case "chair":
                return R.drawable.tab_chair;
            case "team":
                return R.drawable.tab_team;
            case "settings":
                return R.drawable.tab_settings;
            case "takings":
                return R.drawable.tab_takings;
            case "prices":
                return R.drawable.tab_prices;
            case "agreement":
                return R.drawable.tab_agreement;
            default:
                return R.drawable.tab_more;
        }
    }

    // ---------- fingerprint, face or the phone's own PIN ----------

    @PluginMethod
    public void canUnlock(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", BiometricManager.from(getContext()).canAuthenticate(LOCK) == BiometricManager.BIOMETRIC_SUCCESS);
        out.put("kind", "your fingerprint, face or PIN");
        call.resolve(out);
    }

    @PluginMethod
    public void unlock(PluginCall call) {
        String reason = call.getString("reason", "Unlock ChairQueue");
        getActivity()
            .runOnUiThread(() -> {
                BiometricPrompt prompt = new BiometricPrompt(
                    getActivity(),
                    ContextCompat.getMainExecutor(getContext()),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            answer(call, "ok", true);
                        }

                        @Override
                        public void onAuthenticationError(int code, @NonNull CharSequence text) {
                            answer(call, "ok", false);
                        }
                    }
                );
                prompt.authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle("ChairQueue").setSubtitle(reason).setAllowedAuthenticators(LOCK).build());
            });
    }

    // ---------- the queue place on the lock screen ----------

    @PluginMethod
    public void live(PluginCall call) {
        answer(call, "on", LiveCard.show(getContext(), call.getData(), call.getString("shop", ""), call.getString("url", "")));
    }

    @PluginMethod
    public void endLive(PluginCall call) {
        LiveCard.end(getContext());
        call.resolve();
    }

    // ---------- iPhone only: nothing to do here ----------

    @PluginMethod
    public void watchArrival(PluginCall call) {
        answer(call, "on", false);
    }

    @PluginMethod
    public void stopArrival(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void addPass(PluginCall call) {
        answer(call, "added", false);
    }

    // ---------- settings ----------

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent open = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(open);
        call.resolve();
    }

    private static void answer(PluginCall call, String key, boolean value) {
        JSObject out = new JSObject();
        out.put(key, value);
        call.resolve(out);
    }
}
