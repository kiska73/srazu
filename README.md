# SRAZU — Crypto Price Action

Four live charts of the same perpetual pair at once, on **Bybit, Binance and
Hyperliquid**. Each chart has its own timeframe (default 5m / 1h / 4h / 1d),
EMA 1–4 (5, 10, 60, 223), Bollinger Bands, favourites with saved horizontal
lines, a synchronised draggable line, a draggable gold alert line, a price
ruler, fullscreen charts and a pairs list sorted by volume / gainers / losers.

**Pricing:** charts are free, with **no ads**. Telegram price alerts are the
paid Pro feature: **9€/month or 90€/12 months** (the subscription covers the
alert server, which watches prices while the app is closed). There is no
free trial of alerts.

**Privacy:** no login, no account, no data collection, no tracking, no ads
SDK. Your Telegram bot token and chat ID are stored only on your own device
(`localStorage`) and are only used to deliver your own alerts.

## Why try it — the three practical advantages

1. **4 timeframes together.** The same pair on 4 charts at once (default
   5m / 1h / 4h / 1d, each changeable), on Bybit, Binance, Hyperliquid and OKX.
   One glance, no switching back and forth.
2. **Synced line + price ruler.** Click any chart to drop a horizontal line
   that appears on all 4 charts, drag it to move it, and use the 📏 ruler
   icon in any chart title to measure the % move from that line to any
   price — the dashed green measurement line shows on every chart.
3. **Straight to the exchange to trade.** The ↗ button in every chart title
   (and in the alert panel) opens the pair directly in the exchange, so when
   a level hits you are one tap from placing the trade — no searching for
   the pair again.

## Files

| File | What it is |
|---|---|
| `index.html` | App shell, settings modal, info modal, alert panel |
| `style.css` | Dark theme + responsive layout (phone / tablet / desktop) |
| `app.js` | All app logic (charts, exchanges, alerts, Telegram, ruler) |
| `site.webmanifest` | PWA manifest (name SRAZU, theme `#00ff85`, landscape) |
| `sw.js` | Service worker — caches the app shell for offline use |
| `android-chrome-192x192.png`, `android-chrome-512x512.png` | PWA icons |
| `apple-touch-icon.png`, `favicon-16x16.png`, `favicon-32x32.png` | iOS / browser icons |
| `APP_INFORMATION.txt` | Short in-app description, pricing and privacy |

The app loads Lightweight Charts v4.1.3 from a CDN, so it
needs internet for the library and for live exchange data. Alert triggers no longer download a chart screenshot.

## Run locally

Any static server works. From this folder:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

or with Node:

```bash
npx serve .
```

Do **not** just double-click `index.html` from `file://` — the service worker
will not register, and some browsers restrict `fetch` from local files.

## Deploy to Vercel

