# VibeBook backend — Pi Platform API proxy

Tiny Node server, **zero dependencies** (built-in `http` + global `fetch`
only). The Server API Key must never live in client-side code, so the
browser talks to this server and the server talks to Pi's Platform API
with the key.

## Endpoints

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | `{ ok, service, version, keyConfigured, apiBase }` |
| POST | `/api/verify` | Body `{ accessToken }` → `GET {PI_API_BASE}/me` with `Authorization: Bearer <accessToken>` (per Pi docs, `/me` is verified with the **user's** access token, not the server key). Returns `{ ok, user: { uid, username } }`, or 401 for a bad token. |
| POST | `/api/payments/approve` | Body `{ paymentId }`, header `Authorization: Bearer <accessToken>`. Verifies the token via `/me`, then `POST {PI_API_BASE}/payments/{paymentId}/approve` with `Authorization: Key <PI_SERVER_API_KEY>`. Forwards Pi's status + body. |
| POST | `/api/payments/complete` | Body `{ paymentId, txid }`, header `Authorization: Bearer <accessToken>`. Verifies the token via `/me`, then `POST {PI_API_BASE}/payments/{paymentId}/complete` with `Authorization: Key <PI_SERVER_API_KEY>` and body `{ txid }`. Forwards Pi's status + body. |

Without `PI_SERVER_API_KEY`, approve/complete return **503**
(`server_key_not_configured`); `/api/verify` and `/health` still work.
Bad/missing tokens return 401; missing fields return 400. CORS is open by
default (`ALLOWED_ORIGINS=*`); tighten it to the Pages origin in
production.

## Run locally

```bash
cd server
PI_SERVER_API_KEY=<key from the Developer Web Console> node server.js
# listening on :3000 — try: curl http://localhost:3000/health
```

Or copy `.env.example` to `.env` and use a loader of your choice (this
server reads plain environment variables; it does not parse `.env` itself).

## Environment variables

| Variable | Required | Default | Notes |
|---|---|---|---|
| `PI_SERVER_API_KEY` | yes, for approve/complete | — | From the Developer Web Console, app settings. Never commit it, never put it in client-side code. |
| `PI_API_BASE` | no | `https://api.minepi.com/v2` | Override only for tests (points at a mock server). |
| `PORT` | no | `3000` | Render/Railway set `PORT` themselves — the server honours it. |
| `ALLOWED_ORIGINS` | no | `*` | Comma-separated list, e.g. `https://kingbuno-source.github.io`. |

## Tests

```bash
node test-server.mjs       # 23 checks, mocked Pi Platform API, no real key
node test-integration.mjs  # 20 checks, frontend + backend + mocked Pi API
```

Both spin a fake Platform API that asserts the exact Authorization
headers and payloads the real Pi API expects (`Bearer <token>` for `/me`,
`Key <server key>` for approve/complete, `{ txid }` body on complete).

## How the frontend plugs in

In `../config.js`, set `VIBEBOOK_CONFIG.pi.backendUrl` to the deployed
backend URL (e.g. `https://vibebook-backend.onrender.com`). Then:

- Sign-in: `pi.js` calls `POST /api/verify` after `Pi.authenticate`;
  the session is only stored when the server confirms the token.
- Payments: `Pi.createPayment` callbacks call
  `POST /api/payments/approve` and `POST /api/payments/complete` with the
  `Authorization: Bearer <accessToken>` header. Only the real payment
  path talks to the backend; the demo flow always simulates locally and
  never sends a fake paymentId to the server.
- Flip `sandbox: false` in `config.js` only when the app is switched to
  Mainnet in the console and the backend is live with the production key.

## Deploy (Render — recommended, free)

Full steps are in the Phase 2 report; short version:

1. Push this repo to GitHub (done — `kingbuno-source/vibebook`).
2. Render dashboard → **New → Web Service** → pick the repo.
3. Runtime **Node**, root directory `server`, build command empty
   (zero dependencies — nothing to install), start command
   `node server.js`.
4. Instance type **Free**. In **Environment**, add
   `PI_SERVER_API_KEY` = the key from the Developer Web Console.
   (Render sets `PORT` automatically; the server honours it.)
5. Deploy. Note the service URL (`https://<name>.onrender.com`) and set
   it as `backendUrl` in `../config.js`, then redeploy the static site.

Free-tier notes: the service sleeps after 15 minutes of inactivity and
the first request after that takes ~30–60s to wake it. That is fine for
a hackathon demo (and for the listing review), but a booking made on a
sleeping backend waits for the wake-up. Keep `ALLOWED_ORIGINS` set to
the Pages origin once the URL is known.
