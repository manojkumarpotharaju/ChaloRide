import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@chaloride/app-kit';
import type { PartnerMe } from '@chaloride/shared';

export function usePartner() {
  const { api, token } = useApp();
  const [data, setData] = useState<PartnerMe | null>(null);
  const [error, setError] = useState<unknown>(null);
  const refresh = useCallback(async () => {
    if (!token) return null;
    try { const p = await api.get<PartnerMe>('/partner/me'); setData(p); setError(null); return p; } catch (e) { setError(e); return null; }
  }, [api, token]);
  useEffect(() => { void refresh(); }, [refresh]);
  return { partner: data, error, refresh };
}
