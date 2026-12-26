package com.chairqueue.app;

import android.content.res.AssetManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(CQNativePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Before the first page is asked for: super.onCreate only queues it.
        getBridge()
            .setWebViewClient(
                new BridgeWebViewClient(getBridge()) {
                    @Override
                    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                        return super.shouldInterceptRequest(view, page(request));
                    }
                }
            );
    }

    /**
     * ChairQueue has a page for each screen (not one page that changes), so "/account/" is
     * account/index.html. A shop added since this copy of the app was made has no page of its own
     * and uses the stand-in one, which reads the shop from the address.
     */
    private WebResourceRequest page(WebResourceRequest request) {
        Uri url = request.getUrl();
        if (!"localhost".equals(url.getHost()) || !"https".equals(url.getScheme())) return request;
        List<String> parts = url.getPathSegments();
        if (parts.isEmpty() || parts.contains("..") || parts.get(parts.size() - 1).contains(".") || parts.get(0).startsWith("_capacitor")) return request;
        String path = String.join("/", parts) + "/index.html";
        if (!exists(path)) {
            boolean shop = parts.size() == 2 && ("queue".equals(parts.get(0)) || "try".equals(parts.get(0)));
            if (!shop) return request;
            path = parts.get(0) + "/any-shop/index.html";
        }
        Uri to = url.buildUpon().path("/" + path).build();
        return new WebResourceRequest() {
            @Override
            public Uri getUrl() {
                return to;
            }

            @Override
            public boolean isForMainFrame() {
                return request.isForMainFrame();
            }

            @Override
            public boolean isRedirect() {
                return request.isRedirect();
            }

            @Override
            public boolean hasGesture() {
                return request.hasGesture();
            }

            @Override
            public String getMethod() {
                return request.getMethod();
            }

            @Override
            public Map<String, String> getRequestHeaders() {
                return request.getRequestHeaders();
            }
        };
    }

    private boolean exists(String path) {
        try (InputStream in = getAssets().open("public/" + path, AssetManager.ACCESS_STREAMING)) {
            return true;
        } catch (IOException e) {
            return false;
        }
    }
}
