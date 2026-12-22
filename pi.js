/**
 * VibeBook — Pi SDK integration.
 *
 * Implements the official Pi docs flow (developers.minepi.com):
 *   1. Load https://sdk.minepi.com/pi-sdk.js, then Pi.init({ version: "2.0", sandbox: true })
 *   2. Pi.authenticate(["username", "payments"], onIncompletePaymentFound)
 *      -> { accessToken, user: { uid, username } }
 *      The user object is PRESENTATION ONLY. A backend must verify identity
 *      with the Platform API (/me) using the access token.
 *   3. Pi.createPayment({ amount, memo, metadata }, callbacks)
 *      -> onReadyForServerApproval(paymentId)
 *      -> backend POST /v2/payments/{paymentId}/approve  (Key <API key>)
 *      -> onReadyForServerCompletion(paymentId, txid)
 *      -> backend POST /v2/payments/{paymentId}/complete (Key <API key>)
 *
 * PHASE 2 STATUS — app registered in the Developer Console (App ID
 * 6b0b4b26b7bfda3a99cbe179, Testnet) and the backend exists in server/.
 * Set VIBEBOOK_CONFIG.pi.backendUrl to the backend URL and the real flow
 * runs: PiBackend.verify() checks the access token against /me on the
 * server at sign-in, and approve()/complete() POST to the backend with
 * `Authorization: Bearer <accessToken>` (the backend verifies the token,
 * then calls the Platform API with the Server API Key). The key itself
 * lives only in the backend's environment (PI_SERVER_API_KEY), never here.
 * While backendUrl is empty the clearly-labelled DEMO simulation runs.
 *
 * NEVER put a Server API Key in this file or any client-side code.
 */
