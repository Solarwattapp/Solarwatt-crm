# SOLARWATT CRM

A single-page client CRM for Solarwatt distribution — clients, contacts, call
logging, follow-ups, pipeline, brands, locations and a map. GitHub Pages hosts
the app only. After Google sign-in, one JSON file in Drive is the shared copy
for the PC, the phone, and the assistant. Each browser still keeps a local cache.

## Use it

Open the hosted address, then install it:

- Edge: menu → **Apps → Install this site as an app**
- Chrome: address-bar install icon, or menu → **Cast, save and share → Install page as app**

Once installed it opens in its own window and keeps working offline.

## Data

- Nothing is stored in this repository. No client data, backups, Client IDs or
  tokens are committed.
- **Settings → Google Drive sync**: paste the OAuth Client ID, then
  **Sign in with Google**. The app creates `Solarwatt CRM/solarwatt-crm-data.json`
  in My Drive if it is missing, then keeps that file in step with this browser.
- Data still works offline from the local cache. **Export JSON** / **Import JSON**
  and **Choose backup folder** are unchanged.
- Sign in first on the PC that already holds the real CRM, so the Drive file is
  created from that data rather than from sample data on a new phone.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | redirects the repo root to the app |
| `Client-CRM.html` | the CRM itself (single file, no build step) |
| `drive-config.js` | optional Google OAuth Client ID |
| `drive-sync.js` | Google Drive sign-in, pull, push and merge |
| `manifest.webmanifest` | app name, icons, standalone window |
| `sw.js` | offline cache |
| `icon-*.png` | app icons |

## Updating

Replace the changed app files (and bump the `sw.js` cache version), commit, push.
GitHub Pages publishes in about a minute; reload the installed app twice —
the first load fetches the new file, the second paints it.
