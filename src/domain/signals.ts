import { db } from "@/db";
import { CITIES, type City, type LiveSignals } from "./context";

/* ════════════════════════════════════════════════════════════════
   LIVE TOPICAL SIGNALS

   Three public feeds, none of which need an API key:

     Weather        api.open-meteo.com          (forecast, 7 days)
     Air quality    air-quality-api.open-meteo.com (PM2.5 + US AQI)
     Festivals      Google's public Indian holiday calendar (ICS)

   Every one of them can fail, and the app must not. Each fetch is
   cached in SQLite, wrapped in a timeout, and returns null on any
   error — the resolver then falls back to seasonal norms for that
   signal alone, not for all of them.

   No user data is involved. These are the "public, topical,
   localised inputs" the brief asks the generator to run on.
   ════════════════════════════════════════════════════════════════ */

const TIMEOUT_MS = 6_000;

const TTL = {
  weather: 1000 * 60 * 60 * 3, // forecasts update a few times a day
  air: 1000 * 60 * 60, // AQI moves hour to hour
  holidays: 1000 * 60 * 60 * 24 * 30, // a yearly calendar
} as const;

/** Live weather is only meaningful near today. For a date outside
 *  the forecast horizon we return nothing and let the climatological
 *  fallback handle it, rather than quietly presenting stale numbers
 *  as a forecast. */
const FORECAST_HORIZON_DAYS = 14;

function cacheGet(key: string, ttl: number): unknown | null {
  try {
    const row = db()
      .prepare("SELECT response, created_at FROM http_cache WHERE cache_key = ?")
      .get(key) as { response: string; created_at: number } | undefined;
    if (!row || Date.now() - row.created_at > ttl) return null;
    return JSON.parse(row.response);
  } catch {
    return null;
  }
}

function cacheSet(key: string, value: unknown) {
  try {
    db()
      .prepare(
        "INSERT OR REPLACE INTO http_cache (cache_key, response, created_at) VALUES (?,?,?)",
      )
      .run(key, JSON.stringify(value), Date.now());
  } catch {
    /* non-fatal */
  }
}

async function getJson(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      console.warn(`[signals] ${res.status} from ${new URL(url).host}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn(`[signals] ${(err as Error).message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ── Weather ─────────────────────────────────────────────────── */

async function fetchWeather(lat: number, lon: number) {
  const key = `wx:${lat},${lon}`;
  const cached = cacheGet(key, TTL.weather) as LiveSignals["weather"] | null;
  if (cached) return cached;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&daily=precipitation_sum,temperature_2m_max,temperature_2m_min` +
    `&forecast_days=7&timezone=Asia%2FKolkata`;

  const data = (await getJson(url)) as
    | {
        daily?: {
          precipitation_sum: number[];
          temperature_2m_max: number[];
          temperature_2m_min: number[];
        };
      }
    | null;
  const d = data?.daily;
  if (!d?.precipitation_sum) return null;

  const value = {
    // 2.5mm is the conventional threshold for a "rain day" — enough
    // to make an outdoor plan unreliable, not a passing drizzle.
    rainDays: d.precipitation_sum.filter((mm) => mm >= 2.5).length,
    rainMm: d.precipitation_sum.reduce((a, b) => a + b, 0),
    maxTempC: Math.max(...d.temperature_2m_max),
    minTempC: Math.min(...d.temperature_2m_min),
  };
  cacheSet(key, value);
  return value;
}

/* ── Air quality ─────────────────────────────────────────────── */

async function fetchAir(lat: number, lon: number) {
  const key = `aq:${lat},${lon}`;
  const cached = cacheGet(key, TTL.air) as LiveSignals["air"] | null;
  if (cached) return cached;

  const url =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}` +
    `&current=pm2_5,us_aqi&timezone=Asia%2FKolkata&forecast_days=1`;

  const data = (await getJson(url)) as
    | { current?: { pm2_5: number; us_aqi: number } }
    | null;
  const c = data?.current;
  if (!c || typeof c.us_aqi !== "number") return null;

  const value = { pm25: c.pm2_5, usAqi: c.us_aqi };
  cacheSet(key, value);
  return value;
}

/* ── Festivals ───────────────────────────────────────────────── */

/** Minimal ICS parse: we need DTSTART dates and SUMMARY names, not a
 *  general-purpose calendar library. Nager.Date was the obvious
 *  choice but returns 204 for India — it has no Indian data at all. */
function parseIcs(text: string): { date: string; name: string }[] {
  const out: { date: string; name: string }[] = [];
  for (const block of text.split("BEGIN:VEVENT").slice(1)) {
    const d = block.match(/DTSTART;VALUE=DATE:(\d{4})(\d{2})(\d{2})/);
    const n = block.match(/SUMMARY:(.*)/);
    if (d && n) {
      out.push({
        date: `${d[1]}-${d[2]}-${d[3]}`,
        name: n[1].trim().replace(/\\,/g, ","),
      });
    }
  }
  return out;
}

async function fetchHolidays(year: number) {
  const key = `holidays:IN:${year}`;
  const cached = cacheGet(key, TTL.holidays) as
    | { date: string; name: string }[]
    | null;
  if (cached) return cached;

  const url =
    "https://calendar.google.com/calendar/ical/" +
    "en.indian%23holiday%40group.v.calendar.google.com/public/basic.ics";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) return null;
    const all = parseIcs(await res.text());
    // Keep a window around the year of interest so a December fetch
    // still sees January's events.
    const value = all.filter(
      (h) =>
        h.date.startsWith(String(year)) ||
        h.date.startsWith(String(year - 1)) ||
        h.date.startsWith(String(year + 1)),
    );
    if (value.length === 0) return null;
    cacheSet(key, value);
    return value;
  } catch (err) {
    console.warn(`[signals] holidays: ${(err as Error).message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ── Public entry point ──────────────────────────────────────── */

export async function fetchLiveSignals(
  cityOrId: string | City,
  date: Date = new Date(),
): Promise<LiveSignals | null> {
  if (process.env.LIVE_SIGNALS === "off") return null;

  const city =
    typeof cityOrId === "string"
      ? CITIES.find((c) => c.id === cityOrId)
      : cityOrId;
  if (!city) return null;

  const daysOut = Math.abs(
    (date.getTime() - Date.now()) / 86_400_000,
  );
  const withinForecast = daysOut <= FORECAST_HORIZON_DAYS;

  /* Fetched together, degraded independently — a failed AQI call
     must not cost us the forecast. */
  const [weather, air, holidays] = await Promise.all([
    withinForecast ? fetchWeather(city.lat, city.lon) : Promise.resolve(null),
    withinForecast ? fetchAir(city.lat, city.lon) : Promise.resolve(null),
    fetchHolidays(date.getFullYear()),
  ]);

  if (!weather && !air && !holidays) return null;
  return { fetchedAt: new Date().toISOString(), weather, air, holidays };
}

/** Convenience wrapper for callers that just want a live context. */
export async function resolveContextLive(
  cityOrId: string | City,
  date: Date,
) {
  const { resolveContext } = await import("./context");
  return resolveContext(
    cityOrId,
    date,
    await fetchLiveSignals(cityOrId, date),
  );
}
