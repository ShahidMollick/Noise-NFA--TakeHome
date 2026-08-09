import { db } from "@/db";
import { CITIES, type City, type CityTier, type ClimateZone } from "./context";

/* ════════════════════════════════════════════════════════════════
   LOCATION

   The curated CITIES list was a demo convenience. A real app has to
   work wherever the person actually is, so this resolves ANY place
   into the same City shape the generator already consumes.

   Three keyless sources:
     IP lookup        ipwho.is                    (zero-friction default)
     City search      geocoding-api.open-meteo.com (any place, + population)
     Reverse geocode  nominatim.openstreetmap.org  (browser GPS → a name)

   Privacy: the IP default is coarse (city-level) and needs no
   permission. Precise GPS is opt-in, browser-prompted, and never
   stored — it round-trips to a city name and is dropped.
   ════════════════════════════════════════════════════════════════ */

const TIMEOUT_MS = 6_000;
const TTL = {
  search: 1000 * 60 * 60 * 24 * 30,
  reverse: 1000 * 60 * 60 * 24 * 30,
  ip: 1000 * 60 * 60,
} as const;

/** Population above which a city behaves like a metro. Chosen because
 *  it exactly reproduces the hand-classification of the ten curated
 *  cities (Kolkata 4.6M metro, Pune 3.1M tier-2) — and city tier is
 *  load-bearing: the kill rule refuses to retire an archetype unless
 *  it fails across two tiers. */
const METRO_POPULATION = 4_000_000;

export type Place = {
  name: string;
  region: string | null;
  country: string | null;
  lat: number;
  lon: number;
  population: number | null;
};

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

