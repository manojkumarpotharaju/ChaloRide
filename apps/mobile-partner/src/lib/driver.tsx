import React, { createContext, useContext, useEffect, useState } from 'react';
import { usePoll, useApp } from '@chaloride/app-kit';
import type { DriverState } from '@chaloride/shared';
import { startDriverLocationUpdates, stopDriverLocationUpdates } from './driver-location-task';

/**
 * Polls /driver/state (offers, active ride) and tracks location while the partner is online.
 */
const Ctx = createContext<{ state: DriverState | null; refresh: () => Promise<void>; error: unknown; trackingError: unknown } | null>(null);

export function DriverProvider({ children }: { children: React.ReactNode }) {
  const { api, token } = useApp();
  const q = usePoll(() => api.get<DriverState>('/driver/state'), 3000);
  const [trackingError, setTrackingError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!token || (q.data && !q.data.online)) {
        await stopDriverLocationUpdates();
        return;
      }
      if (!q.data?.online) return;
      try {
        await startDriverLocationUpdates();
        if (!cancelled) setTrackingError(null);
      } catch (error) {
        console.error('Driver location tracking could not start.', error);
        if (cancelled) return;
        setTrackingError(error);
        try {
          await stopDriverLocationUpdates();
          await api.post('/driver/offline');
          await q.refresh();
        } catch (offlineError) {
          console.error('Could not take the driver offline after location tracking failed.', offlineError);
        }
      }
    })().catch((error) => {
      if (cancelled) return;
      console.error('Could not synchronize driver location tracking.', error);
      setTrackingError(error);
    });
    return () => { cancelled = true; };
  }, [api, q.data?.online, q.refresh, token]);

  return <Ctx.Provider value={{ state: q.data, refresh: q.refresh, error: q.error, trackingError }}>{children}</Ctx.Provider>;
}

export function useDriver() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useDriver outside DriverProvider');
  return c;
}
