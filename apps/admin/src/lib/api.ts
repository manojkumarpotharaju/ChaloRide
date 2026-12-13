'use client';
import { createApi } from '@chaloride/shared';

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '') + '/v1';
const KEY = 'cr_admin_token';

export const tokenStore = {
  get: () => (typeof window === 'undefined' ? null : window.sessionStorage.getItem(KEY)),
  set: (t: string | null) => { if (t) window.sessionStorage.setItem(KEY, t); else window.sessionStorage.removeItem(KEY); },
};

let onLogout: () => void = () => {};
export const setOnLogout = (f: () => void) => { onLogout = f; };

export const api = createApi({ baseUrl: API_URL, getToken: tokenStore.get, onUnauthorized: () => { tokenStore.set(null); onLogout(); } });

export const inr = (p: number | string | null | undefined) => `₹${(Number(p ?? 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const dt = (s: string | null | undefined) => (s ? new Date(s).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
