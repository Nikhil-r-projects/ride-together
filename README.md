<div align="center">
  
# 🏍️ Ride Together 🚴‍♂️

> **The ultimate real-time companion app for group rides, road trips, and cycling adventures.**

[![React](https://img.shields.io/badge/React-18-blue.svg)](https://reactjs.org/)
[![Vite](https://img.shields.io/badge/Vite-5-purple.svg)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38B2AC.svg)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Realtime-green.svg)](https://supabase.com/)

</div>

---

## 🤔 What is this?
**Ride Together** is a highly interactive, collaborative mapping and communication web application. Think of it as a blend of Google Maps and a group chat, specifically tailored for group travel. It tracks every member of your group in real-time on a shared map, provides turn-by-turn navigation, tracks ride telemetry (like speed and distance), and allows seamless text and voice communication—all from a single, beautiful dashboard.

## 🌍 Where is it used?
- **Motorcycle & Car Convoys:** Keep track of who is leading and who is trailing. If someone takes a wrong turn or falls behind, the whole group can see it immediately.
- **Cycling Clubs:** Track average speed, share route goals, and set group waypoints.
- **Road Trips with Friends:** Share a live route and communicate easily without calling everyone individually or getting lost.
- **Off-road Adventures:** With built-in compass widgets and advanced map controls, navigate confidently even when roads aren't clearly marked.

## 👥 Who is it for?
- **Bikers & Motorcycle Enthusiasts** navigating twisty roads together.
- **Cycling Groups & Marathon Trainers** monitoring group pacing.
- **Event Organizers** coordinating mobile teams across a city.
- **Families & Friends** traveling in multiple vehicles to the same destination.

---

## ✨ Key Features

- 🧭 **Google-Maps-style navigation:** rotate (two fingers) and tilt the map, 3D buildings, heading-up compass mode, a blue dot with a direction beam, real road-name turn-by-turn, "Then…" hints, voice guidance, automatic rerouting when you go off route, and arrival alerts.
- 🗺️ **Map details:** vector map with shops, landmarks and building outlines (OpenFreeMap); Default / Light / Satellite / Terrain layers. Tap any place or long-press anywhere for Directions, Add stop and Share.
- 🗺️ **Live Group Map & Tracking:** See exactly where everyone in your group is in real-time on an interactive Leaflet map.
- 🗣️ **Built-in Voice & Text Chat:** Communicate seamlessly with your convoy without switching between messaging apps.
- 🧭 **Turn-by-turn Navigation:** Integrated routing with waypoint management and navigation search.
- 🚨 **Alerts & SOS System:** Quick-access alert buttons to notify the group of hazards, sudden stops, pit stops, or emergencies.
- 📊 **Ride Telemetry:** Track real-time stats including your current speed, session duration, and ride history.
- ⛅ **Weather Widget:** Stay informed about the environmental conditions on your active route.
- 👤 **Live Rider Status:** Instantly know if a rider is active, stopped, or disconnected from the network.

---

## 🛠️ Tech Stack

This project is built using modern web development standards for maximum performance, real-time sync, and a responsive, app-like UI:

- **Frontend Framework:** React 18 + Vite (TypeScript)
- **Styling:** Tailwind CSS + shadcn/ui for a premium, accessible user interface
- **Mapping & Routing:** MapLibre GL + OpenFreeMap vector tiles (free, no key), Esri imagery, OpenTopoMap, OSRM routing, Nominatim search, Open-Meteo weather
- **Backend & Realtime:** Supabase (PostgreSQL, Authentication, Real-time WebSockets for live group tracking)
- **State Management:** Zustand & React Query

---

## 🚀 Getting Started

Want to run *Ride Together* locally or contribute to the code? Follow these simple steps:

### 1. Prerequisites
Make sure you have [Node.js](https://nodejs.org/) installed on your machine.

### 2. Clone & Install
```bash
# Clone the repository
git clone <YOUR_GIT_URL>

# Navigate into the project directory
cd ride-together

# Install dependencies
npm install
```

### 3. Environment Setup
Copy the `.env.example` file to create your own `.env` file:
```bash
cp .env.example .env
```

Fill in the necessary variables in your `.env` file to connect to required services:

| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_SUPABASE_URL` | Yes | Your Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Yes | Your Supabase anon/public key |
| `VITE_SUPABASE_PROJECT_ID` | Yes | Your Supabase project ID |
| `VITE_MAPMYINDIA_API_KEY` | No | MapMyIndia REST API key (routing/nearby). App falls back to OSRM if missing. |
| `VITE_MAPMYINDIA_ATLAS_KEY` | No | MapMyIndia Atlas token (search). App falls back to Nominatim if missing. |
| `VITE_MAPBOX_TOKEN` | No | Mapbox token for custom map tiles. App falls back to OpenStreetMap. |

### 3b. Supabase setup (one time)
1. **Run the migrations** in `supabase/migrations/` (Supabase dashboard → SQL Editor, oldest first, or `supabase db push`).
2. **Enable anonymous sign-ins:** Authentication → Sign In / Providers → *Allow anonymous sign-ins*. Riders just type a name — no email or password.

### How a ride works
1. Enter your name → **Start New Group** creates a ride and makes you the leader.
2. Tap **Share** in the header to send the invite link (`/session?code=XXXXXX`) or the 6-letter code.
3. Friends open the link or type the code under **Join a Ride** — everyone appears live on the map. Recording starts automatically (Settings → Auto-record).
4. The leader picks the destination (search, tap a place, or long-press the map); everyone gets the road route, voice turn-by-turn, ETA and an F1-style "gap to leader".
5. **SOS** / **Wait** (hold the button) alert every rider instantly with your location.
6. Tap **Finish** → you get a shareable ride card (route coloured by speed + stats), a **timing tower** with sector times (purple = fastest of the group), and **Ride Wrapped** award cards (🐇 Rabbit, 🐢 Tortoise, 💜 Purple Patch, ✋ Wait-for-me King…) — each shareable to WhatsApp/Instagram, or skip.
7. **Your rides** keeps every ride (on the phone, and in the cloud when signed in).

### Reliability built in
- Ride track saved on the phone every few points — a crash, closed tab or dead battery never loses the ride; reopening resumes it.
- No signal? GPS points queue on the phone and upload when the network returns (status pill shows Offline / Syncing).
- Screen stays on while riding (browsers pause GPS when the phone locks).
- Backup routing server, 12 s timeouts, stale-response guard, error screen instead of a blank page.
- Installable app (PWA) with offline app shell and cached map tiles for places you've already seen.

### Tests
```sh
npm test   # ride stats, F1 sectors (incl. out-and-back), route snapping, voice prompts
```

### 4. Run the App
```bash
# Start the development server with hot-reloading
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser to launch the dashboard and start riding!

---

## 🌐 Deployment
This project is pre-configured for frictionless deployment. It includes configuration files for the most popular modern hosting platforms:
- **Vercel** (`vercel.json`)
- **Netlify** (`netlify.toml`)

Alternatively, you can deploy it directly via [Lovable](https://lovable.dev/) by clicking **Share -> Publish** in the Lovable platform.

---

## 🤝 Contributing
Contributions, issues, and feature requests are highly welcome! Whether you're adding a new map feature, improving UI, or fixing a bug, feel free to dive into the codebase. 

## 📝 License
This project is available under standard open-source guidelines. 

---
*Built for the open road. Let's Ride Together.*