1. Push this folder to a Git repository, or drag the folder into
   [vercel.com/new](https://vercel.com/new) (Import → drag & drop).
2. No build step and no environment variables are needed — it is a static
   site. Framework preset: **Other**.
3. Vercel serves it over HTTPS, which is required for PWA install and for
   desktop notifications.

## Install as an app (PWA)

**Android (any brand — Samsung, Xiaomi, Pixel, Oppo, …):** open the site in
Chrome, tap the menu (⋮) → **Add to Home screen** / **Install app**. It then
runs fullscreen like a native app. Works the same on any Android brand
because it is a standard PWA, not a brand-specific build.

**PC (Windows / Mac / Linux):** open the site in Chrome or Edge and click
the install icon in the address bar (or menu → **Install SRAZU**). The
desktop layout shows the 2×2 chart grid next to the pairs sidebar.

**Landscape on phones:** SRAZU is designed landscape-first on mobile — the
4 charts sit 2×2, like on a PC. The installed PWA declares
`"orientation": "landscape"` in its manifest and tries
`screen.orientation.lock('landscape')` when it can, so it opens rotated.
If you hold the phone upright, a small banner suggests rotating it, but the
charts stay fully usable in portrait (stacked, one below the other).

> Honest limit: a normal web page opened in the browser **cannot force**
> your phone to rotate — only an installed PWA (or a native app) can lock
> the orientation, and even then the browser may refuse. That is why the
> rotate hint exists, and why the portrait layout is kept usable instead of
> blocked.

## Telegram alerts — how they work

1. In Telegram, open **@BotFather** → `/newbot` → copy the token.
2. Open your new bot, press **Start** and send `/start`.
3. Get your Chat ID (for example by messaging @userinfobot).
4. In SRAZU: **Settings → Telegram Alerts**, paste Bot Token + Chat ID,
   press **Apply**, then **Send test message** (the test is sent directly
   from your browser to your own bot, so you can check the bot works).

When you set an alert, the app registers it on the alert server:

```http
POST https://srazu-alert.onrender.com/set_alert
{ "device_id": "…", "exchange": "hyperliquid", "symbol": "BTCUSDT",
  "price": 45000, "token": "…", "chatId": "…" }
```

The server watches the price and sends the Telegram message — so alerts
fire even with the app closed. While the app is open you also get a desktop
notification as a fallback (never a second Telegram message).

The **gold alert line is draggable**: grab it on any chart (or its gold
axis label) and move it — the alert price updates everywhere, and the new
price is re-sent to the server automatically. You can also set / remove the
alert from the bell (🔔) panel.

> Security note: a bot token is a secret. Only ever paste it into your own
> server. Never share it, never commit it to a repository.
>
> Known limit: an alert already registered on the server cannot be deleted
> from the app — removing it in the app clears it locally, but the server
> keeps the last registered price. Set a new alert to replace it.

## Wrap for Google Play (TWA / Bubblewrap)

The recommended path is to ship the PWA as a Trusted Web Activity:

1. Make sure the PWA is live on HTTPS (Vercel) and installable — Lighthouse
   PWA checks should pass.
2. Install Bubblewrap: `npm i -g @bubblewrap/cli` (needs a JDK).
3. `bubblewrap init --manifest=https://srazu.vercel.app/site.webmanifest`
   (use your real deployed URL) and follow the prompts. This creates an
   Android project that wraps the PWA.
4. `bubblewrap build` → produces an `.aab` (app bundle) for the Play Store.
5. You need a **Google Play developer account** ($25, one-time) and an app
   listing with a privacy policy (the note in Settings /
   `APP_INFORMATION.txt` is the basis — the listing needs its own hosted
   privacy-policy page).
6. **Closed test first (required by Google for new personal accounts):**
   run a closed test with **at least 12 testers for at least 14 days**
   before you can apply for production access.
7. **Store listing (suggested copy):** lead with the three advantages above
   — "4 timeframes of the same pair at once", "synced line + price ruler",
   "one tap to open the pair in the exchange" — then: charts free, no ads,
   Telegram alerts (Pro) 9€/month or 90€/12 months. Do not promise a free
   trial of alerts.
8. **Payments:** the 9€/month and 90€/12 months alert subscription must be
   sold through **Google Play Billing** (in-app subscription) when sold
   inside the Android app — do not link out to an external checkout from
   the app. Set the subscription up in Play Console → Monetize → Products →
   Subscriptions before release.

## What was changed in this finished version (vs. the uploaded 31 Mar 2026 files)

Base: `index-c04a1adc.html` / `app-f55fe072.js` / `style-75a5b760.css` /
`site.webmanifest` + SRAZU icons (the older 20:59 files were superseded and
were not used). Everything below was kept from that version — ruler,
Telegram settings, the `https://srazu-alert.onrender.com/set_alert` server
flow, `deviceId`, indicator reset — and the following was added or fixed:

- **Hyperliquid** as a third exchange (`api.hyperliquid.xyz/info`,
  `candleSnapshot` for klines, `metaAndAssetCtxs` for the pairs list).
  Symbols convert at the API boundary (Hyperliquid `BTC` ↔ app `BTCUSDT`);
  pairs list, sorting, favourites and trade links work for it. Switching
  exchange keeps the current pair when it exists there, else falls back to
  BTCUSDT. If an exchange is unreachable, the app now says so clearly
  instead of showing stale data.
- **Draggable lines, for real.** Lightweight Charts v4.1.3 has *no*
  built-in draggable price lines — the old code's `draggable: true` /
  `onDrag` options were silently ignored, so the lines never actually
  moved when dragged. Dragging is now implemented with pointer events:
  grab the white sync line or the gold alert line on any chart (or in
  fullscreen) and it moves on all 4 charts live. Verified with a real
  mouse drag in a headless browser (see Testing).
- **Whole title-band BTC colour:** the green/red/neutral colour from BTC's
  movement is applied to the entire `.chart-title` bar (full background)
  on all 4 charts and on the fullscreen title too, via one shared state,
  with a 0.6s fade. The symbol text itself is never recoloured. (In the
  uploaded CSS there was no band-background rule at all — only the text
  colour changed.)
- **Pairs list no longer flickers:** `fetchPairs()` no longer rewrites
  "Loading…" on every refresh, and `populateList()` no longer rebuilds the
  list with `innerHTML` every 10 seconds. Rows are created once and updated
  in place (price / % text only when changed); rows are added, removed or
  moved only when the symbol set or order really changes; scroll position,
  active row and favourite stars are preserved. The sidebar stays narrow
  (`minmax(150px, 17vw)`, ~240px on desktop) and rows are compact.
- **Mobile landscape-first:** manifest `"orientation": "landscape"`, a
  guarded `screen.orientation.lock()` attempt (installed PWA / fullscreen
  only, silent fallback), a dismissible rotate-your-phone hint in portrait,
  and a 2×2 + slim-sidebar layout on landscape phones. Portrait stays
  usable (stacked charts, collapsible pairs list).
- **Ruler + one-tap trade made obvious:** the 📏 ruler icon and the ↗
  trade button are in every chart title and in fullscreen; the alert panel
  has a prominent "↗ Open in Exchange" button. The ruler itself was already
  in the March version and is unchanged in behaviour.
- **Layout / spacing:** roomier 44px title bars (were 24px with 22px icons
  crammed in), consistent gaps, bordered controls, brighter titles, soft
  card shadows, safe-area insets, ~44px touch targets on phones. Nothing
  in the charts was shrunk.
- **Copy / pricing:** removed the old "supported by ads" wording everywhere
  (info modal + `APP_INFORMATION.txt`); charts free, no ads, alerts Pro at
  9€/month or 90€/12 months; added the privacy note and the exact-price
  input for the synced line (restored from the older version).
- **PWA completed:** added the missing `sw.js` (offline app-shell cache),
  relative manifest/icon paths (were absolute `/…`), `orientation:
  "landscape"`, description, and service-worker registration with a
  relative path. The app's own code already registered a worker that did
  not exist.
- **Small robustness fixes:** pairs fetch no longer JSON-parses error pages
  (a 403 HTML page used to throw); Telegram test button added (direct
  browser → Telegram, test only — real alerts still go through the server);
  alert panel gained a Remove button; desktop Notification fallback added
  for alerts triggered while the app is open.
- No analytics, tracking or ads SDK was added.

## Known limits / what still needs Gianluca

- **Alert server code is not included** — only the client side. Alerts are
  registered at `https://srazu-alert.onrender.com/set_alert`; if that server
  is down or its code changes, in-app alerts still fire the desktop
  notification while the app is open, but no Telegram message arrives.
- **Google Play submission** needs his developer account, the 12-tester /
  14-day closed test, a hosted privacy policy, and the Play Billing
  subscription set up in Play Console.
- **Real-device testing:** this build was tested in a headless browser (see
  below), not on a physical phone. Before release, test on at least one
  Samsung and one Xiaomi device, touch-drag the lines, and check the
  installed PWA opens in landscape.
- **Bybit / Binance could not be verified live from this build machine:**
  both APIs are blocked from this machine's location (Bybit: CloudFront
  403; Binance: geo-restriction). Their code paths are Gianluca's original,
  unchanged except for the error handling above — re-check them from Italy
  / a normal user location, where the live site works.