async function getJson(
  url: string,
  headers: Record<string, string> = {},
): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers,
    });
    if (!res.ok) {
      console.warn(`[geo] ${res.status} from ${new URL(url).host}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn(`[geo] ${new URL(url).host}: ${(err as Error).message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ── Slug + geometry helpers ─────────────────────────────────── */

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function haversineKm(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** An arbitrary place has no hand-authored climate zone. Borrow the
 *  nearest curated city's, which is only ever used as the offline
 *  fallback — the live forecast supersedes it whenever it's up. */
function nearestZone(lat: number, lon: number): ClimateZone {
  let best = CITIES[0];
  let bestKm = Infinity;
  for (const c of CITIES) {
    const km = haversineKm({ lat, lon }, { lat: c.lat, lon: c.lon });
    if (km < bestKm) {
      bestKm = km;
      best = c;
    }
  }
  return best.zone;
}

export function tierFor(population: number | null): CityTier {
  return population !== null && population >= METRO_POPULATION
    ? "metro"
    : "tier2";
}

export function placeToCity(place: Place): City {
  const curated = CITIES.find(
    (c) => c.id === slugify(place.name) || c.name === place.name,
  );
  if (curated) return curated;

  return {
    id: slugify(place.name),
    name: place.name,
    tier: tierFor(place.population),
    zone: nearestZone(place.lat, place.lon),
    lat: place.lat,
    lon: place.lon,
  };
}

/* ── City search (any place on earth) ────────────────────────── */

export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const key = `geo:search:${q.toLowerCase()}`;
  const cached = cacheGet(key, TTL.search) as Place[] | null;
  if (cached) return cached;

  const url =
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}` +
    `&count=6&language=en&format=json`;
  const data = (await getJson(url)) as
    | {
        results?: {
          name: string;
          admin1?: string;
          country?: string;
          country_code?: string;
          latitude: number;
          longitude: number;
          population?: number;
        }[];
      }
    | null;

  const results: Place[] = (data?.results ?? []).map((r) => ({
    name: r.name,
    region: r.admin1 ?? null,
    country: r.country ?? r.country_code ?? null,
    lat: r.latitude,
    lon: r.longitude,
    population: r.population ?? null,
  }));

  if (results.length) cacheSet(key, results);
  return results;
}

/* ── Reverse geocode (browser GPS → a place name) ────────────── */

export async function reverseGeocode(
  lat: number,
  lon: number,
): Promise<Place | null> {
  // Round to ~1km so nearby coordinates share a cache entry, and so
  // we never persist a precise location.
  const rLat = Math.round(lat * 100) / 100;
  const rLon = Math.round(lon * 100) / 100;
  const key = `geo:rev:${rLat},${rLon}`;
  const cached = cacheGet(key, TTL.reverse) as Place | null;
  if (cached) return cached;

  const url =
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2` +
    `&lat=${rLat}&lon=${rLon}&zoom=10`;
  const data = (await getJson(url, {
    // Nominatim's usage policy requires an identifying User-Agent.
    "User-Agent": "nfa-challenge-builder/0.1 (take-home prototype)",
  })) as
    | {
        name?: string;
        address?: Record<string, string>;
      }
    | null;

  const a = data?.address ?? {};
  const name =
    data?.name || a.city || a.town || a.village || a.state_district || a.state;
  if (!name) return null;

  /* Nominatim has no population figure, so tier would default to
     tier2. Look the name back up in the geocoder, which does. */
  const enriched = (await searchPlaces(name))[0];

  const place: Place = {
    name,
    region: a.state ?? null,
    country: a.country_code?.toUpperCase() ?? null,
    lat: rLat,
    lon: rLon,
    population: enriched?.population ?? null,
  };
  cacheSet(key, place);
  return place;
}

/* ── IP lookup (the zero-friction default) ───────────────────── */

/** Loopback and private-range addresses can't be geolocated. In local
 *  development `x-forwarded-for` is `::1`, and asking the API about it
 *  just returns success:false — so treat those as "no client IP" and
 *  let the lookup resolve the server's own address instead. */
function isPublicIp(raw: string): boolean {
  // Node reports loopback as the IPv4-mapped form `::ffff:127.0.0.1`,
  // so unwrap that before applying the IPv4 rules.
  const ip = raw.replace(/^::ffff:/i, "").trim();
  if (ip === "::1" || ip === "localhost") return false;
  if (/^127\./.test(ip)) return false;
  if (/^10\./.test(ip) || /^192\.168\./.test(ip)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return false;
  if (/^169\.254\./.test(ip)) return false; // link-local
  if (/^f[cd]/i.test(ip)) return false; // fc00::/7 unique-local
  return true;
}

export async function detectByIp(ip?: string | null): Promise<Place | null> {
  if (ip && !isPublicIp(ip)) ip = null;
  const key = `geo:ip:${ip ?? "self"}`;
  const cached = cacheGet(key, TTL.ip) as Place | null;
  if (cached) return cached;

  const url = ip ? `https://ipwho.is/${ip}` : "https://ipwho.is/";
  const data = (await getJson(url)) as
    | {
        success?: boolean;
        city?: string;
        region?: string;
        country_code?: string;
        latitude?: number;
        longitude?: number;
      }
    | null;

  if (!data?.success || !data.city || data.latitude === undefined) {
    console.warn(`[geo] IP lookup declined for ${ip ?? "self"}`);
    return null;
  }

  const enriched = (await searchPlaces(data.city))[0];
  const place: Place = {
    name: data.city,
    region: data.region ?? null,
    country: data.country_code ?? null,
    lat: data.latitude,
    lon: data.longitude!,
    population: enriched?.population ?? null,
  };
  cacheSet(key, place);
  return place;
}

/** Resolve whatever the request gives us into a City, in order of
 *  precision: explicit coords → named city → IP → curated default. */
export async function resolveCity(params: {
  cityId?: string;
  lat?: number;
  lon?: number;
  name?: string;
  ip?: string | null;
}): Promise<{ city: City; source: "coords" | "named" | "ip" | "default" }> {
  const { cityId, lat, lon, name, ip } = params;

  if (lat !== undefined && lon !== undefined && !Number.isNaN(lat)) {
    const place =
      (await reverseGeocode(lat, lon)) ??
      ({ name: name ?? "Your area", region: null, country: null, lat, lon, population: null } as Place);
    return { city: placeToCity(place), source: "coords" };
  }

  if (cityId) {
    const curated = CITIES.find((c) => c.id === cityId);
    if (curated) return { city: curated, source: "named" };
    const found = (await searchPlaces(cityId.replace(/-/g, " ")))[0];
    if (found) return { city: placeToCity(found), source: "named" };
  }

  const detected = await detectByIp(ip);
  if (detected) return { city: placeToCity(detected), source: "ip" };

  return { city: CITIES[0], source: "default" };
}
