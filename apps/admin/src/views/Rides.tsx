'use client';
import { Fragment, useState } from 'react';
import { api, dt, inr } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Badge, Card, ErrorBox, Loading, stateTone } from '@/components/ui';

interface R { id: string; code: string; state: string; vehicle_type: string; pickup_address: string; drop_address: string; total_paise: number; payment_mode: string; created_at: string; passenger: string; driver: string | null; registration_no: string | null; sos: boolean }
interface Tr { id: string; code: string; state: string; departure_at: string; seats_total: number; full_price_paise: number; pricing_mode: string; women_only: boolean; driver: string; registration_no: string; from_name: string; to_name: string; bookings: number }

/* 11.5 rides & outstation trips */
export function Rides({ perms }: { perms: string[] }) {
  const [tab, setTab] = useState<'city' | 'outstation'>('city');
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const rides = useGet<{ items: R[] }>(tab === 'city' ? `/admin/rides${filter ? `?state=${filter}` : ''}` : null, 15_000);
  const trips = useGet<{ items: Tr[] }>(tab === 'outstation' ? '/admin/trips' : null);
  const detail = useGet<{ events: Array<{ from_state: string; to_state: string; event: string; actor_type: string; at: string }>; offers: Array<{ full_name: string; round: number; distance_m: number; response: string | null }> }>(open ? `/admin/rides/${open}` : null);
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button className={tab === 'city' ? 'btn-primary' : 'btn-outline'} onClick={() => setTab('city')}>City rides</button>
        <button className={tab === 'outstation' ? 'btn-primary' : 'btn-outline'} onClick={() => setTab('outstation')}>Outstation trips</button>
        {tab === 'city' ? <select className="input max-w-48" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All</option><option value="LIVE">Live</option><option value="COMPLETED">Completed</option><option value="CANCELLED_BY_PASSENGER">Cancelled</option><option value="NO_DRIVERS">No drivers</option>
        </select> : null}
      </div>
      {tab === 'city' ? (rides.error ? <ErrorBox error={rides.error} /> : !rides.data ? <Loading /> : (
        <Card>
          <table className="tbl"><thead><tr><th>Code</th><th>Type</th><th>Route</th><th>Passenger</th><th>Driver / plate</th><th>Fare</th><th>Status</th><th>Created</th><th /></tr></thead>
            <tbody>{rides.data.items.map((r) => (
              <Fragment key={r.id}>
                <tr>
                  <td><button className="underline" onClick={() => setOpen(open === r.id ? null : r.id)}>{r.code}</button></td><td>{r.vehicle_type}</td>
                  <td>{r.pickup_address.split(',')[0]} → {r.drop_address.split(',')[0]}</td><td>{r.passenger}</td><td>{r.driver ?? '—'} {r.registration_no ? `· ${r.registration_no}` : ''}</td>
                  <td>{inr(r.total_paise)}</td><td><Badge tone={stateTone(r.state)}>{r.state}</Badge>{r.sos ? <Badge tone="danger">SOS</Badge> : null}</td><td>{dt(r.created_at)}</td>
                  <td>{perms.includes('rides.manage') && ['SEARCHING', 'DRIVER_ASSIGNED', 'DRIVER_ARRIVED', 'IN_PROGRESS'].includes(r.state) ? <button className="btn-outline" onClick={() => { const note = prompt('Reason'); if (note) void run(() => api.post(`/admin/rides/${r.id}/cancel`, { note }), rides.reload); }}>Stop</button> : null}</td>
                </tr>
                {open === r.id && detail.data ? (
                  <tr><td colSpan={9} className="bg-surface-container">
                    <div className="grid grid-cols-2 gap-4 text-xs">
                      <div><b>Timeline</b>{detail.data.events.map((e, i) => <div key={i}>{dt(e.at)} · {e.event} ({e.actor_type}) → {e.to_state}</div>)}</div>
                      <div><b>Offers</b>{detail.data.offers.map((o, i) => <div key={i}>Round {o.round} · {o.full_name} · {(o.distance_m / 1000).toFixed(1)} km · {o.response ?? 'open'}</div>)}</div>
                    </div>
                  </td></tr>
                ) : null}
              </Fragment>
            ))}</tbody></table>
        </Card>
      )) : (trips.error ? <ErrorBox error={trips.error} /> : !trips.data ? <Loading /> : (
        <Card>
          <table className="tbl"><thead><tr><th>Code</th><th>Route</th><th>Departure</th><th>Driver / plate</th><th>Mode</th><th>Price/seat</th><th>Bookings</th><th>Status</th></tr></thead>
            <tbody>{trips.data.items.map((t) => (
              <tr key={t.id}><td>{t.code}</td><td>{t.from_name} → {t.to_name}{t.women_only ? <Badge tone="accent">women-only</Badge> : null}</td><td>{dt(t.departure_at)}</td><td>{t.driver} · {t.registration_no}</td><td>{t.pricing_mode}</td><td>{inr(t.full_price_paise)}</td><td>{t.bookings}/{t.seats_total}</td><td><Badge tone={stateTone(t.state)}>{t.state}</Badge></td></tr>
            ))}</tbody></table>
        </Card>
      ))}
    </div>
  );
}
