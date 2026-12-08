# Ride day checklist

## One-time setup (before the ride)
1. In Supabase → SQL Editor, run every file in `supabase/migrations/` that hasn't been run yet, oldest first
   (`20261203…complete_ride_features.sql`, then `20261208…rides_and_hardening.sql`).
2. Supabase → Authentication → Sign In / Providers → enable **Allow anonymous sign-ins**.
3. `npm install`, commit the updated lock file, deploy (Vercel / Netlify / Lovable).
4. Open the Supabase project the day before — free projects pause after a week without use.

## Each rider's phone (2 minutes)
- Open the link in **Chrome (Android)** or **Safari (iPhone)** → allow **Location**.
- Install it: Android "Install app" button on the home screen; iPhone Share → **Add to Home Screen**.
- iPhone: tap the locate button once on the map → allow **Motion & Orientation** (compass).
- Turn off battery saver / low-power mode for the browser — it throttles GPS.
- Phone mounted, charging if possible. The app keeps the screen on while riding.

## Dry run (10 minutes, in the car park)
- [ ] Leader creates the ride, shares the link, everyone joins and appears on the map
- [ ] Leader sets a destination → everyone sees the blue route and hears the first voice prompt
- [ ] Someone holds **Wait** → everyone gets the alert sound/vibration
- [ ] Send a chat message
- [ ] Turn on airplane mode for 30 s, ride a bit, turn it off → status pill shows Syncing, then disappears
- [ ] Tap **Finish** on one phone → ride card + timing tower + Ride Wrapped appear → share one card

## Known limits (honest list)
- Web apps can't track with the screen locked — keep it on (the app does this automatically where supported).
- Free routing servers have no uptime guarantee; there's a backup, but very rarely both can be slow.
- No live traffic (no free source exists).
