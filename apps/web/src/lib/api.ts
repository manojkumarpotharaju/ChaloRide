import { createApi } from '@chaloride/shared';
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '') + '/v1';
export const api = createApi({ baseUrl: API_URL });
