'use client';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { API_URL } from '@/lib/api';
const MiniMap = dynamic(() => import('@/components/MiniMap').then((m) => m.MiniMap), { ssr: false });

interface Track {
  expired?: boolean; kind: 'ride' | 'booking'; state: string; code: string; pickup: string; drop: string; passengerFirstName: string;
  driver: { firstName: string; rating?: number }; vehicle: { registrationNo: string | null; makeModel: string | null; color?: string | null };
  location: { lat: number; lng: number; at: string } | null; etaAt?: string | null; departureAt?: string;
}

/* 10.3 public live trip tracking — no login, no phone numbers, link expires */
export default function TrackPage() {
  const { token } = useParams<{ token: string }>();
  const [d, setD] = useState<Track | null>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const load = () => fetch(`${API_URL}/public/track/${token}`).then(async (r) => {
      if (r.status === 410 || r.status === 404) { setGone(true); return; }
      setD(await r.json());
    }).catch(() => {});
    void load();
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [token]);
  if (gone) return <main className="mx-auto max-w-xl px-6 py-16 text-center"><h1 className="text-2xl font-bold">This tracking link has expired</h1><p className="mt-2 text-on-surface-variant">Trip links stop working shortly after the trip ends.</p></main>;
  if (!d) return <main className="p-16 text-center text-on-surface-variant">Loading live trip…</main>;
  const time = (s?: string | null) => (s ? new Date(s).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-6 py-8">
      <div className="flex items-center gap-2"><span className="badge bg-success-container text-on-success-container">● Live</span><span className="text-sm text-on-surface-variant">No login required · {d.code}</span></div>
      <h1 className="text-2xl font-bold">{d.passengerFirstName}&apos;s {d.kind === 'ride' ? 'ride' : 'outstation trip'}</h1>
      {d.location ? <MiniMap points={[{ id: 'v', lat: d.location.lat, lng: d.location.lng, color: '#F59E0B', label: 'Vehicle' }]} height={340} center={d.location} /> : <div className="card text-on-surface-variant">Live location appears once the trip starts.</div>}
      <div className="card grid gap-3 sm:grid-cols-2">
        <div><span className="label">Status</span><div className="font-semibold">{d.state.replace(/_/g, ' ').toLowerCase()}</div></div>
        <div><span className="label">{d.etaAt ? 'Expected arrival' : 'Departure'}</span><div className="font-semibold">{time(d.etaAt ?? d.departureAt)}</div></div>
        <div><span className="label">Driver</span><div>{d.driver.firstName}{d.driver.rating ? ` · ${d.driver.rating.toFixed(1)} ★` : ''}</div></div>
        <div><span className="label">Vehicle</span><div>{d.vehicle.makeModel ?? '—'} · <b>{d.vehicle.registrationNo ?? ''}</b></div></div>
        <div><span className="label">Pickup</span><div>{d.pickup}</div></div>
        <div><span className="label">Drop</span><div>{d.drop}</div></div>
      </div>
      <div className="card border-danger bg-danger-container text-on-danger-container">
        <b>Emergency?</b> If {d.passengerFirstName} is unreachable and you think they are in danger, call <a href="tel:112" className="font-bold underline">112</a>.
      </div>
    </main>
  );
}
