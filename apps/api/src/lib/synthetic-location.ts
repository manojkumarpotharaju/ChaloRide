import { env } from '../env';
import { FIXTURE_PLACES } from '../ports/maps';
import { bad } from './errors';

export function requireFixtureLocations(...points: Array<{ lat: number; lng: number }>): void {
  if (!env().SYNTHETIC_DATA_ONLY) return;
  for (const point of points) {
    if (!FIXTURE_PLACES.some((place) => place.lat === point.lat && place.lng === point.lng)) {
      throw bad('SYNTHETIC_LOCATION_ONLY', 'Select a fixture location in synthetic-only testing.');
    }
  }
}
