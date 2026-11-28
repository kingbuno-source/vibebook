/**
 * VibeBook backend — Pi Platform API proxy (Phase 2).
 *
 * Tiny Node server, ZERO dependencies (built-in http + global fetch only).
 * It exists for one reason: the Server API Key must never live in
 * client-side code, so the browser talks to this server and the server
 * talks to Pi's Platform API with the key.
 *
 * Endpoints (all JSON):
 *   GET  /health                  -> { ok, service, keyConfigured, apiBase }
 *   POST /api/verify              { accessToken }
 *        -> GET {PI_API_BASE}/me with `Authorization: Bearer <accessToken>`
 *           (per Pi docs: /me is verified with the USER's access token,
 *           not the server key). Returns { ok, user: { uid, username } }.
 *   POST /api/payments/approve    { paymentId }  + header Authorization: Bearer <accessToken>
 *        -> verifies the token via /me, then
 *           POST {PI_API_BASE}/payments/{paymentId}/approve
 *           with `Authorization: Key <PI_SERVER_API_KEY>`.
 *   POST /api/payments/complete   { paymentId, txid } + Bearer token
 *        -> verifies the token via /me, then
 *           POST {PI_API_BASE}/payments/{paymentId}/complete
 *           with `Authorization: Key <PI_SERVER_API_KEY>` and body { txid }.
 *
 * Environment:
 *   PI_SERVER_API_KEY   Server API Key from the Developer Web Console (required
 *                       for approve/complete; NEVER commit it, NEVER put it in
 *                       client-side code).
 *   PI_API_BASE         Pi Platform API base. Default https://api.minepi.com/v2.
 *                       Override for tests to point at a mock server.
 *   PORT                Listen port. Default 3000.
 *   ALLOWED_ORIGINS     Comma-separated origins for CORS. Default "*".
 *
 * Run:  PI_SERVER_API_KEY=... node server.js
 * Test: node test-server.mjs   (spins a mock Platform API; no real key needed)
 */

const http = require("http");

const PORT = parseInt(process.env.PORT || "3000", 10);
const PI_API_BASE = (process.env.PI_API_BASE || "https://api.minepi.com/v2").replace(/\/$/, "");
const PI_SERVER_API_KEY = process.env.PI_SERVER_API_KEY || "";
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "*")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const VERSION = "0.2.0-phase2";

/* ------------------------------------------------------------------ utils */

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function applyCors(req, res) {
  const origin = req.headers.origin || "";
  const allowed =
    ALLOWED_ORIGINS.includes("*") || ALLOWED_ORIGINS.includes(origin)
      ? origin || "*"
      : "";
  if (allowed) res.setHeader("Access-Control-Allow-Origin", allowed);
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(new Error("body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error("invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function bearerToken(req) {
  const h = req.headers.authorization || "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : "";
}

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

/* ------------------------------------------------------- Pi Platform API */

/** Call the Pi Platform API. `auth` is the full Authorization header value. */
async function piFetch(path, { method = "GET", auth, body } = {}) {
  const headers = { Accept: "application/json" };
  if (auth) headers.Authorization = auth;
  const init = { method, headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const res = await fetch(PI_API_BASE + path, init);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (e) {
    data = { raw: text };
  }
  return { status: res.status, ok: res.ok, data };
}

/**
 * Verify a user's access token against Pi: GET /v2/me with
 * `Authorization: Bearer <accessToken>`. Returns { ok, user } on success.
 */
async function verifyAccessToken(accessToken) {
  const r = await piFetch("/me", { auth: `Bearer ${accessToken}` });
  if (!r.ok || !r.data || typeof r.data !== "object") {
    return { ok: false, status: r.status || 401 };
  }
  // /me returns the user object (uid, username, ...). Pass it through.
  return { ok: true, user: { uid: r.data.uid, username: r.data.username } };
}

function requireApiKey(res) {
  if (!PI_SERVER_API_KEY) {
    sendJson(res, 503, {
      ok: false,
      error: "server_key_not_configured",
      message: "PI_SERVER_API_KEY is not set on this server.",
    });
    return false;
  }
  return true;
}

/* ---------------------------------------------------------------- routes */

async function handleVerify(req, res) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: "bad_request", message: e.message });
  }
  if (!isNonEmptyString(body.accessToken)) {
    return sendJson(res, 400, { ok: false, error: "bad_request", message: "accessToken is required." });
  }
  try {
    const v = await verifyAccessToken(body.accessToken);
    if (!v.ok) {
      return sendJson(res, 401, { ok: false, error: "invalid_token", message: "Pi rejected this access token." });
    }
    return sendJson(res, 200, { ok: true, user: v.user });
  } catch (e) {
    console.error("[vibebook] /api/verify upstream error:", e.message);
    return sendJson(res, 502, { ok: false, error: "upstream_error", message: "Could not reach the Pi Platform API." });
  }
}

