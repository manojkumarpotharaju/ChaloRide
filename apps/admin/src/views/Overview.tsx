'use client';
import dynamic from 'next/dynamic';
import { dt, inr } from '@/lib/api';
import { useGet } from '@/lib/hooks';
import { Badge, Card, ErrorBox, Kpi, Loading, stateTone } from '@/components/ui';
const MiniMap = dynamic(() => import('@/components/MiniMap').then((m) => m.MiniMap), { ssr: false });

interface O { kpis: Record<string, number>; onlineByType: Array<{ vehicle_type: string; n: number }>; recentRides: Array<{ id: string; code: string; vehicle_type: string; pickup_address: string; drop_address: string; total_paise: number; state: string; payment_mode: string; created_at: string }>; drivers: Array<{ driver_id: string; lat: number; lng: number; busy: boolean }> }

/* 11.2 overview — live numbers only */
export function Overview(_: { perms: string[] }) {
  const q = useGet<O>('/admin/overview', 15_000);
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  const k = q.data.kpis;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Operations overview</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Active rides" value={k.active_rides} sub={`${k.unfulfilled_24h} unfulfilled in 24 h`} />
        <Kpi label="Online partners" value={k.online_partners} sub={q.data.onlineByType.map((x) => `${x.vehicle_type} ${x.n}`).join(' · ') || '—'} />
        <Kpi label="Rides today" value={k.rides_today} sub={`GMV ${inr(k.gmv_today_paise)}`} />
        <Kpi label="Open SOS" value={k.open_sos} tone={k.open_sos > 0 ? 'danger' : undefined} />
        <Kpi label="Pending KYC" value={k.pending_kyc} sub={`${k.pending_docs} documents`} />
        <Kpi label="Users" value={k.users} sub={`${k.approved_partners} approved partners`} />
        <Kpi label="Open tickets" value={k.open_tickets} sub={`${k.invite_requests} invite requests`} />
        <Kpi label="Open outstation bookings" value={k.open_bookings} />
      </div>
      <Card title="Partners online now"><MiniMap points={q.data.drivers.map((d) => ({ id: d.driver_id, lat: d.lat, lng: d.lng, color: d.busy ? '#DC2626' : '#15803D' }))} /></Card>
      <Card title="Recent rides">
        <table className="tbl"><thead><tr><th>Code</th><th>Type</th><th>Route</th><th>Payment</th><th>Fare</th><th>Status</th><th>Time</th></tr></thead>
          <tbody>{q.data.recentRides.map((r) => (
            <tr key={r.id}><td>{r.code}</td><td>{r.vehicle_type}</td><td>{r.pickup_address.split(',')[0]} → {r.drop_address.split(',')[0]}</td><td>{r.payment_mode}</td><td>{inr(r.total_paise)}</td><td><Badge tone={stateTone(r.state)}>{r.state}</Badge></td><td>{dt(r.created_at)}</td></tr>
          ))}</tbody></table>
      </Card>
    </div>
  );
}
