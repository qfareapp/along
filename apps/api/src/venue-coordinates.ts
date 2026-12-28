import { config } from "./config.js";

type Point = { latitude: number; longitude: number };
const cache = new Map<string, { point: Point; expires: number }>();
const pending = new Map<string, Promise<Point | null>>();
const lifetime = 6 * 60 * 60 * 1000;

/** Short-lived, memory-only Places coordinates. No Google coordinates are written to MongoDB. */
export async function venueCoordinates(placeId: string): Promise<Point | null> {
  const cached = cache.get(placeId);
  if (cached && cached.expires > Date.now()) return cached.point;
  cache.delete(placeId);
  const inflight = pending.get(placeId);
  if (inflight) return inflight;
  const work = (async () => {
    if (!config.GOOGLE_PLACES_API_KEY) return null;
    try {
      const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
        headers: { "X-Goog-Api-Key": config.GOOGLE_PLACES_API_KEY, "X-Goog-FieldMask": "location" },
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return null;
      const data = await response.json() as { location?: Point };
      const point = data.location;
      if (!point || !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) return null;
      if (cache.size >= 2000) cache.delete(cache.keys().next().value!);
      const expires = Date.now() + lifetime;
      cache.set(placeId, { point, expires });
      const timer = setTimeout(() => { if (cache.get(placeId)?.expires === expires) cache.delete(placeId); }, lifetime);
      timer.unref?.();
      return point;
    } catch { return null; }
  })();
  pending.set(placeId, work);
  try { return await work; } finally { pending.delete(placeId); }
}

export function distanceBetween(a: Point, b: Point) {
  const r = Math.PI / 180;
  const dLat = (a.latitude - b.latitude) * r, dLon = (a.longitude - b.longitude) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
