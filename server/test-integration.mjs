/**
 * VibeBook Phase 2 integration test — frontend + backend + mocked Pi API.
 *
 * Starts: mock Pi Platform API -> real backend (server.js) -> static file
 * server for the app. Drives the app in headless Chromium and asserts:
 *  - every page loads with zero console errors and zero failed requests
 *  - the booking demo flow still works end to end (demo simulation)
 *  - PiBackend.verify() hits the real backend and validates tokens
 *  - PiBackend.approve()/complete() with { real: true } complete the full
 *    frontend -> backend -> Pi Platform API chain (mocked)
 *  - the demo path never touches the real backend (no approve/complete
 *    calls reach the mock when the flow is a demo)
 *
 * Run:  node test-integration.mjs
 * Exit 0 = all pass, 1 = any failure.
 */
import http from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "/home/hatch/workspace/opengame-jam-test/node_modules/playwright-core/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(__dirname, "..");
const EXE = "/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell";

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

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".md": "text/plain", ".png": "image/png" };
import fs from "node:fs";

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
          if (req.headers.authorization === `Bearer ${GOOD_TOKEN}`) return send(200, { uid: "user-uid-1", username: "kingz247" });
          return send(401, { error: "invalid token" });
        }
        const m = req.url.match(/^\/v2\/payments\/([^/]+)\/(approve|complete)$/);
        if (req.method === "POST" && m) {
          if (req.headers.authorization !== `Key ${SERVER_KEY}`) return send(401, { error: "bad api key" });
          if (m[2] === "approve") return send(200, { identifier: m[1], status: { developer_approved: true } });
          if (body.txid !== TXID) return send(400, { error: "bad txid" });
          return send(200, { identifier: m[1], status: { developer_completed: true }, txid: TXID });
        }
        return send(404, { error: "not found" });
      });
    });
    srv.listen(0, "127.0.0.1", () => resolve({ srv, port: srv.address().port, calls }));
  });
}

function startStatic() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
      const file = path.join(APP_DIR, urlPath === "/" ? "index.html" : urlPath);
      if (!file.startsWith(APP_DIR)) {
        res.writeHead(403);
        return res.end();
      }
      fs.readFile(file, (err, data) => {
        if (err) {
          res.writeHead(404);
          return res.end("not found");
        }
        res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
        res.end(data);
      });
    });
    srv.listen(0, "127.0.0.1", () => resolve({ srv, port: srv.address().port }));
  });
}

