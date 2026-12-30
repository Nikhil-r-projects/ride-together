package app.ridetogether.twa;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.WindowManager;

import androidx.annotation.NonNull;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;

/**
 * mapz Android app. Every screen is packaged INSIDE the APK (assets/www) and served from
 * https://appassets.androidplatform.net — nothing is loaded from the website, so it opens
 * instantly and works with no internet. Native extras: background GPS service, real Android
 * notifications, Google sign-in via deep link, system back button.
 */
public class MainActivity extends Activity {
    static final String APP_HOST = "appassets.androidplatform.net";
    static final String APP_URL = "https://" + APP_HOST + "/";
    private static final int REQ_LOCATION = 1;
    private static final String CHANNEL_ALERTS = "alerts";
    private static MainActivity current;

    private WebView web;
    private WebViewAssetLoader assets;
    private GeolocationPermissions.Callback pendingGeo;
    private String pendingGeoOrigin;
    private int notifyId = 100;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        current = this;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(Color.parseColor("#15161C"));
        getWindow().setNavigationBarColor(Color.parseColor("#15161C"));
        createChannels();

        // The packaged app: /assets/www/** served as https://appassets.androidplatform.net/**
        assets = new WebViewAssetLoader.Builder()
                .setDomain(APP_HOST)
                .addPathHandler("/", new SpaHandler(this))
                .build();

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#15161C"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " RideTogetherApp/1 mapz/" + BuildConfig.VERSION_CODE);
        web.addJavascriptInterface(new Bridge(), "RideNative");

