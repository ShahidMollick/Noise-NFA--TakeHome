/* ════════════════════════════════════════════════════════════════
   CONTEXT RESOLVER

   Turns public, topical inputs into the handful of booleans the
   generator actually reads. Nothing here touches user data.

   Two sources, one output shape:
     • LIVE      — real forecast, real air quality, real festival
                   dates (see signals.ts). Preferred.
     • CLIMATOLOGY — hardcoded seasonal norms. Used when the network
                   is unavailable, and as the offline default so the
                   repo runs with no dependencies at all.

   `resolveContext` stays a PURE function of (city, date, signals).
   The fetching lives in signals.ts. That split is what makes the
   live path optional rather than load-bearing.
   ════════════════════════════════════════════════════════════════ */

export type CityTier = "metro" | "tier2";

export type ClimateZone =
  | "west_coast_monsoon"
  | "north_plains"
  | "deccan_plateau"
  | "east_humid"
  | "south_coastal"
  | "central";

export type City = {
  id: string;
  name: string;
  tier: CityTier;
  zone: ClimateZone;
  /** For the live weather and air-quality lookups. */
  lat: number;
  lon: number;
};

/* A deliberate mix of metros and smaller cities. The operator
   dashboard segments on `tier` before any kill decision, because a
   challenge can thrive in Bengaluru and die in Indore, and the
   aggregate would hide it. */
export const CITIES: City[] = [
  { id: "mumbai", name: "Mumbai", tier: "metro", zone: "west_coast_monsoon", lat: 19.076, lon: 72.877 },
  { id: "delhi", name: "Delhi", tier: "metro", zone: "north_plains", lat: 28.614, lon: 77.209 },
  { id: "bengaluru", name: "Bengaluru", tier: "metro", zone: "deccan_plateau", lat: 12.972, lon: 77.594 },
  { id: "kolkata", name: "Kolkata", tier: "metro", zone: "east_humid", lat: 22.573, lon: 88.364 },
  { id: "chennai", name: "Chennai", tier: "metro", zone: "south_coastal", lat: 13.083, lon: 80.270 },
  { id: "pune", name: "Pune", tier: "tier2", zone: "deccan_plateau", lat: 18.520, lon: 73.857 },
  { id: "indore", name: "Indore", tier: "tier2", zone: "central", lat: 22.720, lon: 75.858 },
  { id: "jaipur", name: "Jaipur", tier: "tier2", zone: "north_plains", lat: 26.912, lon: 75.787 },
  { id: "lucknow", name: "Lucknow", tier: "tier2", zone: "north_plains", lat: 26.847, lon: 80.947 },
  { id: "coimbatore", name: "Coimbatore", tier: "tier2", zone: "south_coastal", lat: 11.017, lon: 76.956 },
];

export function cityById(id: string): City | null {
  return CITIES.find((c) => c.id === id) ?? null;
}

/** Nearest curated city to a pair of coordinates.
 *
 *  Slate generation works for any place on earth, but a JOIN has to
 *  persist against a city the health engine can segment on — otherwise
 *  every participant becomes their own cohort of one and the tier
 *  split that the kill rule depends on stops existing. So a detected
 *  location snaps to the nearest curated city rather than minting a
 *  new one. Equirectangular distance is plenty at this scale. */
