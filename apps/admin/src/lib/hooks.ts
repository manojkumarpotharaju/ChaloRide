'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@chaloride/shared';
import { api } from './api';

export function useGet<T>(path: string | null, pollMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const p = useRef(path);
  p.current = path;
  const load = useCallback(async () => {
    if (!p.current) return;
    setLoading(true);
    try { setData(await api.get<T>(p.current)); setError(null); } catch (e) { setError(e instanceof ApiError ? e.message : 'Failed to load'); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    setData(null);
    void load();
    if (!pollMs) return;
    const id = setInterval(load, pollMs);
    return () => clearInterval(id);
  }, [path, pollMs, load]);
  return { data, error, loading, reload: load };
}

/** Runs an action, shows errors in an alert, then calls `after`. */
export async function run(fn: () => Promise<unknown>, after?: () => void) {
  try { await fn(); after?.(); } catch (e) { alert(e instanceof ApiError ? e.message : 'Action failed'); }
}
