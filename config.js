/**
 * VibeBook — single source of truth for app identity and Pi configuration.
 *
 * RENAME: change `appName` here and the header, footer, page titles and
 * meta descriptions update at runtime (app.js applies it on every page).
 * Also update the <title> fallback text in each HTML file if you want the
 * static title to match before JavaScript runs.
 */
const VIBEBOOK_CONFIG = {
  appName: "VibeBook",
  tagline: "Book a DJ. Pay in Pi.",
  version: "0.2.0-phase2",
  description:
    "VibeBook is a DJ and event booking app for the Pi ecosystem. Find a DJ, pick a date, and pay your booking deposit in Pi.",

  pi: {
    // Official Pi JS SDK — the only external script the app loads (required by Pi docs).
    sdkUrl: "https://sdk.minepi.com/pi-sdk.js",
    sdkVersion: "2.0",
    // Phase 1 runs in SANDBOX / TESTNET mode. Flip to false only after the app
    // is registered in the Developer Web Console and the backend is live.
    sandbox: true,
    // Scopes requested at sign-in. 'payments' is required for deposits.
    scopes: ["username", "payments"],
    // TODO (Phase 2): set this to the backend URL once the server exists.
    // When empty, pi.js runs the clearly-labelled DEMO deposit flow (no real
    // Pi moves) so the booking flow can be tested end to end.
    // Example: "https://api.vibebook.example"
    backendUrl: "",
    // Platform API base (Pi docs). Only used by the backend, never the browser.
    apiBase: "https://api.minepi.com/v2",
  },

  booking: {
    // Deposit is 20% of the DJ's event rate, paid in Pi.
    depositRate: 0.2,
    // Earliest bookable date is tomorrow.
    minDaysAhead: 1,
    // Booking references look like VB-7K2Q9P.
    refPrefix: "VB-",
  },

  demo: {
    // Demo mode is ON while no backend is configured. Every demo screen and
    // demo booking carries a visible "Demo" badge so nobody mistakes a
    // simulated deposit for a real Pi payment.
    badgeText: "Demo mode — no real Pi moves",
  },
};

// Deposit amount for a given event rate (Pi).
function depositForRate(ratePi) {
  return Math.round(ratePi * VIBEBOOK_CONFIG.booking.depositRate * 100) / 100;
}
