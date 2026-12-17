# pwrlive Europe

Live map of Europe's power grid (React + Vite). Click a country to select it; double-click (or "Open live dashboard →") zooms in and opens a full-screen 1920×1080 livestream-style dashboard for that country (good for OBS / TV). Esc or "← Europe" returns; clicking a neighbour on the dashboard map switches country. Deep links: `/#fr`, `/#at`, …

Shows load, generation mix, renewables share, day-ahead price (today + tomorrow), physical cross-border flows (arrows on the map) and Continental-Europe grid frequency. The live sound (pitch follows the deviation from 50 Hz, starts muted) is only on the dashboard.

## Run locally
    npm install
    npm run dev

`npm run dev` and `npm run preview` also run the `/api` functions (see `vite.config.js`), so local development gets the same live data as Vercel. Upstream errors are printed in the terminal as `[api/ec] …`.

## Deploy to Vercel
Push this folder to a Git repo and import it in Vercel (framework: Vite, auto-detected), or run `npx vercel`.
`api/ec.js` becomes a serverless proxy at `/api/ec`: it avoids CORS issues and lets Vercel's CDN cache responses,
so all viewers share upstream requests (the public API allows ~2 requests/min per endpoint).

## Notes
- Data: Energy-Charts / Fraunhofer ISE (CC BY 4.0), based on ENTSO-E Transparency. Please keep the attribution.
- Some day-ahead prices on Energy-Charts are licensed for private/internal use only – check the `license_info` field before running a commercial site.
- No fake data: if a source has nothing for a country (or can't be reached) the app shows "n/a" with the reason. Only the frequency meter falls back to a clearly labelled SIMULATED signal.
- CO₂ intensity is a rough estimate from the generation mix.

## Dashboard map layers
- **Power plants & flows:** plant locations from the WRI Global Power Plant Database v1.3 (2021, CC BY 4.0), rebuilt with
  `python scripts/build_plants.py global_power_plant_database.csv src/plants.json`. The 2021 data can still list plants that have
  closed since (German nuclear is removed). Labels are placed without overlaps; every marker shows its details on hover.
- **Sun, clouds & wind:** live current weather for each country's main cities from Open-Meteo (`api/weather.js` proxies and caches it).
  Open-Meteo's free API is for non-commercial use; see open-meteo.com for commercial plans.
- With **Auto** on, the map switches layers every 20 s. Wind streaks drift in the measured mean wind direction.
- **Live sound** (dashboard only): a calm pad that glides a few semitones with the deviation from 50 Hz.
