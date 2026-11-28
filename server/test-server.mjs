/**
 * VibeBook backend tests — mocked Pi Platform API, no real key needed.
 *
 * Spins a fake Platform API (checks the exact Authorization headers and
 * payloads the real Pi API expects), starts server.js against it with a
 * dummy PI_SERVER_API_KEY, then asserts every endpoint. Also starts a
 * second instance WITHOUT a key to prove approve/complete return 503.
 *
 * Run:  node test-server.mjs
 * Exit 0 = all pass, 1 = any failure.
 */
import http from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SERVER = path.join(__dirname, "server.js");
const GOOD_TOKEN = "good-user-token";
const BAD_TOKEN = "bad-user-token";
const SERVER_KEY = "test-server-key-123";
const PAYMENT_ID = "pay-abc-123";
const TXID = "txid-xyz-789";

let passed = 0;
let failed = 0;
function check(name, cond, extra = "") {
  if (cond) {
    passed++;
    console.log(`  PASS ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name} ${extra}`);
  }
}

/* ------------------------------------------- mock Pi Platform API */
function startMockApi() {
  return new Promise((resolve) => {
    const calls = [];
    const srv = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        let body = {};
        try {
          body = raw ? JSON.parse(raw) : {};
        } catch (e) {}
        calls.push({ method: req.method, url: req.url, auth: req.headers.authorization || "", body });
        const send = (status, obj) => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(obj));
        };
        if (req.method === "GET" && req.url === "/v2/me") {
          if (req.headers.authorization === `Bearer ${GOOD_TOKEN}`) {
            return send(200, { uid: "user-uid-1", username: "kingz247" });
          }
          return send(401, { error: "invalid token" });
        }
        const m = req.url.match(/^\/v2\/payments\/([^/]+)\/(approve|complete)$/);
        if (req.method === "POST" && m) {
          if (req.headers.authorization !== `Key ${SERVER_KEY}`) {
            return send(401, { error: "bad api key" });
          }
          if (m[2] === "approve") {
            return send(200, { identifier: m[1], status: { developer_approved: true } });
          }
          if (body.txid !== TXID) return send(400, { error: "bad txid" });
          return send(200, { identifier: m[1], status: { developer_completed: true }, txid: TXID });
        }
        return send(404, { error: "not found" });
      });
    });
    srv.listen(0, "127.0.0.1", () => {
      resolve({ srv, port: srv.address().port, calls });
    });
  });
}

/* ------------------------------------------- start backend under test */
function startBackend(env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SERVER], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    const timer = setInterval(() => {
      if (out.includes("listening on")) {
        clearInterval(timer);
        resolve(child);
      }
    }, 100);
    setTimeout(() => {
      clearInterval(timer);
      resolve(child);
    }, 5000);
  });
}

function freePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

