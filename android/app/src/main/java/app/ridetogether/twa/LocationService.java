package app.ridetogether.twa;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

import org.json.JSONObject;

/** Keeps GPS running during a ride — even with the screen off — and hands each fix to the app. */
public class LocationService extends Service {
    private static final String CHANNEL = "ride";
    private FusedLocationProviderClient fused;
    private PowerManager.WakeLock wake;

    private final LocationCallback callback = new LocationCallback() {
        @Override
        public void onLocationResult(LocationResult result) {
            Location l = result.getLastLocation();
            if (l == null) return;
            try {
                JSONObject j = new JSONObject();
                j.put("lat", l.getLatitude());
                j.put("lng", l.getLongitude());
                j.put("accuracy", l.hasAccuracy() ? l.getAccuracy() : 10);
                if (l.hasSpeed()) j.put("speed", l.getSpeed());
                if (l.hasBearing()) j.put("heading", l.getBearing());
                if (l.hasAltitude()) j.put("altitude", l.getAltitude());
                j.put("time", l.getTime());
                MainActivity.deliverLocation(j);
            } catch (Exception ignored) { }
        }
    };

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String ride = intent != null && intent.getStringExtra("ride") != null ? intent.getStringExtra("ride") : "your ride";
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Ride location sharing", NotificationManager.IMPORTANCE_LOW));
        }
        PendingIntent open = PendingIntent.getActivity(this, 0,
            new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        Notification n = b.setContentTitle("Riding: " + ride)
            .setContentText("Sharing your location with the crew")
            .setSmallIcon(R.drawable.ic_stat_ride)
            .setOngoing(true)
            .setContentIntent(open)
            .build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        else startForeground(1, n);

        if (fused == null) {
            fused = LocationServices.getFusedLocationProviderClient(this);
            LocationRequest req = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 3000)
                .setMinUpdateIntervalMillis(2000)
                .build();
            try { fused.requestLocationUpdates(req, callback, Looper.getMainLooper()); } catch (SecurityException ignored) { }
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "RideTogether:ride");
            wake.acquire(8 * 60 * 60 * 1000L); // a long ride at most; released when the ride ends
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (fused != null) fused.removeLocationUpdates(callback);
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
