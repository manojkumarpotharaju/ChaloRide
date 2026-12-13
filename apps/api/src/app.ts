import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { env } from './env';
import { AppError } from './lib/errors';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { driverRoutes } from './routes/driver';
import { meRoutes } from './routes/me';
import { outstationRoutes } from './routes/outstation';
import { partnerRoutes } from './routes/partner';
import { publicRoutes } from './routes/public';
import { rideRoutes } from './routes/rides';
import { safetyRoutes } from './routes/safety';

export function createApp() {
  const app = new Hono();
  app.use('*', secureHeaders());
  app.use('*', cors({
    origin: (origin) => {
      const allowed = env().CORS_ORIGINS.split(',').map((s) => s.trim());
      return !origin || allowed.includes(origin) || allowed.includes('*') ? origin ?? '*' : null;
    },
    allowHeaders: ['Authorization', 'Content-Type'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  }));

  app.get('/health', (c) => c.json({ ok: true, service: 'chaloride-api', time: new Date().toISOString() }));
  app.route('/v1/auth', authRoutes);
  app.route('/v1/me', meRoutes);
  app.route('/v1/rides', rideRoutes);
  app.route('/v1/driver', driverRoutes);
  app.route('/v1/partner', partnerRoutes);
  app.route('/v1/outstation', outstationRoutes);
  app.route('/v1/safety', safetyRoutes);
  app.route('/v1/public', publicRoutes);
  app.route('/v1/admin', adminRoutes);

  app.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'No such endpoint' } }, 404));
  app.onError((err, c) => {
    if (err instanceof AppError) return c.json({ error: { code: err.code, message: err.message, details: err.details } }, err.status as 400);
    const pgCode = (err as { code?: string }).code;
    if (pgCode === 'P0001') return c.json({ error: { code: 'ILLEGAL_TRANSITION', message: 'That action is not allowed right now' } }, 409);
    if (pgCode === '23505') return c.json({ error: { code: 'DUPLICATE', message: 'That already exists' } }, 409);
    // Never log request bodies or personal data.
    console.error('[api] unhandled', err.name, err.message.slice(0, 300));
    return c.json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } }, 500);
  });
  return app;
}
