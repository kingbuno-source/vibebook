/**
 * VibeBook DJ listings (seed data for Phase 1).
 *
 * KINGZ (id "kingz") is the anchor listing and uses only real, verified
 * facts: DJ Kingz, based in Ado-Ekiti, Ekiti State, Nigeria. No gig history,
 * no fake reviews, no invented rates are claimed for him:
 *   - ratePi: 50 is a PLACEHOLDER so the deposit flow can be demoed end to
 *     end. It is labelled "Sample rate" in the UI. Kingz must set his real
 *     rate before launch (see README.md).
 *   - reviews: 0 — the UI shows "New on VibeBook", not invented stars.
 *   - genres: confirm with Kingz before launch.
 *   - sets: generic service descriptions, labelled "Sample set list".
 *
 * The other three DJs are fictional SAMPLE listings (demo: true) so the
 * browse page is not a single card. They are labelled "Demo listing" in the
 * UI and must be replaced by real onboarded DJs before launch.
 */
const VIBEBOOK_DJS = [
  {
    id: "kingz",
    name: "DJ Kingz",
    handle: "@djkingz247",
    tagline: "Ado-Ekiti's party starter — Afrobeats, Amapiano and Hip-Hop, live.",
    city: "Ado-Ekiti",
    state: "Ekiti State",
    country: "Nigeria",
    genres: ["Afrobeats", "Amapiano", "Hip-Hop"],
    rating: null, // no invented reviews
    reviews: 0,
    ratePi: 50, // PLACEHOLDER — Kingz sets his real rate before launch
    rateNote: "Sample rate — set by Kingz before launch.",
    anchor: true,
    demo: false,
    bio: "DJ Kingz is a DJ based in Ado-Ekiti, Ekiti State, Nigeria. Book him for parties, weddings and club nights.",
    services: ["Wedding", "Party", "Club night", "Corporate event"],
    sets: [
      { name: "Opening Set", desc: "Warm-up grooves to get the room moving." },
      { name: "Peak Hour", desc: "High-energy Afrobeats and Amapiano at full tilt." },
      { name: "Closing Set", desc: "Smooth wind-down tracks to end the night right." },
    ],
    setsNote: "Sample set list — Kingz to replace with his real sets.",
    unavailableDates: ["2027-01-01", "2027-01-02"],
  },
  {
    id: "amara",
    name: "DJ Amara",
    handle: "@dj_amara",
    tagline: "Lagos house and Afrobeats — clean mixes, big energy.",
    city: "Lagos",
    state: "Lagos State",
    country: "Nigeria",
    genres: ["Afrobeats", "House"],
    rating: null, // sample profile — no invented reviews
    reviews: 0,
    ratePi: 40,
    rateNote: "Sample rate (demo listing).",
    anchor: false,
    demo: true,
    bio: "Sample DJ profile for the VibeBook demo. Real DJ profiles will replace this listing before launch.",
    services: ["Party", "Club night", "Corporate event"],
    sets: [
      { name: "Sunset House", desc: "Deep house for golden-hour sets." },
      { name: "Lagos Nights", desc: "Afrobeats and street-pop back to back." },
    ],
    setsNote: "Sample set list.",
    unavailableDates: ["2027-01-03"],
  },
  {
    id: "tunde",
    name: "DJ Tunde Beats",
    handle: "@tundebeats",
    tagline: "Ibadan's Fuji and Afrobeats selector.",
    city: "Ibadan",
    state: "Oyo State",
    country: "Nigeria",
    genres: ["Fuji", "Afrobeats"],
    rating: null, // sample profile — no invented reviews
    reviews: 0,
    ratePi: 35,
    rateNote: "Sample rate (demo listing).",
    anchor: false,
    demo: true,
    bio: "Sample DJ profile for the VibeBook demo. Real DJ profiles will replace this listing before launch.",
    services: ["Wedding", "Party"],
    sets: [
      { name: "Fuji Classics", desc: "Classic Fuji selections for all ages." },
      { name: "Owambe Mix", desc: "Party-starting Afrobeats for celebrations." },
    ],
    setsNote: "Sample set list.",
    unavailableDates: ["2027-01-04"],
  },
  {
    id: "zee",
    name: "DJ Zee",
    handle: "@djzee",
    tagline: "Abuja Amapiano and Hip-Hop — late-night specialist.",
    city: "Abuja",
    state: "FCT",
    country: "Nigeria",
    genres: ["Amapiano", "Hip-Hop"],
    rating: null, // sample profile — no invented reviews
    reviews: 0,
    ratePi: 45,
    rateNote: "Sample rate (demo listing).",
    anchor: false,
    demo: true,
    bio: "Sample DJ profile for the VibeBook demo. Real DJ profiles will replace this listing before launch.",
    services: ["Club night", "Party", "Corporate event"],
    sets: [
      { name: "Amapiano Nights", desc: "Log-drum driven Amapiano all night." },
      { name: "Hip-Hop Hour", desc: "Old school and new school Hip-Hop." },
    ],
    setsNote: "Sample set list.",
    unavailableDates: ["2027-01-01"],
  },
];

function getDjById(id) {
  return VIBEBOOK_DJS.find((d) => d.id === id) || null;
}

function allCities() {
  return [...new Set(VIBEBOOK_DJS.map((d) => d.city))].sort();
}

function allGenres() {
  return [...new Set(VIBEBOOK_DJS.flatMap((d) => d.genres))].sort();
}

// True if the DJ already has a booking on this ISO date (YYYY-MM-DD).
function isDateUnavailable(dj, isoDate) {
  return dj.unavailableDates.includes(isoDate);
}

// Next 5 dates (from tomorrow) that are not unavailable, for display.
function nextAvailableDates(dj, count) {
  const out = [];
  const d = new Date();
  d.setDate(d.getDate() + VIBEBOOK_CONFIG.booking.minDaysAhead);
  while (out.length < (count || 5)) {
    const iso = d.toISOString().slice(0, 10);
    if (!isDateUnavailable(dj, iso)) out.push(iso);
    d.setDate(d.getDate() + 1);
  }
  return out;
}
