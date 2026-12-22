# VibeBook — Pi Next Hackathon (Phase 1 scaffold)

**VibeBook** — "Book a DJ. Pay in Pi." A DJ and event booking app for the Pi
ecosystem. Working title (renameable: change `appName` in `config.js` — the
header, footer and page titles update at runtime).

- Hackathon: **Pi Next** — $200,000 USDT pool (Judges' Pick $25k/$15k/$10k;
  Community Engagement Awards up to $75k each for two teams).
- **Deadline: Jan 5, 2027, 11:59 PM PST** (Jan 6, 07:59 UTC). Submit in the
  Developer Web Console.
- Solo entry: Kingz (Pi account, KYC done, 2,662 Pi; Mainnet migration still
  queued — does not block entering or winning; prizes are paid in USDT).
- Rules followed: [Pi Next](https://minepi.com/pi-next/) and the
  [Mainnet Listing Requirements](https://developers.minepi.com/docs/build-first-app/MainnetListing)
  — Pi Authentication ONLY, Pi-only transactions, no external redirects,
  minimal data collection, PiNet-compatible, English name, trademark-safe
  logo, privacy policy.

## What is built (Phase 1)

Static web app, zero build step, zero dependencies except the official Pi
JS SDK script (required by Pi docs). All pages render in a normal browser
(PiNet preview) and light up fully inside Pi Browser.

```
vibebook/
├── index.html      Home — hero, how it works, featured DJs, why Pi
├── browse.html     DJ browse — filter by city / genre / search
├── dj.html         DJ detail — bio, services, sets, rates, availability
├── book.html       Booking flow — details → review & deposit → confirmation
├── privacy.html    Privacy policy (plain English)
├── config.js       App identity + Pi config + deposit rules (ONE place)
├── data.js         DJ listings (Kingz anchor + 3 labelled demo DJs)
├── pi.js           Pi SDK wrapper: init / auth / payments / backend adapter
├── app.js          Shared shell: header, Pi banner, auth, bookings storage
├── styles.css      All styling (system fonts only)
├── logo.svg        Original logo — vinyl + sound-wave V (no Pi branding)
├── icon-1024.png   App icon 1024×1024, rendered from logo.svg (console upload)
├── preview/        Screenshots for the submission (home, browse, DJ, booking)
├── server/         Backend — Pi Platform API proxy (zero deps) + tests
│   ├── server.js        Endpoints: /health, /api/verify, /api/payments/approve, /api/payments/complete
│   ├── package.json     No dependencies; `npm start` / `npm test`
│   ├── .env.example     PI_SERVER_API_KEY, PI_API_BASE, PORT, ALLOWED_ORIGINS
│   ├── test-server.mjs      23 backend checks (mocked Pi Platform API)
│   ├── test-integration.mjs 20 frontend+backend checks (mocked Pi API)
│   └── README.md        Run, env vars, deploy steps (Render free tier)
└── README.md       This file
```

**Flows that work now (no backend needed):**
- Browse + filter DJs; view DJ Kingz's profile (anchor listing) and 3 demo DJs.
- Booking: pick a date (booked dates rejected), event type, hours, venue,
  notes → review with deposit math (20% of rate) → pay deposit → confirmation
  with booking reference (e.g. `VB-7K2Q9P`) → booking saved locally and
  listed under "My bookings".
- Pi sign-in: real `Pi.authenticate(["username","payments"])` inside Pi
  Browser. In a normal browser the app shows a PiNet preview banner and a
  clearly-labelled guest preview so every flow can still be demoed.
- Deposit: `Pi.createPayment` is wired with the full callback chain
  (`onReadyForServerApproval` → backend approve →
  `onReadyForServerCompletion` → backend complete). While no backend is
  configured it runs a clearly-labelled **demo simulation** (same callback
  shape, same metadata, no real Pi moves) so the flow tests end to end.

**Kingz's profile — honest data only:** DJ Kingz, Ado-Ekiti, Ekiti State,
Nigeria. No invented gig history, no fake reviews (shows "New on VibeBook").
Rate (50 π, deposit 10 π) is a **placeholder labelled "Sample rate"** in the
UI — Kingz must set his real rate before launch. Genres and set list are
marked to confirm/replace. The 3 other DJs are fictional demo listings,
labelled "Demo listing" in the UI.

## How to run it locally

```bash
cd vibebook
python3 -m http.server 8000
# open http://localhost:8000/index.html
```

No build, no install. Any static host works for deployment (the Pi SDK
script is the only external load, and it is Pi's own).

## What is wired vs TODO

| Area | Status (Phase 1) |
|---|---|
| Pages, browse/filter, DJ detail | Done |
| Booking flow + local booking storage | Done |
| Pi SDK init (`Pi.init`, sandbox: true) | Done |
| Pi sign-in (`Pi.authenticate`) | Done in Pi Browser; guest preview elsewhere |
| Pi deposit (`Pi.createPayment` + callbacks) | Done — demo simulation until backend exists; real path wired (see below) |
| Server-side payment verification | Done (Phase 2) — `server/` (zero deps): `POST /api/verify`, `/api/payments/approve`, `/api/payments/complete`; `pi.js` `PiBackend` calls them when `backendUrl` is set, verifies the sign-in token at login, sends `Bearer <accessToken>` on approve/complete. Tested: `node server/test-server.mjs` (23 checks) + `node server/test-integration.mjs` (20 checks), mocked Pi Platform API. Live Testnet payment test still waits for the Server API Key to be set on the deployed backend. |
| PiNet (normal-browser preview) | Done (banner + guest preview) |
| Privacy policy, logo, English copy | Done |
| Preview images | TODO — screenshots from testing (Week 4) |
| Demo video (≤3 min, public YouTube) | TODO — Week 4 |
| Hosting + console submission | TODO — Week 5 |

## Console status (updated Phase 2, Nov 28, 2026 — registration DONE)

- **Registered solo as @kingz247, region Nigeria** — console showed
  "We're in! You are registered for Pi Next."
- **VibeBook is a Staging (Testnet) app, App ID
  `6b0b4b26b7bfda3a99cbe179`** (dev URL `http://localhost:8000`).
  A Server API Key exists in the console (never printed, never in chat
  or code — it goes into the backend host's environment only).
- **Registration ≠ entry.** The Hackathon page shows "0 of 3 apps
  entered"; Testnet apps can't be entered. Remaining console steps
  (Kingz, on his phone in Pi Browser):
  1. Host the app (GitHub Pages — see below) and set the **Production URL**.
  2. Upload the **app icon** (`icon-1024.png`, 1024×1024) in the app settings.
  3. Connect the **app wallet** (to receive Pi deposits — needs Kingz's say-so).
  4. Switch the app to **Mainnet** + submit the listing for review.
  5. Add the demo video link and complete the final submission
     before **Jan 5, 2027 11:59 PM PST**.

## Hosting

- **Static app (this repo): GitHub Pages** — enable it in the repo
  Settings → Pages → Source: Deploy from a branch → branch `main`,
  folder `/ (root)`. Live URL will be
  `https://kingbuno-source.github.io/vibebook/`. (The Pages API could
  not be enabled from the command line — the GitHub token has no Pages
  permission — so this one click is manual.)
- **Backend (`server/`): Render free tier** — see `server/README.md`
  for the exact steps. Set `PI_SERVER_API_KEY` in Render's environment,
  then set `backendUrl` in `config.js` to the Render URL.

## TODO — backend (Phase 2, DONE Nov 28, 2026 — live test still blocked on the key)

The backend is built in `server/` (Node, zero dependencies) and tested
against a mocked Pi Platform API. It is NOT yet deployed and has no key:

- `POST /api/verify` — `{ accessToken }` → Pi Platform API
  `GET https://api.minepi.com/v2/me` (`Authorization: Bearer <token>` —
  per Pi docs, `/me` uses the **user's** token, not the server key).
- `POST /api/payments/approve` — `{ paymentId }` (+ `Bearer` token,
  verified via `/me` first) → Pi Platform API
  `POST /v2/payments/{paymentId}/approve` (`Authorization: Key <API key>`).
- `POST /api/payments/complete` — `{ paymentId, txid }` (+ `Bearer`
  token) → Pi Platform API
  `POST /v2/payments/{paymentId}/complete` (`Authorization: Key <API key>`,
  body `{ txid }`).

Deploy it (Render free tier — see `server/README.md`), set
`PI_SERVER_API_KEY` in the host's environment, then set
`VIBEBOOK_CONFIG.pi.backendUrl` in `config.js` to the backend URL and
flip `sandbox: false` for production. The frontend already calls these
exact endpoints — see `PiBackend` in `pi.js`. No frontend change is needed
beyond the config values. The live Testnet payment test runs only after
the key is set on the deployed backend.

## TODO — before launch

- [ ] Kingz sets his real rate (replace the 50 π placeholder in `data.js`),
      confirms genres, replaces the sample set list with his real sets.
- [ ] Replace the 3 demo DJs with real onboarded DJs (or remove them).
- [ ] Host the app (static host) and set the production URL in the console.
- [ ] Backend live + `backendUrl` + `sandbox: false`; test a real Testnet
      payment end to end, then a Mainnet payment.
- [ ] Preview images (screenshots of home / browse / DJ / booking).
- [ ] Demo video ≤3 min, public on YouTube, link into the submission form.
- [ ] Submit in the Developer Web Console before Jan 5, 2027 11:59 PM PST.
- [ ] Optional: midpoint submission for feedback/visibility (details arrive
      by email after console registration).

## Rules compliance notes

- **Pi auth only:** there is no email/password/third-party login anywhere.
  The only "login" is Pi sign-in; guest preview is explicitly labelled and
  cannot pay real Pi.
- **Pi-only transactions:** the only money in the app is Pi deposits. No
  fiat, no other tokens.
- **No external redirects:** the app never links out. The only external load
  is Pi's own SDK script. The demo video link lives in the submission form,
  not in the app.
- **Data:** bookings are stored in the browser's local storage on the user's
  device in Phase 1 (no server). No emails or phone numbers are collected.
  See `privacy.html`.
- **Trademark:** name "VibeBook" contains no "pi" prefix; the logo is
  original (vinyl + sound-wave V) in orange/teal — no Pi logo, no Pi purple
  or gold.
- **PiNet:** every public page renders in a normal browser. A banner states
  plainly when Pi features need Pi Browser.

## Update — 22 Dec 2026 (autonomous build run)

- **Production (Mainnet) URL live: https://vibebook-kingz.netlify.app**
  (Netlify free tier, site `vibebook-kingz`). Same codebase auto-detects
  network by hostname: Netlify = Mainnet (`sandbox: false`),
  GitHub Pages https://kingbuno-source.github.io/vibebook/ = Testnet
  staging (`sandbox: true`). Each Pi app gets its own unique verified URL,
  as Pi requires (an app's network cannot be changed after registration).
- **Backend live on Netlify Functions (free tier):** `GET /health`,
  `POST /api/verify`, `POST /api/payments/approve`,
  `POST /api/payments/complete` (`netlify/functions/pi-api.mjs`, routed by
  `_redirects`). Verified live 22 Dec 2026: `/health` 200
  (`testnetKeyConfigured: false, mainnetKeyConfigured: false`),
  bad-token `/api/verify` 401 from Pi's real `/me`, no-token approve 401.
  Keys are read only from Netlify env vars `PI_SERVER_API_KEY_TESTNET` /
  `PI_SERVER_API_KEY_MAINNET` (frontend sends `X-VibeBook-Network`).
  Until Kingz pastes the console keys into Netlify env (never chat),
  approve/complete return 503 by design.
- Real `Pi.createPayment` now only runs inside Pi Browser; PiNet web
  preview always uses the clearly-labelled demo deposit.
- Demo DJ sample profiles no longer show invented ratings/reviews;
  unavailable dates moved into Jan 2027; privacy policy updated for the
  backend (22 Dec 2026); preview screenshots refreshed 1280×860.
- Remaining Kingz-only console steps are listed in the submission pack
  (register Mainnet app with the Netlify URL, upload icon, app wallet /
  multisig application, paste Server API Keys into Netlify env, verify
  URL ownership, publish demo video publicly, final submit before
  Jan 5, 2027 23:59 PST).