function startBackend(env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, "server.js")], {
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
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

async function main() {
  console.log("VibeBook Phase 2 integration test (frontend + backend + mocked Pi API)");
  const mock = await startMockApi();
  const backendPort = await freePort();
  const backend = await startBackend({
    PORT: String(backendPort),
    PI_API_BASE: `http://127.0.0.1:${mock.port}/v2`,
    PI_SERVER_API_KEY: SERVER_KEY,
  });
  const backendUrl = `http://127.0.0.1:${backendPort}`;
  const stat = await startStatic();
  const appBase = `http://127.0.0.1:${stat.port}`;

  const browser = await chromium.launch({ executablePath: EXE });
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  const consoleErrors = [];
  const failedRequests = [];
  // NOTE: sdk.minepi.com cannot load in this sandbox (proxy blocks it;
  // Phase 1 recorded the same limit). The app degrades to PiNet preview
  // exactly as designed, so SDK load failures are excluded here.
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("sdk.minepi.com") && !m.text().includes("ERR_TUNNEL_CONNECTION_FAILED")) consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push("pageerror: " + e.message));
  page.on("requestfailed", (r) => {
    if (!r.url().includes("sdk.minepi.com")) failedRequests.push(r.url());
  });

  // -- every page loads clean
  for (const p of ["index.html", "browse.html", "dj.html", "book.html", "privacy.html"]) {
    consoleErrors.length = 0;
    failedRequests.length = 0;
    await page.goto(appBase + "/" + p, { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(800);
    check(`${p} loads, no console errors`, consoleErrors.length === 0, consoleErrors.join(" | ").slice(0, 300));
    check(`${p} loads, no failed requests`, failedRequests.length === 0, failedRequests.join(", ").slice(0, 300));
  }

  // -- demo deposit flow still works end to end (no backend configured yet)
  const demo = await page.evaluate(async () => {
    const stages = [];
    const r = await PiIntegration.createDepositPayment(
      { amount: 10, memo: "VibeBook deposit test", metadata: { test: true }, bookingRef: "VB-TEST1" },
      (s) => stages.push(s)
    );
    return { result: r, stages };
  });
  check("demo deposit flow confirms with demo:true", demo.result && demo.result.demo === true && demo.result.paymentId === "demo-VB-TEST1", JSON.stringify(demo.result));
  check("demo flow went through all stages", demo.stages.join(",") === "starting,awaiting-approval,awaiting-completion,confirmed", demo.stages.join(","));
  check("demo flow never called the real backend", !mock.calls.some((c) => c.url.includes("/payments/")));

  // -- point the frontend at the real backend and verify tokens
  await page.evaluate((url) => {
    VIBEBOOK_CONFIG.pi.backendUrl = url;
  }, backendUrl);

  const verifyGood = await page.evaluate(async () => {
    try {
      return await PiIntegration.PiBackend.verify("good-user-token");
    } catch (e) {
      return { error: String(e.message || e) };
    }
  });
  check("PiBackend.verify(good token) -> ok + kingz247", verifyGood.ok === true && verifyGood.user && verifyGood.user.username === "kingz247", JSON.stringify(verifyGood));

  const verifyBad = await page.evaluate(async () => {
    try {
      return await PiIntegration.PiBackend.verify("bad-user-token");
    } catch (e) {
      return { error: String(e.message || e) };
    }
  });
  check("PiBackend.verify(bad token) -> throws", Boolean(verifyBad.error) && verifyBad.error.includes("401"), JSON.stringify(verifyBad));

  // -- real approve/complete with a real session token: full chain
  mock.calls.length = 0;
  const realFlow = await page.evaluate(async () => {
    PiIntegration.setSession({ username: "kingz247", uid: "user-uid-1", accessToken: "good-user-token", guest: false });
    const out = {};
    try {
      out.approve = await PiIntegration.PiBackend.approve("pay-abc-123", { real: true });
    } catch (e) {
      out.approveError = String(e.message || e);
    }
    try {
      out.complete = await PiIntegration.PiBackend.complete("pay-abc-123", "txid-xyz-789", { real: true });
    } catch (e) {
      out.completeError = String(e.message || e);
    }
    return out;
  });
  check("real approve -> developer_approved from mocked Pi", realFlow.approve && realFlow.approve.status && realFlow.approve.status.developer_approved === true, JSON.stringify(realFlow));
  check("real complete -> developer_completed from mocked Pi", realFlow.complete && realFlow.complete.status && realFlow.complete.status.developer_completed === true, JSON.stringify(realFlow));
  const approveCall = mock.calls.find((c) => c.url.includes("/approve"));
  check("backend called Platform approve with Key header", Boolean(approveCall) && approveCall.auth === `Key ${SERVER_KEY}`);
  const meCalls = mock.calls.filter((c) => c.url === "/v2/me");
  check("backend verified the token via /me before approving", meCalls.length >= 1 && meCalls.every((c) => c.auth === `Bearer ${GOOD_TOKEN}`), `me calls: ${meCalls.length}`);

  // -- real approve as guest (no token) must fail, not silently demo
  const guestApprove = await page.evaluate(async () => {
    PiIntegration.setSession({ username: "Guest", uid: null, accessToken: null, guest: true });
    try {
      const r = await PiIntegration.PiBackend.approve("pay-abc-123", { real: true });
      return { returned: r };
    } catch (e) {
      return { error: String(e.message || e) };
    }
  });
  check("real approve as guest -> fails (401), never demo-confirms", Boolean(guestApprove.error) && guestApprove.error.includes("401"), JSON.stringify(guestApprove));

  await browser.close();
  backend.kill();
  stat.srv.close();
  mock.srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("integration test harness error:", e);
  process.exit(1);
});
