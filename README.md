# SOLARWATT CRM

A single-page client CRM for Solarwatt distribution — clients, contacts, call
logging, follow-ups, pipeline, brands, locations and a map. No backend: all
data lives in the browser's own storage on the device you open it with.

## Use it

Open the hosted address, then install it:

- Edge: menu → **Apps → Install this site as an app**
- Chrome: address-bar install icon, or menu → **Cast, save and share → Install page as app**

Once installed it opens in its own window and keeps working offline.

## Data

- Nothing is stored in this repository. No client data is ever uploaded.
- Data is per browser and per address. Moving from an older copy? Use
  **Data → Export JSON** there and **Import JSON** here.
- **Data → Choose backup folder** writes dated JSON backups to a local folder,
  and **Export JSON** gives you a manual snapshot any time.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | redirects the repo root to the app |
| `Client-CRM.html` | the CRM itself (single file, no build step) |
| `manifest.webmanifest` | app name, icons, standalone window |
| `sw.js` | offline cache |
| `icon-*.png` | app icons |

## Updating

Replace `Client-CRM.html` (and `sw.js` cache version if needed), commit, push.
GitHub Pages publishes in about a minute; reload the installed app twice —
the first load fetches the new file, the second paints it.
