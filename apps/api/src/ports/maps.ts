import { decodePolyline, encodePolyline, haversineM, type LatLng } from '@chaloride/core';
import { env } from '../env';
import { AppError } from '../lib/errors';

export interface PlaceResult { name: string; address: string; lat: number; lng: number }
export interface RouteResult { distanceM: number; durationS: number; polyline: string; legs: Array<{ distanceM: number; durationS: number }> }

/** Port: every map/geo call goes through here so Google Maps can replace OSM later without touching callers. */
export interface MapsProvider {
  search(query: string, near?: LatLng): Promise<PlaceResult[]>;
  reverse(p: LatLng): Promise<PlaceResult | null>;
  route(points: LatLng[]): Promise<RouteResult>;
}

/* ---------------- OpenStreetMap: Photon (search) + OSRM (routing). Free, no key, fair-use limits. ---------------- */
const PHOTON = 'https://photon.komoot.io';
const OSRM = 'https://router.project-osrm.org';
// Rough bounding box of Telangana + Andhra Pradesh to keep search results local.
const BBOX = '76.7,12.6,84.8,19.95';

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { 'User-Agent': env().MAPS_USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new AppError(502, 'MAPS_UNAVAILABLE', 'Maps service is not responding. Please try again.');
  return res.json();
}

function photonToPlace(f: any): PlaceResult | null {
  const p = f?.properties ?? {};
  const [lng, lat] = f?.geometry?.coordinates ?? [];
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  const name = p.name ?? [p.housenumber, p.street].filter(Boolean).join(' ') ?? 'Pinned location';
  const parts = [p.street && p.name !== p.street ? p.street : null, p.district ?? p.locality, p.city ?? p.county, p.state].filter(Boolean);
  return { name: name || 'Pinned location', address: [...new Set(parts)].join(', ') || name, lat, lng };
}

export const osmMaps: MapsProvider = {
  async search(q, near) {
    const params = new URLSearchParams({ q, limit: '8', lang: 'en', bbox: BBOX });
    if (near) { params.set('lat', String(near.lat)); params.set('lon', String(near.lng)); }
    const data = await getJson(`${PHOTON}/api/?${params}`);
    return (data.features ?? []).map(photonToPlace).filter(Boolean) as PlaceResult[];
  },
  async reverse(p) {
    const data = await getJson(`${PHOTON}/reverse?lat=${p.lat}&lon=${p.lng}&lang=en`);
    return photonToPlace(data.features?.[0]);
  },
  async route(points) {
    if (points.length < 2) throw new AppError(400, 'ROUTE_POINTS', 'Need at least two points');
    const coords = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const data = await getJson(`${OSRM}/route/v1/driving/${coords}?overview=full&geometries=polyline&steps=false`);
    const r = data.routes?.[0];
    if (data.code !== 'Ok' || !r) throw new AppError(422, 'NO_ROUTE', 'No road route found between these places');
    return {
      distanceM: Math.round(r.distance),
      durationS: Math.round(r.duration),
      polyline: r.geometry,
      legs: (r.legs ?? []).map((l: any) => ({ distanceM: Math.round(l.distance), durationS: Math.round(l.duration) })),
    };
  },
};

/* ---------------- Fixture: deterministic, offline. Used by tests and `MAPS_PROVIDER=fixture`. ---------------- */
/** Real public Hyderabad / Telangana / AP landmarks for offline development. */
export const FIXTURE_PLACES: PlaceResult[] = [
  { name: 'Charminar', address: 'Old City, Hyderabad, Telangana', lat: 17.3616, lng: 78.4747 },
  { name: 'Secunderabad Railway Station', address: 'Secunderabad, Hyderabad, Telangana', lat: 17.4337, lng: 78.5016 },
  { name: 'Rajiv Gandhi International Airport', address: 'Shamshabad, Hyderabad, Telangana', lat: 17.2403, lng: 78.4294 },
  { name: 'HITEC City', address: 'Madhapur, Hyderabad, Telangana', lat: 17.4474, lng: 78.3762 },
  { name: 'Gachibowli Stadium', address: 'Gachibowli, Hyderabad, Telangana', lat: 17.4440, lng: 78.3489 },
  { name: 'Ameerpet Metro Station', address: 'Ameerpet, Hyderabad, Telangana', lat: 17.4375, lng: 78.4482 },
  { name: 'LB Nagar Metro Station', address: 'LB Nagar, Hyderabad, Telangana', lat: 17.3486, lng: 78.5476 },
  { name: 'Kukatpally Housing Board', address: 'Kukatpally, Hyderabad, Telangana', lat: 17.4849, lng: 78.4138 },
  { name: 'Suryapet', address: 'Suryapet, Telangana', lat: 17.1400, lng: 79.6200 },
  { name: 'Vijayawada Bus Station', address: 'Vijayawada, Andhra Pradesh', lat: 16.5097, lng: 80.6185 },
  { name: 'Warangal Railway Station', address: 'Warangal, Telangana', lat: 17.9689, lng: 79.5941 },
];

export const fixtureMaps: MapsProvider = {
  async search(q) {
    const s = q.trim().toLowerCase();
    return FIXTURE_PLACES.filter((p) => (p.name + ' ' + p.address).toLowerCase().includes(s)).slice(0, 8);
  },
  async reverse(p) {
    let best: PlaceResult | null = null, bestD = Infinity;
    for (const f of FIXTURE_PLACES) { const d = haversineM(p, f); if (d < bestD) { bestD = d; best = f; } }
    return bestD < 3000 && best ? best : { name: 'Pinned location', address: `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`, lat: p.lat, lng: p.lng };
  },
  async route(points) {
    const legs = points.slice(1).map((p, i) => {
      const d = Math.round(haversineM(points[i]!, p) * 1.3);
      return { distanceM: d, durationS: Math.round(d / (25_000 / 3600)) };
    });
    return {
      distanceM: legs.reduce((a, l) => a + l.distanceM, 0),
      durationS: legs.reduce((a, l) => a + l.durationS, 0),
      polyline: encodePolyline(points),
      legs,
    };
  },
};

export function maps(): MapsProvider {
  return env().MAPS_PROVIDER === 'fixture' ? fixtureMaps : osmMaps;
}

export const routePoints = (polyline: string) => decodePolyline(polyline);