const PiIntegration = (() => {
  const SESSION_KEY = "vibebook_session_v1";
  let sdkLoaded = false;
  let sdkFailed = false;
  let initPromise = null;

  /** Pi Browser detection: its user agent contains "PiBrowser". */
  function isPiBrowser() {
    return /PiBrowser/i.test(navigator.userAgent || "");
  }

  /** 'pi-browser' when running inside Pi Browser, otherwise 'web-preview' (PiNet mode). */
  function environment() {
    return isPiBrowser() ? "pi-browser" : "web-preview";
  }

  function loadSdkScript() {
    return new Promise((resolve) => {
      if (typeof window.Pi !== "undefined") return resolve(true);
      const s = document.createElement("script");
      s.src = VIBEBOOK_CONFIG.pi.sdkUrl;
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    });
  }

  /** Load the SDK (if needed) and call Pi.init. Safe to call repeatedly. */
  function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const ok = await loadSdkScript();
      if (!ok || typeof window.Pi === "undefined") {
        sdkFailed = true;
        return false;
      }
      try {
        window.Pi.init({
          version: VIBEBOOK_CONFIG.pi.sdkVersion,
          sandbox: VIBEBOOK_CONFIG.pi.sandbox,
        });
        sdkLoaded = true;
        return true;
      } catch (e) {
        console.warn("[VibeBook] Pi.init failed:", e);
        sdkFailed = true;
        return false;
      }
    })();
    return initPromise;
  }

  function sdkAvailable() {
    return sdkLoaded && typeof window.Pi !== "undefined";
  }

  // ---------------------------------------------------------------- session
  function getSession() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
    } catch (e) {
      return null;
    }
  }

  function setSession(session) {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch (e) {
      /* storage unavailable — session lives only in memory for this page */
    }
    document.dispatchEvent(new CustomEvent("vibebook:auth", { detail: session }));
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {}
    document.dispatchEvent(new CustomEvent("vibebook:auth", { detail: null }));
  }

  // ------------------------------------------------------------------- auth
  /**
   * Sign in with Pi — the ONLY login in VibeBook (no email, no third-party).
   * In Pi Browser this calls the real Pi.authenticate. In a normal browser
   * there is no Pi session, so the caller gets a guest-preview session
   * instead (clearly labelled; it cannot pay real Pi).
   * Returns the session object, or null if the user cancels.
   */
  async function signIn() {
    const ready = await init();
    if (ready && sdkAvailable()) {
      try {
        const auth = await window.Pi.authenticate(
          VIBEBOOK_CONFIG.pi.scopes,
          onIncompletePaymentFound
        );
        let username = auth.user.username;
        let uid = auth.user.uid;
        // Phase 2: when a backend is configured, sign-in is only complete
        // once the server verifies the access token against Pi /me.
        // Per Pi docs, never authorize off client-side user data alone.
        if (PiBackend.isConfigured()) {
          try {
            const verified = await PiBackend.verify(auth.accessToken);
            if (verified && verified.ok && verified.user) {
              username = verified.user.username || username;
              uid = verified.user.uid || uid;
            } else {
              console.warn("[VibeBook] Backend could not verify Pi sign-in; not signing in.");
              return null;
            }
          } catch (e) {
            console.warn("[VibeBook] Backend verification failed; not signing in:", e);
            return null;
          }
        }
        const session = {
          username,
          uid,
          accessToken: auth.accessToken,
          guest: false,
        };
        setSession(session);
        return session;
      } catch (e) {
        console.warn("[VibeBook] Pi.authenticate cancelled/failed:", e);
        return null;
      }
    }
    // No Pi SDK session (normal browser / PiNet preview): guest preview.
    const session = { username: "Guest", uid: null, accessToken: null, guest: true };
    setSession(session);
    return session;
  }

  function signOut() {
    clearSession();
  }

  /**
   * Fires during Pi.authenticate when the user has a payment that was
   * started but never completed. Per Pi docs, the payment identifier must
   * go to the backend so it can complete it. In Phase 1 (no backend) we
   * record it locally and surface it on the booking page.
   */
  function onIncompletePaymentFound(payment) {
    console.warn("[VibeBook] Incomplete payment found:", payment && payment.identifier);
    try {
      const found = JSON.parse(localStorage.getItem("vibebook_incomplete_v1") || "[]");
      if (payment && payment.identifier && !found.includes(payment.identifier)) {
        found.push(payment.identifier);
        localStorage.setItem("vibebook_incomplete_v1", JSON.stringify(found));
      }
    } catch (e) {}
  }

  // ------------------------------------------------------- backend adapter
  /**
   * THE plug-in point for server-side payment verification.
   * When VIBEBOOK_CONFIG.pi.backendUrl is set:
   *   verify(accessToken)  POST {backendUrl}/api/verify { accessToken }
   *     -> backend GETs Pi /v2/me with `Authorization: Bearer <accessToken>`
   *        (per Pi docs, /me is verified with the USER token, not the key).
   *   approve(paymentId)   POST {backendUrl}/api/payments/approve { paymentId }
   *   complete(paymentId, txid) POST {backendUrl}/api/payments/complete { paymentId, txid }
   * approve()/complete() also send `Authorization: Bearer <accessToken>`
   * (Pi docs example); the backend verifies the token via /me before it
   * calls the Pi Platform API with the Server API Key:
   *   POST /v2/payments/{paymentId}/approve and
   *   POST /v2/payments/{paymentId}/complete (body { txid })
   *   with header `Authorization: Key <PI_SERVER_API_KEY>`.
   * approve()/complete() take an optional { real: true } flag: only the
   * real Pi.createPayment path passes it. Demo calls always simulate,
   * even when a backend is configured.
   * While backendUrl is empty, verify() reports demo-ok and approve()/
   * complete() simulate success after a short delay so the booking flow
   * can be tested end to end. Demo results are always labelled "Demo"
   * in the UI.
   */
  const PiBackend = {
    isConfigured() {
      return Boolean(VIBEBOOK_CONFIG.pi.backendUrl);
    },
    authHeader() {
      const s = getSession();
      return s && s.accessToken ? "Bearer " + s.accessToken : "";
    },
    async verify(accessToken) {
      if (!this.isConfigured()) {
        return { ok: true, demo: true };
      }
      const res = await fetch(VIBEBOOK_CONFIG.pi.backendUrl + "/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-VibeBook-Network": VIBEBOOK_CONFIG.pi.sandbox ? "testnet" : "mainnet" },
        body: JSON.stringify({ accessToken }),
      });
      if (!res.ok) throw new Error("Backend verify failed: " + res.status);
      return res.json();
    },
    async approve(paymentId, opts) {
      // Only the REAL payment path (opts.real) ever talks to the backend.
      // The demo path calls approve() without the flag and always simulates,
      // so a guest preview never sends a fake paymentId to the real server.
      if (!this.isConfigured() || !(opts && opts.real)) {
        await new Promise((r) => setTimeout(r, 600)); // simulate server round-trip
        return { ok: true, demo: true };
      }
      const res = await fetch(VIBEBOOK_CONFIG.pi.backendUrl + "/api/payments/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: this.authHeader(), "X-VibeBook-Network": VIBEBOOK_CONFIG.pi.sandbox ? "testnet" : "mainnet" },
        body: JSON.stringify({ paymentId }),
      });
      if (!res.ok) throw new Error("Backend approve failed: " + res.status);
      return res.json();
    },
    async complete(paymentId, txid, opts) {
      if (!this.isConfigured() || !(opts && opts.real)) {
        await new Promise((r) => setTimeout(r, 600));
        return { ok: true, demo: true };
      }
      const res = await fetch(VIBEBOOK_CONFIG.pi.backendUrl + "/api/payments/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: this.authHeader(), "X-VibeBook-Network": VIBEBOOK_CONFIG.pi.sandbox ? "testnet" : "mainnet" },
        body: JSON.stringify({ paymentId, txid }),
      });
      if (!res.ok) throw new Error("Backend complete failed: " + res.status);
      return res.json();
    },
  };

  // --------------------------------------------------------------- payments
  /**
   * Create a deposit payment for a booking.
   *   payment = { amount, memo, metadata, bookingRef }
   *   onStatus(stage) — UI progress callback: 'starting' | 'awaiting-approval'
   *     | 'awaiting-completion' | 'confirmed' | 'cancelled' | 'error'
   * Returns { paymentId, txid, demo } on success.
   *
   * REAL path (Pi Browser + backend configured): calls Pi.createPayment;
   * the SDK opens the Pi payment sheet, the user confirms, and the
   * callbacks drive the backend handshake.
   *
   * DEMO path (no backend yet, or normal browser): simulates the same
   * callback sequence locally. No real Pi moves. The result is marked
   * demo: true and the UI must show the Demo badge.
   */
  async function createDepositPayment(payment, onStatus) {
    const status = onStatus || (() => {});
    const backendReady = PiBackend.isConfigured();
    const sdkReady = await init();

    if (sdkReady && sdkAvailable() && backendReady && isPiBrowser()) {
      // ---- REAL Pi payment (Phase 2: backend configured) ----
      return new Promise((resolve, reject) => {
        status("starting");
        window.Pi.createPayment(
          { amount: payment.amount, memo: payment.memo, metadata: payment.metadata },
          {
            onReadyForServerApproval: async (paymentId) => {
              status("awaiting-approval");
              try {
                await PiBackend.approve(paymentId, { real: true });
              } catch (e) {
                status("error");
                reject(e);
              }
            },
            onReadyForServerCompletion: async (paymentId, txid) => {
              status("awaiting-completion");
              try {
                await PiBackend.complete(paymentId, txid, { real: true });
                status("confirmed");
                resolve({ paymentId, txid, demo: false });
              } catch (e) {
                status("error");
                reject(e);
              }
            },
            onCancel: (paymentId) => {
              status("cancelled");
              reject(new Error("Payment cancelled by user."));
            },
            onError: (error) => {
              status("error");
              reject(new Error("Pi payment error: " + (error && error.message ? error.message : error)));
            },
          }
        );
      });
    }

    // ---- DEMO path (Phase 1): same shape, simulated locally ----
    status("starting");
    const demoPaymentId = "demo-" + payment.bookingRef;
    await new Promise((r) => setTimeout(r, 500));
    status("awaiting-approval");
    await PiBackend.approve(demoPaymentId);
    status("awaiting-completion");
    await PiBackend.complete(demoPaymentId, "demo-txid-" + payment.bookingRef);
    status("confirmed");
    return { paymentId: demoPaymentId, txid: "demo-txid-" + payment.bookingRef, demo: true };
  }

  return {
    init,
    isPiBrowser,
    environment,
    sdkAvailable,
    getSession,
    setSession,
    signIn,
    signOut,
    onIncompletePaymentFound,
    PiBackend,
    createDepositPayment,
  };
})();