## Testing

Tested on 2026-12-22 in this build environment (Playwright + headless
Chromium, app served locally, Lightweight Charts vendored locally, real
Hyperliquid data relayed through a local Node forward-proxy because
Chromium cannot use this sandbox's egress proxy):

- `node --check app.js` — pass; `site.webmanifest` parses; all local files
  return HTTP 200 when served.
- Hyperliquid live: 4 charts load BTCUSDT with 500 candles each (5m/30m/4h/
  1d); pairs list loads 100 rows (BTC 46325.8 +3.92%, ETH, ZEC…).
- **Drag test (real mouse, the question Gianluca asked):** click on a chart
  sets the sync line on all 4 charts (45394.20 → lines on all 4). Dragging
  the white line with a real mouse drag moves it on all 4 charts live
  (46231.95 → 45914.64, input updated). Dragging it in fullscreen moves it
  again (→ 46038.72) and the new price survives closing fullscreen.
  Dragging the gold alert line moves the alert (46090.44 → 46301.98) and the
  new price is re-sent to the alert server (captured POST to the local
  stand-in for `set_alert`). Ruler: toggle on, click to measure (ruler line
  on all 4 charts), toggle off clears it.
- **Band colour:** all 4 `.chart-title` bars share the same class and the
  same computed background (`rgb(0, 77, 38)` green while BTC's 30m candle
  is up); the fullscreen title matches (`fullscreen-title green`, same
  background).
- **Flicker:** holding a reference to a row element and the list's
  `scrollTop` across a 10-second refresh cycle — the same DOM nodes stay in
  place, scroll stays at 150px, row count stays 100.
- **Layouts:** phone portrait 390px (rotate hint visible, charts stacked,
  no horizontal overflow), phone landscape 844×390 (2×2 grid + 200px
  sidebar, hint hidden), tablet 820px (2 columns, 160px sidebar), desktop
  1440px (2×2 grid, 240px sidebar). Screenshots checked visually.
- **Settings / Telegram:** modal opens, token/chat-ID/test button/status
  present; Test with empty fields reports "Add your Bot Token and Chat ID
  first" and sends nothing. Bollinger toggle + Apply reloads the charts
  without errors. `set_alert` payload shape verified against the local
  stand-in (device_id, exchange, symbol, price, token, chatId) — no request
  was ever sent to the real Render server during testing.
- **Bybit / Binance:** not verifiable live from here (geo-blocked, 403s).
  Verified instead that a blocked exchange degrades gracefully: charts show
  "No data", the pairs list says "Could not load pairs for bybit…", no page
  errors, and switching back to Hyperliquid recovers fully.
- **Not tested:** a real phone, a real Telegram bot (no token was available
  and none was invented), the real Render server, Google Play submission.
