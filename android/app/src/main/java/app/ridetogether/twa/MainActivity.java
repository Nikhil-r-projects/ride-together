package app.ridetogether.twa;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

/** Full-screen app: shows the live Ride Together site and adds native GPS that works with the screen off. */
public class MainActivity extends Activity {
    private static final int REQ_LOCATION = 1;
    private static MainActivity current;
    private WebView web;
    private GeolocationPermissions.Callback pendingGeo;
    private String pendingGeoOrigin;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        current = this;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(Color.parseColor("#15161C"));
        getWindow().setNavigationBarColor(Color.parseColor("#15161C"));

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#15161C"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " RideTogetherApp/1");
        web.addJavascriptInterface(new Bridge(), "RideNative");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (BuildConfig.SITE_HOST.equals(u.getHost())) return false; // our app: stay inside
                openExternal(u.toString());                                 // maps, WhatsApp, tel:, sms: …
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
                request.grant(request.getResources());
            }
        });

        askPermissions();
        handleIntent(getIntent(), saved == null);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIntent(intent, false);
    }

    /** Opens the app, an invite link, or finishes Google sign-in (ridetogether://auth-callback#…). */
    private void handleIntent(Intent intent, boolean firstLoad) {
        Uri data = intent != null ? intent.getData() : null;
        if (data != null && "ridetogether".equals(data.getScheme())) {
            String q = data.getEncodedQuery(), f = data.getEncodedFragment();
            web.loadUrl(BuildConfig.SITE_URL + (q != null ? "?" + q : "") + (f != null ? "#" + f : ""));
        } else if (data != null && BuildConfig.SITE_HOST.equals(data.getHost())) {
            web.loadUrl(data.toString());
        } else if (firstLoad) {
            web.loadUrl(BuildConfig.SITE_URL);
        }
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

    /** Native GPS fix → the web app (works while the screen is off thanks to the foreground service). */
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
        // The page decides (inside a ride, back opens the profile instead of leaving)
        web.evaluateJavascript("history.back()", null);
    }

    @Override
    protected void onDestroy() {
        if (current == this) current = null;
        web.destroy();
        super.onDestroy();
    }

    /** Called from the web app as window.RideNative.* */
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
            runOnUiThread(() -> MainActivity.this.openExternal(url));
        }
    }
}