export function nearestCuratedCity(lat: number, lon: number): City {
  let best = CITIES[0];
  let bestD = Infinity;
  for (const c of CITIES) {
    const x = (lon - c.lon) * Math.cos(((lat + c.lat) * Math.PI) / 360);
    const y = lat - c.lat;
    const d = x * x + y * y;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

type ZoneProfile = {
  monsoonMonths: number[];
  extremeHeatMonths: number[];
  aqiRiskMonths: number[];
  coldMonths: number[];
};

/* Month numbers are 1-indexed. Fallback only — the live path
   supersedes every one of these. Kept because a demo with no network
   must still produce a sensible, localised slate. */
const ZONE_PROFILES: Record<ClimateZone, ZoneProfile> = {
  west_coast_monsoon: {
    monsoonMonths: [6, 7, 8, 9],
    extremeHeatMonths: [4, 5],
    aqiRiskMonths: [],
    coldMonths: [],
  },
  north_plains: {
    monsoonMonths: [7, 8],
    extremeHeatMonths: [4, 5, 6],
    aqiRiskMonths: [11, 12, 1, 2],
    coldMonths: [12, 1],
  },
  deccan_plateau: {
    monsoonMonths: [6, 7, 8, 9],
    extremeHeatMonths: [4],
    aqiRiskMonths: [],
    coldMonths: [],
  },
  east_humid: {
    monsoonMonths: [6, 7, 8, 9],
    extremeHeatMonths: [4, 5],
    aqiRiskMonths: [12, 1],
    coldMonths: [1],
  },
  south_coastal: {
    monsoonMonths: [10, 11, 12],
    extremeHeatMonths: [4, 5, 6],
    aqiRiskMonths: [],
    coldMonths: [],
  },
  central: {
    monsoonMonths: [7, 8, 9],
    extremeHeatMonths: [4, 5],
    aqiRiskMonths: [11, 12],
    coldMonths: [12, 1],
  },
};

export type CalendarEvent =
  | "new_year_reset"
  | "post_diwali"
  | "exam_season"
  | "holi"
  | "none";

/* ── Live signal shape (produced by signals.ts) ─────────────────── */

export type LiveSignals = {
  fetchedAt: string;
  weather: {
    /** Days in the next 7 with meaningful rain (≥2.5mm). */
    rainDays: number;
    rainMm: number;
    maxTempC: number;
    minTempC: number;
  } | null;
  air: { pm25: number; usAqi: number } | null;
  /** Real festival dates, ISO yyyy-mm-dd. */
  holidays: { date: string; name: string }[] | null;
};

/* ── Thresholds, named rather than inlined ──────────────────────
   US AQI bands are the EPA's published categories; the rest are
   product judgments about when outdoor plans stop being reliable. */
export const THRESHOLDS = {
  /** EPA "Unhealthy" — outdoor exertion is inadvisable for everyone. */
  aqiUnhealthy: 150,
  /** EPA "Unhealthy for Sensitive Groups" — mornings are worst. */
  aqiSensitive: 100,
  /** Rain on this many of the next 7 days makes outdoor plans a coin flip. */
  rainDays: 3,
  rainMm: 25,
  /** Daytime highs at which sustained outdoor effort is unsafe. */
  hotC: 38,
  coldC: 12,
} as const;

/* ════════════════════════════════════════════════════════════════
   WHY THERE IS NO timeOfWeek HERE ANY MORE

   There used to be one, derived from the generation date. It was read
   by nothing, and it could not have been read safely: the slate is
   seeded per ISO WEEK and must be identical whenever it is rendered.
   A weekday/weekend flag taken from `new Date()` would have changed
   the four challenges on offer depending on which day you opened the
   app, which is a worse bug than the gap it was there to fill.

   The brief's fourth starter seed — "Bengaluru · office crowd ·
   weekday · sedentary desk workers, 6pm energy" — is not really about
   the day of the week. It describes an audience whose only movable
   hour is the evening. That IS stable across a week, so it is what
   gets modelled, as `eveningWindow` below.
   ════════════════════════════════════════════════════════════════ */

export type ChallengeContext = {
  cityId: string;
  cityName: string;
  tier: CityTier;
  month: number;

  /* Derived constraint flags — what the mechanic filter reads. */
  outdoorViable: boolean;
  outdoorBlockedReason: string | null;
  morningsBlocked: boolean;
  /** The morning is closed by weather — heat or air quality — so what
   *  activity happens is going to happen after work. */
  eveningSkew: boolean;
  /** The audience's usable window is the evening, either because the
   *  weather closed the morning or because this is a metro where most
   *  of the audience is at a desk until six.
   *
   *  Metro tier is a PROXY for the office crowd, and a rough one — it
   *  is the only signal available under the no-user-data rule that
   *  correlates with desk work at all. It earns its place by changing
   *  what gets offered rather than by being precise: an evening
   *  audience can do twenty minutes of something, and cannot do a
   *  14,000-step day. */
  eveningWindow: boolean;
  calendarEvent: CalendarEvent;

  /** Where these flags came from, surfaced in the UI so an operator
   *  can tell a real forecast from a seasonal guess. */
  signalSource: "live" | "climatology";
  signalDetail: string[];

  contextKey: string;
  summary: string;
};

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  return Math.round(
    (new Date(b).getTime() - new Date(a).getTime()) / 86_400_000,
  );
}

/** Festival windows from REAL dates. The hardcoded fallback was
 *  measurably wrong: it fired post-Diwali only from 25 Oct, and
 *  Diwali 2025 fell on 20 Oct — missed entirely. It also treated
 *  Holi as "after 20 March", while Holi 2026 is 4 March. */
function calendarFromHolidays(
  today: Date,
  holidays: { date: string; name: string }[],
): CalendarEvent | null {
  const t = iso(today);
  const match = (needle: string) =>
    holidays.filter((h) => h.name.toLowerCase().includes(needle));

  for (const h of match("holi")) {
    // "Holika Dahana" is the eve; both count.
    const d = daysBetween(h.date, t);
    if (d >= -1 && d <= 2) return "holi";
  }
  for (const h of [...match("diwali"), ...match("deepavali")]) {
    const d = daysBetween(h.date, t);
    // The reset appetite follows the festival, it doesn't precede it.
    if (d >= 0 && d <= 14) return "post_diwali";
  }
  const m = today.getMonth() + 1;
  const day = today.getDate();
  if (m === 1 && day <= 21) return "new_year_reset";
  // No public API for board-exam season; still a heuristic.
  if (m === 2 || (m === 3 && day <= 20)) return "exam_season";
  return null;
}

function calendarFromMonth(month: number, day: number): CalendarEvent {
  if (month === 1 && day <= 21) return "new_year_reset";
  if ((month === 11 && day <= 20) || (month === 10 && day >= 25))
    return "post_diwali";
  if (month === 2 || (month === 3 && day <= 20)) return "exam_season";
  if (month === 3 && day > 20) return "holi";
  return "none";
}

/** Accepts a curated city id or a fully-resolved City, so a place
 *  discovered at runtime (IP, GPS, search) works identically to one
 *  from the curated list. */
export function resolveContext(
  cityOrId: string | City,
  date: Date,
  live?: LiveSignals | null,
): ChallengeContext {
  const city =
    typeof cityOrId === "string"
      ? CITIES.find((c) => c.id === cityOrId)
      : cityOrId;
  if (!city) throw new Error(`unknown city: ${String(cityOrId)}`);

  const month = date.getMonth() + 1;
  const day = date.getDate();

  const detail: string[] = [];
  let outdoorBlockedReason: string | null = null;
  let morningsBlocked = false;
  let eveningSkew = false;
  let calendarEvent: CalendarEvent | null = null;
  const hasLive = Boolean(live?.weather || live?.air || live?.holidays);

  if (live?.air) {
    const { usAqi, pm25 } = live.air;
    detail.push(`US AQI ${Math.round(usAqi)} (PM2.5 ${pm25.toFixed(0)}µg/m³)`);
    if (usAqi >= THRESHOLDS.aqiUnhealthy) {
      outdoorBlockedReason = `air quality is unhealthy — US AQI ${Math.round(usAqi)}`;
      morningsBlocked = true;
      eveningSkew = true;
    } else if (usAqi >= THRESHOLDS.aqiSensitive) {
      morningsBlocked = true;
      eveningSkew = true;
    }
  }

  if (live?.weather) {
    const w = live.weather;
    detail.push(
      `${w.rainDays}/7 rain days, ${w.rainMm.toFixed(0)}mm`,
      `${w.minTempC.toFixed(0)}–${w.maxTempC.toFixed(0)}°C`,
    );
    const wet = w.rainDays >= THRESHOLDS.rainDays || w.rainMm >= THRESHOLDS.rainMm;
    const hot = w.maxTempC >= THRESHOLDS.hotC;

    if (!outdoorBlockedReason && wet) {
      outdoorBlockedReason = `rain forecast on ${w.rainDays} of the next 7 days`;
    }
    if (!outdoorBlockedReason && hot) {
      outdoorBlockedReason = `daytime highs of ${w.maxTempC.toFixed(0)}°C — outdoor effort is unsafe`;
    }
    if (hot) eveningSkew = true;
    if (w.minTempC <= THRESHOLDS.coldC) morningsBlocked = true;
  }

  if (live?.holidays) {
    /* Authoritative when present. Falling through to the month-based
       guess here would let the old hardcoded windows re-assert a
       festival the real calendar says isn't happening — e.g. calling
       1 Nov 2026 "post_diwali" when Diwali is actually the 8th. */
    calendarEvent = calendarFromHolidays(date, live.holidays) ?? "none";
  }

  /* Fall back per-signal, not all-or-nothing: a live forecast with a
     failed AQI call should still use the live forecast. */
  if (!live?.weather && !live?.air) {
    const profile = ZONE_PROFILES[city.zone];
    const isMonsoon = profile.monsoonMonths.includes(month);
    const isHeat = profile.extremeHeatMonths.includes(month);
    const isAqi = profile.aqiRiskMonths.includes(month);
    const isCold = profile.coldMonths.includes(month);

    if (isMonsoon) outdoorBlockedReason = "monsoon — sustained heavy rain";
    else if (isAqi)
      outdoorBlockedReason = "poor air quality, worst in the mornings";
    else if (isHeat)
      outdoorBlockedReason = "extreme daytime heat — outdoor effort is unsafe";

    morningsBlocked = isAqi || isCold;
    eveningSkew = isHeat || isAqi;
    detail.push("seasonal norms (no live feed)");
  }

  if (calendarEvent === null) calendarEvent = calendarFromMonth(month, day);

  const summaryBits = [
    outdoorBlockedReason,
    calendarEvent !== "none" ? calendarEvent.replace(/_/g, " ") : null,
  ].filter(Boolean) as string[];

  return {
    cityId: city.id,
    cityName: city.name,
    tier: city.tier,
    month,
    outdoorViable: outdoorBlockedReason === null,
    outdoorBlockedReason,
    morningsBlocked,
    eveningSkew,
    eveningWindow: eveningSkew || city.tier === "metro",
    calendarEvent,
    signalSource: hasLive ? "live" : "climatology",
    signalDetail: detail,
    // Grouping key stays coarse on purpose: health metrics must
    // aggregate across days, not fragment on today's forecast.
    contextKey: `${city.id}:${month}:${calendarEvent}`,
    summary: summaryBits.length
      ? `${city.name}, month ${month} — ${summaryBits.join(", ")}`
      : `${city.name}, month ${month} — no seasonal constraints`,
  };
}

/** ISO week number — the seed source that makes "a different week
 *  gives a different slate" deterministic and reproducible. */
export function isoWeek(date: Date): number {
  const d = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}
