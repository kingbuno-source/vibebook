/**
 * VibeBook — shared UI shell: header, Pi environment banner, auth button,
 * toasts, booking storage, small helpers. Loaded on every page after
 * config.js, data.js and pi.js.
 */
const VibeBookApp = (() => {
  const BOOKINGS_KEY = "vibebook_bookings_v1";

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatPi(n) {
    const v = Number(n);
    return (Number.isInteger(v) ? String(v) : v.toFixed(2)) + " π";
  }

  function formatDate(iso) {
    if (!iso) return "";
    const d = new Date(iso + "T12:00:00");
    return d.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  function toast(msg, kind) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.className = "toast show" + (kind === "error" ? " error" : "");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 3500);
  }

  // ------------------------------------------------------------ bookings
  function getBookings() {
    try {
      return JSON.parse(localStorage.getItem(BOOKINGS_KEY) || "[]");
    } catch (e) {
      return [];
    }
  }

  function saveBooking(booking) {
    const list = getBookings();
    list.unshift(booking);
    try {
      localStorage.setItem(BOOKINGS_KEY, JSON.stringify(list));
    } catch (e) {}
    return booking;
  }

  function makeBookingRef() {
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let s = "";
    for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return VIBEBOOK_CONFIG.booking.refPrefix + s;
  }

  // ------------------------------------------------------------ auth UI
  function renderAuth() {
    const session = PiIntegration.getSession();
    const btn = $("#auth-btn");
    const label = $("#auth-label");
    if (!btn) return;
    if (session) {
      const name = session.guest ? "Guest (preview)" : "@" + session.username;
      if (label) label.textContent = name;
      btn.textContent = "Sign out";
      btn.dataset.state = "signed-in";
      btn.onclick = () => {
        PiIntegration.signOut();
        toast("Signed out.");
      };
    } else {
      if (label) label.textContent = "";
      btn.textContent = "Sign in with Pi";
      btn.dataset.state = "signed-out";
      btn.onclick = async () => {
        btn.disabled = true;
        btn.textContent = "Signing in…";
        const s = await PiIntegration.signIn();
        btn.disabled = false;
        if (s) {
          toast(s.guest ? "Browsing as guest (preview)." : "Signed in as @" + s.username + ".");
        } else {
          toast("Sign-in was cancelled.", "error");
          renderAuth();
        }
      };
    }
  }

  // ------------------------------------------------------------ Pi banner
  function renderBanner() {
    const banner = $("#pi-banner");
    if (!banner) return;
    const env = PiIntegration.environment();
    const demo = !PiIntegration.PiBackend.isConfigured();
    if (env === "pi-browser") {
      banner.className = "pi-banner pi-browser";
      banner.innerHTML =
        "<strong>You are in Pi Browser.</strong> Pi sign-in and Pi payments are available." +
        (demo ? " <span class='demo-badge'>Demo mode — no real Pi moves</span>" : "");
    } else {
      banner.className = "pi-banner web-preview";
      banner.innerHTML =
        "<strong>PiNet preview.</strong> You are browsing in a normal web browser — " +
        "everything works for preview, but Pi sign-in and real Pi payments need Pi Browser. " +
        "Bookings here use a clearly-labelled demo deposit." +
        (demo ? " <span class='demo-badge'>Demo mode — no real Pi moves</span>" : "");
    }
  }

  // ------------------------------------------------------------ page init
  function initPage() {
    // App name everywhere (rename = change config.appName).
    document.querySelectorAll("[data-app-name]").forEach((el) => {
      el.textContent = VIBEBOOK_CONFIG.appName;
    });
    const titleEl = document.querySelector("[data-page-title]");
    if (titleEl) {
      document.title =
        VIBEBOOK_CONFIG.appName + " — " + titleEl.getAttribute("data-page-title");
    }
    document.querySelectorAll("[data-app-tagline]").forEach((el) => {
      el.textContent = VIBEBOOK_CONFIG.tagline;
    });

    renderAuth();
    renderBanner();
    PiIntegration.init(); // start loading the Pi SDK in the background
    document.addEventListener("vibebook:auth", () => {
      renderAuth();
    });
  }

  // DJ card used on home + browse pages.
  function djCard(dj) {
    const initials = dj.name
      .replace(/^DJ\s+/i, "")
      .split(" ")
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    const ratingHtml =
      dj.rating == null
        ? "<span class='muted'>New on VibeBook</span>"
        : "<span class='stars'>★ " + dj.rating.toFixed(1) + "</span> <span class='muted'>(" + dj.reviews + " reviews)</span>";
    const badges =
      (dj.anchor ? "<span class='badge anchor'>Anchor DJ</span>" : "") +
      (dj.demo ? "<span class='badge demo'>Demo listing</span>" : "");
    return (
      "<article class='dj-card'>" +
      "<div class='dj-avatar' aria-hidden='true'>" + esc(initials) + "</div>" +
      "<div class='dj-card-body'>" +
      "<h3>" + esc(dj.name) + " " + badges + "</h3>" +
      "<p class='muted'>" + esc(dj.city) + ", " + esc(dj.state) + " · " + esc(dj.handle) + "</p>" +
      "<p>" + esc(dj.tagline) + "</p>" +
      "<p class='chips'>" + dj.genres.map((g) => "<span class='chip'>" + esc(g) + "</span>").join("") + "</p>" +
      "<p>" + ratingHtml + "</p>" +
      "<p class='rate'>From <strong>" + formatPi(dj.ratePi) + "</strong> / event · Deposit " + formatPi(depositForRate(dj.ratePi)) + "</p>" +
      "<a class='btn' href='dj.html?id=" + encodeURIComponent(dj.id) + "'>View profile</a>" +
      "</div></article>"
    );
  }

  return {
    $,
    esc,
    formatPi,
    formatDate,
    toast,
    getBookings,
    saveBooking,
    makeBookingRef,
    renderAuth,
    renderBanner,
    initPage,
    djCard,
  };
})();

document.addEventListener("DOMContentLoaded", () => VibeBookApp.initPage());