        // The offline map cache (service worker) is served from the packaged files too
        if (Build.VERSION.SDK_INT >= 24) {
            ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) {
                    return assets.shouldInterceptRequest(request.getUrl());
                }
            });
        }

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assets.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (APP_HOST.equals(u.getHost())) return false;   // our own screens
                openExternal(u.toString());                       // maps, WhatsApp, tel:, sms:, Google sign-in …
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (hasLocationPermission()) { cb.invoke(origin, true, false); return; }
                pendingGeo = cb; pendingGeoOrigin = origin;
                askPermissions();
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                // only our own packaged pages may ask (e.g. for audio)
                if (APP_HOST.equals(request.getOrigin().getHost())) request.grant(request.getResources());
                else request.deny();
            }
        });

        askPermissions();
        handleIntent(getIntent(), saved == null);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent, false);
    }

    /** Opens the app, a ride invite link, or finishes Google sign-in (ridetogether://auth-callback#…). */
    private void handleIntent(Intent intent, boolean firstLoad) {
        Uri data = intent != null ? intent.getData() : null;
        String target = null;
        if (data != null && "ridetogether".equals(data.getScheme())) {
            String q = data.getEncodedQuery(), f = data.getEncodedFragment();
            target = APP_URL + (q != null ? "?" + q : "") + (f != null ? "#" + f : "");
        } else if (data != null && "https".equals(data.getScheme()) && BuildConfig.SITE_HOST.equals(data.getHost())) {
            // an invite link to the website → same screen inside the app
            String path = data.getEncodedPath() != null ? data.getEncodedPath() : "/";
            String q = data.getEncodedQuery();
            target = "https://" + APP_HOST + path + (q != null ? "?" + q : "");
        } else if (firstLoad) {
            target = APP_URL;
        }
        if (target != null) web.loadUrl(target);
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void askPermissions() {
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.POST_NOTIFICATIONS}, REQ_LOCATION);
        } else if (Build.VERSION.SDK_INT >= 23) {
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOCATION);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if (pendingGeo != null) {
            pendingGeo.invoke(pendingGeoOrigin, hasLocationPermission(), false);
            pendingGeo = null;
        }
    }

    private void openExternal(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception ignored) { }
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ALERTS, "Ride alerts", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("SOS, wait-for-me and chat messages from your crew");
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[]{0, 400, 120, 400, 120, 400});
        getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }

    private void showNotification(String title, String body, boolean urgent) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        android.app.Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new android.app.Notification.Builder(this, CHANNEL_ALERTS)
                : new android.app.Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat_ride)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new android.app.Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(pi);
        if (urgent) b.setCategory(android.app.Notification.CATEGORY_ALARM);
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        nm.notify(urgent ? 1 : (notifyId = notifyId >= 200 ? 100 : notifyId + 1), b.build());
    }

    /** Native GPS fix → the app (works while the screen is off thanks to the foreground service). */
    static void deliverLocation(JSONObject fix) {
        final MainActivity a = current;
        if (a == null || a.web == null) return;
        final String js = "window.dispatchEvent(new CustomEvent('native-location',{detail:" + fix.toString() + "}))";
        a.runOnUiThread(() -> a.web.evaluateJavascript(js, null));
    }

    @Override
    protected void onPause() {
        super.onPause();
        // Deliberately NOT pausing the WebView: the ride (sharing, chat, alerts) keeps running.
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.resumeTimers();
    }

    @Override
    public void onBackPressed() {
        // The screen decides (inside a ride, back opens the profile). On the first screen, leave the app.
        web.evaluateJavascript("(function(){if(window.history.length>1){window.history.back();return true}return false})()",
                handled -> { if (!"true".equals(handled)) moveTaskToBack(true); });
    }

    @Override
    protected void onDestroy() {
        if (current == this) current = null;
        web.destroy();
        super.onDestroy();
    }

    /** Called from the app as window.RideNative.* */
    private class Bridge {
        @JavascriptInterface
        public void startTracking(String rideName) {
            if (!hasLocationPermission()) { runOnUiThread(MainActivity.this::askPermissions); return; }
            Intent i = new Intent(MainActivity.this, LocationService.class).putExtra("ride", rideName);
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
        }

        @JavascriptInterface
        public void stopTracking() {
            stopService(new Intent(MainActivity.this, LocationService.class));
        }

        @JavascriptInterface
        public void openExternal(String url) {
            if (url == null) return;
            String u = url.trim().toLowerCase();
            // only links that make sense to hand to another app
            if (u.startsWith("https://") || u.startsWith("tel:") || u.startsWith("sms:") || u.startsWith("mailto:")
                    || u.startsWith("geo:") || u.startsWith("whatsapp:")) {
                runOnUiThread(() -> MainActivity.this.openExternal(url));
            }
        }

        @JavascriptInterface
        public void notify(String title, String body, boolean urgent) {
            runOnUiThread(() -> showNotification(title == null ? "mapz" : title, body == null ? "" : body, urgent));
        }

        @JavascriptInterface
        public int appBuild() {
            return BuildConfig.VERSION_CODE;
        }
    }

    /** Serves packaged files; any app route without a file (e.g. /session) gets index.html. */
    private static class SpaHandler implements WebViewAssetLoader.PathHandler {
        private final Context ctx;
        SpaHandler(Context ctx) { this.ctx = ctx; }

        @Override
        public WebResourceResponse handle(@NonNull String path) {
            String p = path.isEmpty() ? "index.html" : path;
            WebResourceResponse r = open(p);
            if (r == null && !p.substring(p.lastIndexOf('/') + 1).contains(".")) r = open("index.html");
            return r;
        }

        private WebResourceResponse open(String p) {
            if (p.contains("..")) return null;
            try {
                InputStream in = ctx.getAssets().open("www/" + p);
                String mime = mime(p);
                WebResourceResponse r = new WebResourceResponse(mime, mime.startsWith("text/") || mime.endsWith("javascript") || mime.endsWith("json") ? "utf-8" : null, in);
                java.util.Map<String, String> h = new java.util.HashMap<>();
                h.put("Cache-Control", p.startsWith("assets/") ? "public, max-age=31536000, immutable" : "no-cache");
                if (p.equals("sw.js")) h.put("Service-Worker-Allowed", "/");
                r.setResponseHeaders(h);
                return r;
            } catch (IOException e) {
                return null;
            }
        }

        private static String mime(String p) {
            String e = p.substring(p.lastIndexOf('.') + 1).toLowerCase();
            switch (e) {
                case "html": return "text/html";
                case "js": case "mjs": return "application/javascript";
                case "css": return "text/css";
                case "json": case "webmanifest": return "application/json";
                case "svg": return "image/svg+xml";
                case "png": return "image/png";
                case "jpg": case "jpeg": return "image/jpeg";
                case "webp": return "image/webp";
                case "ico": return "image/x-icon";
                case "woff2": return "font/woff2";
                case "woff": return "font/woff";
                case "ttf": return "font/ttf";
                case "wasm": return "application/wasm";
                case "mp3": return "audio/mpeg";
                case "txt": return "text/plain";
                default: return "application/octet-stream";
            }
        }
    }
}