async function req(base, path, { method = "GET", headers = {}, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch (e) {}
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  console.log("VibeBook backend tests (mocked Pi Platform API)");
  const mock = await startMockApi();
  const apiBase = `http://127.0.0.1:${mock.port}/v2`;

  const port = await freePort();
  const backend = await startBackend({ PORT: String(port), PI_API_BASE: apiBase, PI_SERVER_API_KEY: SERVER_KEY });
  const base = `http://127.0.0.1:${port}`;

  // -- health
  let r = await req(base, "/health");
  check("health 200 + keyConfigured true", r.status === 200 && r.data.ok === true && r.data.keyConfigured === true, JSON.stringify(r.data));

  // -- verify: good token
  r = await req(base, "/api/verify", { method: "POST", body: { accessToken: GOOD_TOKEN } });
  check("verify good token -> 200 + username kingz247", r.status === 200 && r.data.ok === true && r.data.user && r.data.user.username === "kingz247", JSON.stringify(r.data));

  // -- verify: bad token
  r = await req(base, "/api/verify", { method: "POST", body: { accessToken: BAD_TOKEN } });
  check("verify bad token -> 401", r.status === 401 && r.data.ok === false, JSON.stringify(r.data));

  // -- verify: missing token
  r = await req(base, "/api/verify", { method: "POST", body: {} });
  check("verify missing token -> 400", r.status === 400, JSON.stringify(r.data));

  // -- verify: invalid JSON
  const badJson = await fetch(base + "/api/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{not json" });
  check("verify invalid JSON -> 400", badJson.status === 400, String(badJson.status));

  // -- approve: happy path (token verified, then Platform approve called with Key)
  mock.calls.length = 0;
  r = await req(base, "/api/payments/approve", {
    method: "POST",
    headers: { Authorization: `Bearer ${GOOD_TOKEN}` },
    body: { paymentId: PAYMENT_ID },
  });
  check("approve happy path -> 200 + developer_approved", r.status === 200 && r.data.status && r.data.status.developer_approved === true, JSON.stringify(r.data));
  const approveCall = mock.calls.find((c) => c.url.includes("/approve"));
  check("approve called Platform API with Key header", Boolean(approveCall) && approveCall.auth === `Key ${SERVER_KEY}`, JSON.stringify(approveCall && approveCall.auth));
  const meCallForApprove = mock.calls.find((c) => c.url === "/v2/me");
  check("approve verified token via /me with Bearer header", Boolean(meCallForApprove) && meCallForApprove.auth === `Bearer ${GOOD_TOKEN}`);

  // -- approve: bad token -> 401, Platform approve NOT called
  mock.calls.length = 0;
  r = await req(base, "/api/payments/approve", {
    method: "POST",
    headers: { Authorization: `Bearer ${BAD_TOKEN}` },
    body: { paymentId: PAYMENT_ID },
  });
  check("approve bad token -> 401", r.status === 401, JSON.stringify(r.data));
  check("approve bad token never reached Platform approve", !mock.calls.some((c) => c.url.includes("/approve")));

  // -- approve: no token -> 401
  r = await req(base, "/api/payments/approve", { method: "POST", body: { paymentId: PAYMENT_ID } });
  check("approve no token -> 401", r.status === 401, JSON.stringify(r.data));

  // -- approve: missing paymentId -> 400
  r = await req(base, "/api/payments/approve", {
    method: "POST",
    headers: { Authorization: `Bearer ${GOOD_TOKEN}` },
    body: {},
  });
  check("approve missing paymentId -> 400", r.status === 400, JSON.stringify(r.data));

  // -- complete: happy path (token verified, txid forwarded in body)
  mock.calls.length = 0;
  r = await req(base, "/api/payments/complete", {
    method: "POST",
    headers: { Authorization: `Bearer ${GOOD_TOKEN}` },
    body: { paymentId: PAYMENT_ID, txid: TXID },
  });
  check("complete happy path -> 200 + developer_completed", r.status === 200 && r.data.status && r.data.status.developer_completed === true, JSON.stringify(r.data));
  const completeCall = mock.calls.find((c) => c.url.includes("/complete"));
  check("complete forwarded txid + Key header", Boolean(completeCall) && completeCall.body.txid === TXID && completeCall.auth === `Key ${SERVER_KEY}`, JSON.stringify(completeCall));

  // -- complete: missing txid -> 400
  r = await req(base, "/api/payments/complete", {
    method: "POST",
    headers: { Authorization: `Bearer ${GOOD_TOKEN}` },
    body: { paymentId: PAYMENT_ID },
  });
  check("complete missing txid -> 400", r.status === 400, JSON.stringify(r.data));

  // -- complete: bad token -> 401
  r = await req(base, "/api/payments/complete", {
    method: "POST",
    headers: { Authorization: `Bearer ${BAD_TOKEN}` },
    body: { paymentId: PAYMENT_ID, txid: TXID },
  });
  check("complete bad token -> 401", r.status === 401, JSON.stringify(r.data));

  // -- wrong method / unknown route
  r = await req(base, "/api/verify", { method: "GET" });
  check("GET /api/verify -> 405", r.status === 405, JSON.stringify(r.data));
  r = await req(base, "/nope");
  check("unknown route -> 404", r.status === 404, JSON.stringify(r.data));

  // -- CORS preflight
  const pre = await fetch(base + "/api/verify", { method: "OPTIONS", headers: { Origin: "https://example.com", "Access-Control-Request-Method": "POST" } });
  check("OPTIONS preflight -> 204 + CORS headers", pre.status === 204 && Boolean(pre.headers.get("access-control-allow-origin")), String(pre.status));

  backend.kill();
  await new Promise((r2) => setTimeout(r2, 300));

  // -- instance WITHOUT a server key: approve/complete -> 503, verify still works
  const port2 = await freePort();
  const backend2 = await startBackend({ PORT: String(port2), PI_API_BASE: apiBase });
  const base2 = `http://127.0.0.1:${port2}`;
  r = await req(base2, "/health");
  check("no-key health reports keyConfigured false", r.status === 200 && r.data.keyConfigured === false, JSON.stringify(r.data));
  r = await req(base2, "/api/payments/approve", {
    method: "POST",
    headers: { Authorization: `Bearer ${GOOD_TOKEN}` },
    body: { paymentId: PAYMENT_ID },
  });
  check("no-key approve -> 503", r.status === 503, JSON.stringify(r.data));
  r = await req(base2, "/api/payments/complete", {
    method: "POST",
    headers: { Authorization: `Bearer ${GOOD_TOKEN}` },
    body: { paymentId: PAYMENT_ID, txid: TXID },
  });
  check("no-key complete -> 503", r.status === 503, JSON.stringify(r.data));
  r = await req(base2, "/api/verify", { method: "POST", body: { accessToken: GOOD_TOKEN } });
  check("no-key verify still works (needs no server key)", r.status === 200 && r.data.ok === true, JSON.stringify(r.data));
  backend2.kill();

  mock.srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("test harness error:", e);
  process.exit(1);
});
