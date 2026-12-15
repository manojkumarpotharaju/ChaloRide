import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono, type Context, type Next } from 'hono';
import { env, setEnvForTests } from '../src/env';
import { AppError } from '../src/lib/errors';
import { requireFixtureLocations } from '../src/lib/synthetic-location';
import type { AppVars } from '../src/services/auth';

vi.mock('../src/services/auth', () => ({
  requireUser: async (c: Context<{ Variables: AppVars }>, next: Next) => { c.set('user', { id: 'test', sid: 'test', app: 'partner', roles: ['partner'] }); await next(); },
  requirePartner: async (_c: Context, next: Next) => next(),
  requireAdmin: async (c: Context<{ Variables: AppVars }>, next: Next) => { c.set('admin', { id: 'test', sid: 'test', role: 'super_admin', email: 'test@example.invalid', name: 'Test' }); await next(); },
  perm: () => async (_c: Context, next: Next) => next(),
}));
vi.mock('../src/services/config', () => ({ flag: async () => true }));

import { adminRoutes } from '../src/routes/admin';
import { driverRoutes } from '../src/routes/driver';
import { meRoutes } from '../src/routes/me';
import { outstationRoutes } from '../src/routes/outstation';
import { rideRoutes } from '../src/routes/rides';
import { safetyRoutes } from '../src/routes/safety';

const app = new Hono();
app.route('/admin', adminRoutes);
app.route('/driver', driverRoutes);
app.route('/me', meRoutes);
app.route('/outstation', outstationRoutes);
app.route('/rides', rideRoutes);
app.route('/safety', safetyRoutes);
app.onError((error, c) => error instanceof AppError
  ? c.json({ code: error.code }, error.status as 400)
  : c.json({ code: 'UNEXPECTED' }, 500));

const fixture = { lat: 17.4375, lng: 78.4482 };
const invalid = { lat: 17.43751, lng: 78.4482 };
const place = { ...invalid, address: 'Test' };
const id = '00000000-0000-4000-8000-000000000001';

describe('synthetic location boundaries', () => {
  afterAll(() => setEnvForTests({ SYNTHETIC_DATA_ONLY: false }));
  beforeEach(() => {
    env();
    setEnvForTests({ SYNTHETIC_DATA_ONLY: true });
  });

  it('accepts only exact fixtures in synthetic mode and preserves normal mode', () => {
    expect(() => requireFixtureLocations(fixture)).not.toThrow();
    expect(() => requireFixtureLocations(invalid)).toThrow('Select a fixture location');
    expect(() => requireFixtureLocations(fixture, invalid)).toThrow('Select a fixture location');
    setEnvForTests({ SYNTHETIC_DATA_ONLY: false });
    expect(() => requireFixtureLocations(invalid)).not.toThrow();
  });

  it('rejects non-fixture coordinates at every coordinate input', async () => {
    const requests: Array<[string, string, unknown?]> = [
      ['POST', '/rides/quote', { pickup: place, drop: { ...fixture, address: 'Test' } }],
      ['POST', '/driver/online', invalid],
      ['POST', '/driver/location', invalid],
      ['POST', '/outstation/trips', { stops: [{ ...place, name: 'Test' }, { ...fixture, address: 'Test', name: 'Test' }], departureAt: '2030-01-01T00:00:00.000Z', seats: 1, pricePerSeatPaise: 100 }],
      ['POST', '/outstation/trips/price-preview', { stops: [{ ...place, name: 'Test' }, { ...fixture, address: 'Test', name: 'Test' }], seats: 1 }],
      ['GET', '/outstation/search?fromLat=17.43751&fromLng=78.4482&toLat=17.4375&toLng=78.4482&date=2030-01-01'],
      ['GET', '/me/places/search?q=Test&lat=17.43751&lng=78.4482'],
      ['GET', '/me/places/reverse?lat=17.43751&lng=78.4482'],
      ['POST', '/safety/sos', { ...invalid, rideId: id }],
      ['POST', `/safety/sos/${id}/location`, invalid],
      ['POST', '/admin/surge-zones', { ...invalid, cityId: id, name: 'Test', radiusM: 500, multiplierX100: 100, hours: 1 }],
    ];
    for (const [method, path, body] of requests) {
      const response = await app.request(path, {
        method, headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      expect([path, response.status, await response.json()]).toEqual([path, 400, { code: 'SYNTHETIC_LOCATION_ONLY' }]);
    }
  });

  it('allows fixture reverse lookup', async () => {
    const response = await app.request('/me/places/reverse?lat=17.4375&lng=78.4482');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ place: fixture });
  });
});
