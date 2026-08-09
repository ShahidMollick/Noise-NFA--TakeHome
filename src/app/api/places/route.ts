import { NextResponse } from "next/server";
import { placeToCity, reverseGeocode, searchPlaces, tierFor } from "@/domain/geo";

/** City search and GPS→city resolution for the location picker.
 *
 *  GET /api/places?q=nashik           → search any place on earth
 *  GET /api/places?lat=..&lon=..      → resolve browser GPS to a city
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q");
  const lat = url.searchParams.get("lat");
  const lon = url.searchParams.get("lon");

  if (lat && lon) {
    const place = await reverseGeocode(Number(lat), Number(lon));
    if (!place) {
      return NextResponse.json(
        { error: "Couldn't work out which city that is." },
        { status: 404 },
      );
    }
    const city = placeToCity(place);
    return NextResponse.json({
      city: { id: city.id, name: city.name, tier: city.tier, lat: city.lat, lon: city.lon },
      region: place.region,
    });
  }

  if (!q) return NextResponse.json({ results: [] });

  const places = await searchPlaces(q);
  return NextResponse.json({
    results: places.map((p) => ({
      name: p.name,
      region: p.region,
      country: p.country,
      lat: p.lat,
      lon: p.lon,
      tier: tierFor(p.population),
      population: p.population,
    })),
  });
}