async function handleApprove(req, res) {
  if (!requireApiKey(res)) return;
  const token = bearerToken(req);
  if (!token) {
    return sendJson(res, 401, { ok: false, error: "unauthorized", message: "Authorization: Bearer <accessToken> is required." });
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: "bad_request", message: e.message });
  }
  if (!isNonEmptyString(body.paymentId)) {
    return sendJson(res, 400, { ok: false, error: "bad_request", message: "paymentId is required." });
  }
  try {
    const v = await verifyAccessToken(token);
    if (!v.ok) {
      return sendJson(res, 401, { ok: false, error: "invalid_token", message: "Pi rejected this access token." });
    }
    const r = await piFetch(`/payments/${encodeURIComponent(body.paymentId)}/approve`, {
      method: "POST",
      auth: `Key ${PI_SERVER_API_KEY}`,
    });
    return sendJson(res, r.status, r.data && typeof r.data === "object" ? r.data : { ok: r.ok });
  } catch (e) {
    console.error("[vibebook] /api/payments/approve upstream error:", e.message);
    return sendJson(res, 502, { ok: false, error: "upstream_error", message: "Could not reach the Pi Platform API." });
  }
}

async function handleComplete(req, res) {
  if (!requireApiKey(res)) return;
  const token = bearerToken(req);
  if (!token) {
    return sendJson(res, 401, { ok: false, error: "unauthorized", message: "Authorization: Bearer <accessToken> is required." });
  }
  let body;
  try {
    body = await readJsonBody(req);
  } catch (e) {
    return sendJson(res, 400, { ok: false, error: "bad_request", message: e.message });
  }
  if (!isNonEmptyString(body.paymentId) || !isNonEmptyString(body.txid)) {
    return sendJson(res, 400, { ok: false, error: "bad_request", message: "paymentId and txid are required." });
  }
  try {
    const v = await verifyAccessToken(token);
    if (!v.ok) {
      return sendJson(res, 401, { ok: false, error: "invalid_token", message: "Pi rejected this access token." });
    }
    const r = await piFetch(`/payments/${encodeURIComponent(body.paymentId)}/complete`, {
      method: "POST",
      auth: `Key ${PI_SERVER_API_KEY}`,
      body: { txid: body.txid },
    });
    return sendJson(res, r.status, r.data && typeof r.data === "object" ? r.data : { ok: r.ok });
  } catch (e) {
    console.error("[vibebook] /api/payments/complete upstream error:", e.message);
    return sendJson(res, 502, { ok: false, error: "upstream_error", message: "Could not reach the Pi Platform API." });
  }
}

const server = http.createServer((req, res) => {
  applyCors(req, res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url || "/", "http://localhost");
  const path = url.pathname.replace(/\/$/, "") || "/";

  if (req.method === "GET" && path === "/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "vibebook-backend",
      version: VERSION,
      keyConfigured: Boolean(PI_SERVER_API_KEY),
      apiBase: PI_API_BASE,
    });
  }
  if (req.method === "POST" && path === "/api/verify") return handleVerify(req, res);
  if (req.method === "POST" && path === "/api/payments/approve") return handleApprove(req, res);
  if (req.method === "POST" && path === "/api/payments/complete") return handleComplete(req, res);

  if (["/api/verify", "/api/payments/approve", "/api/payments/complete"].includes(path)) {
    return sendJson(res, 405, { ok: false, error: "method_not_allowed" });
  }
  return sendJson(res, 404, { ok: false, error: "not_found" });
});

server.listen(PORT, () => {
  console.log(`[vibebook] backend ${VERSION} listening on :${PORT}`);
  console.log(`[vibebook] Pi Platform API base: ${PI_API_BASE}`);
  console.log(`[vibebook] Server API key configured: ${PI_SERVER_API_KEY ? "yes" : "NO — set PI_SERVER_API_KEY (approve/complete will return 503)"}`);
});
