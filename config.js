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
  version: "1.0.0-hackathon",
  description:
    "VibeBook is a DJ and event booking app for the Pi ecosystem. Find a DJ, pick a date, and pay your booking deposit in Pi.",

  pi: {
    // Official Pi JS SDK — the only external script the app loads (required by Pi docs).
    sdkUrl: "https://sdk.minepi.com/pi-sdk.js",
    sdkVersion: "2.0",
    // One codebase, two registered Pi apps (Pi forbids changing an app's
    // network, and each app needs a unique verified URL):
    //   vibebook-kingz.netlify.app  = Mainnet production (sandbox false)
    //   kingbuno-source.github.io   = Testnet staging   (sandbox true)
    // localhost stays Testnet for development.
    sandbox: !/(^|\.)vibebook-kingz\.netlify\.app$/.test(location.hostname),
    // Scopes requested at sign-in. 'payments' is required for deposits.
    scopes: ["username", "payments"],
    // Backend: Netlify Functions on the production site (free tier).
    // It holds the Server API Keys in environment variables only and
    // picks Testnet vs Mainnet key from the X-VibeBook-Network header.
    backendUrl: "https://vibebook-kingz.netlify.app",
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
