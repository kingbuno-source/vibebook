// VibeBook backend on Netlify Functions (free tier), classic handler so a
// raw API (digest) deploy wires it up without a build step. Routing is in
// _redirects: /health and /api/* -> this function.
// Server API Keys live ONLY in Netlify environment variables:
//   PI_SERVER_API_KEY_TESTNET / PI_SERVER_API_KEY_MAINNET
// (PI_SERVER_API_KEY honoured as single-key fallback). Never log keys.
const API_BASE = process.env.PI_API_BASE || "https://api.minepi.com/v2";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-VibeBook-Network",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};
const reply = (statusCode, obj) => ({ statusCode, headers: CORS, body: JSON.stringify(obj) });
function keyFor(headers) {
  const net = String(headers["x-vibebook-network"] || "testnet").toLowerCase();
  if (net === "mainnet") return process.env.PI_SERVER_API_KEY_MAINNET || process.env.PI_SERVER_API_KEY || "";
  return process.env.PI_SERVER_API_KEY_TESTNET || process.env.PI_SERVER_API_KEY || "";
}
async function verifyToken(token) {
  const r = await fetch(API_BASE + "/me", { headers: { Authorization: "Bearer " + token } });
  if (!r.ok) return null;
  const u = await r.json();
  return { uid: u.uid, username: u.username };
}
export async function handler(event) {
  const headers = {};
  for (const [k, v] of Object.entries(event.headers || {})) headers[k.toLowerCase()] = v;
  const path = (event.path || "/").replace(/\/$/, "") || "/";
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: CORS, body: "" };
  if (path === "/health" || path === "/api/health" || path.endsWith("/pi-api")) {
    if (event.httpMethod === "GET") return reply(200, { ok: true, service: "vibebook-backend", version: "1.0.0",
      testnetKeyConfigured: Boolean(process.env.PI_SERVER_API_KEY_TESTNET || process.env.PI_SERVER_API_KEY),
      mainnetKeyConfigured: Boolean(process.env.PI_SERVER_API_KEY_MAINNET || process.env.PI_SERVER_API_KEY),
      apiBase: API_BASE });
  }
  if (event.httpMethod !== "POST") return reply(405, { ok: false, error: "method_not_allowed" });
  let body = {};
  try { body = JSON.parse(event.body || "{}"); } catch { return reply(400, { ok: false, error: "bad_json" }); }
  if (path === "/api/verify") {
    if (!body.accessToken) return reply(400, { ok: false, error: "missing_access_token" });
    const user = await verifyToken(body.accessToken).catch(() => null);
    return user ? reply(200, { ok: true, user }) : reply(401, { ok: false, error: "invalid_token" });
  }
  if (path === "/api/payments/approve" || path === "/api/payments/complete") {
    const auth = headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!token) return reply(401, { ok: false, error: "missing_token" });
    if (!body.paymentId) return reply(400, { ok: false, error: "missing_payment_id" });
    if (path.endsWith("complete") && !body.txid) return reply(400, { ok: false, error: "missing_txid" });
    const user = await verifyToken(token).catch(() => null);
    if (!user) return reply(401, { ok: false, error: "invalid_token" });
    const key = keyFor(headers);
    if (!key) return reply(503, { ok: false, error: "server_key_not_configured" });
    const action = path.endsWith("approve") ? "approve" : "complete";
    const r = await fetch(`${API_BASE}/payments/${encodeURIComponent(body.paymentId)}/${action}`, {
      method: "POST",
      headers: { Authorization: "Key " + key, "Content-Type": "application/json" },
      body: action === "complete" ? JSON.stringify({ txid: body.txid }) : undefined,
    });
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = { raw: text }; }
    return reply(r.status, data);
  }
  return reply(404, { ok: false, error: "not_found" });
}
