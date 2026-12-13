import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { createApi, translate, type Api, type Lang, type Me, type PublicConfig, type TKey } from '@chaloride/shared';

const TOKEN_KEY = 'cr_token';
const LANG_KEY = 'cr_lang';

const webStore = () => (globalThis as unknown as { localStorage?: Storage }).localStorage;
async function getItem(k: string) { return Platform.OS === 'web' ? webStore()?.getItem(k) ?? null : SecureStore.getItemAsync(k); }
async function setItem(k: string, v: string | null) {
  if (Platform.OS === 'web') { if (v === null) webStore()?.removeItem(k); else webStore()?.setItem(k, v); return; }
  if (v === null) await SecureStore.deleteItemAsync(k); else await SecureStore.setItemAsync(k, v);
}

export async function getStoredAuthToken(): Promise<string | null> {
  return getItem(TOKEN_KEY);
}

export async function getStoredLanguage(): Promise<Lang> {
  const lang = await getItem(LANG_KEY);
  return lang === 'te' || lang === 'hi' ? lang : 'en';
}

/** API base URL: EXPO_PUBLIC_API_URL in .env (e.g. http://192.168.1.10:8787 on your Wi-Fi, or your Vercel URL). */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '') + '/v1';

export interface AppCtx {
  ready: boolean;
  api: Api;
  token: string | null;
  lang: Lang | null;
  me: Me | null;
  config: PublicConfig | null;
  app: 'user' | 'partner';
  t: (k: TKey | string, vars?: Record<string, string | number>) => string;
  setLang: (l: Lang) => Promise<void>;
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<Me | null>;
}

const Ctx = createContext<AppCtx | null>(null);

export function AppProvider({ app, children }: { app: 'user' | 'partner'; children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [lang, setLangState] = useState<Lang | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const tokenRef = useRef<string | null>(null);

  const api = useMemo(() => createApi({
    baseUrl: API_URL,
    getToken: () => tokenRef.current,
    onUnauthorized: () => { tokenRef.current = null; setToken(null); setMe(null); void setItem(TOKEN_KEY, null); },
  }), []);

  const refreshMe = useCallback(async () => {
    if (!tokenRef.current) return null;
    try { const m = await api.get<Me>('/me'); setMe(m); return m; } catch { return null; }
  }, [api]);

  useEffect(() => {
    (async () => {
      const [tk, lg] = await Promise.all([getItem(TOKEN_KEY), getItem(LANG_KEY)]);
      tokenRef.current = tk; setToken(tk);
      if (lg === 'en' || lg === 'te' || lg === 'hi') setLangState(lg);
      api.get<PublicConfig>('/public/config').then(setConfig).catch(() => {});
      if (tk) await refreshMe();
      setReady(true);
    })();
  }, [api, refreshMe]);

  const value: AppCtx = {
    ready, api, token, lang, me, config, app,
    t: (k, vars) => translate(lang ?? 'en', k, vars),
    setLang: async (l) => {
      setLangState(l); await setItem(LANG_KEY, l);
      if (tokenRef.current) api.patch('/me', { language: l }).catch(() => {});
    },
    signIn: async (tk) => { tokenRef.current = tk; setToken(tk); await setItem(TOKEN_KEY, tk); await refreshMe(); },
    signOut: async () => {
      try { await api.post('/auth/logout'); } catch { /* offline is fine */ }
      tokenRef.current = null; setToken(null); setMe(null); await setItem(TOKEN_KEY, null);
    },
    refreshMe,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp outside AppProvider');
  return c;
}

/** Polls `fn` every `ms` while mounted (the beta's stand-in for realtime). Returns latest data, error and a manual refresh. */
export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const run = useCallback(async () => {
    try { const d = await fnRef.current(); setData(d); setError(null); } catch (e) { setError(e as Error); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void run();
    const id = ms > 0 ? setInterval(() => { if (alive) void run(); }, ms) : undefined;
    return () => { alive = false; if (id) clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, run, ...deps]);
  return { data, error, loading, refresh: run, setData };
}
