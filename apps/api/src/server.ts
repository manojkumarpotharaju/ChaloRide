import { serve } from '@hono/node-server';
import { createApp } from './app';
import { env } from './env';

const port = env().PORT;
serve({ fetch: createApp().fetch, port, hostname: '0.0.0.0' }, () => {
  console.info(`ChaloRide API on http://localhost:${port}  (maps: ${env().MAPS_PROVIDER}, otp: ${env().OTP_PROVIDER}, storage: ${env().STORAGE_PROVIDER})`);
});
