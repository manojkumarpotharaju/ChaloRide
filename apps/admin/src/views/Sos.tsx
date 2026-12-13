'use client';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { api, dt } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Badge, Card, Empty, ErrorBox, Loading, stateTone } from '@/components/ui';
const MiniMap = dynamic(() => import('@/components/MiniMap').then((m) => m.MiniMap), { ssr: false });

interface S { id: string; status: string; raised_role: string; created_at: string; lat: number | null; lng: number | null; raised_by_name: string; raised_by_phone: string; ride_code: string | null; driver_name: string | null; registration_no: string | null; driver_lat: number | null; driver_lng: number | null }
interface A { id: string; kind: string; details: Record<string, unknown>; created_at: string; code: string }

/* 12.2 SOS console. No police integration: "Call 112" is a phone call the operator makes, and the console records it (fix 5). */
export function Sos(_: { perms: string[] }) {
  const q = useGet<{ items: S[]; alerts: A[] }>('/admin/sos', 5000);
  const [sel, setSel] = useState<string | null>(null);
  const acts = useGet<{ actions: Array<{ action: string; actor_type: string; note: string | null; at: string }> }>(sel ? `/admin/sos/${sel}` : null, 5000);
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  const s = q.data.items.find((x) => x.id === sel);
  const act = (action: string, needNote = false) => {
    const note = needNote ? prompt('Note (required)') : undefined;
    if (needNote && !note) return;
    void run(() => api.post(`/admin/sos/${sel}/action`, { action, note: note ?? undefined }), () => { q.reload(); acts.reload(); });
  };
  const open = q.data.items.filter((x) => x.status === 'open' || x.status === 'acknowledged');
  return (
    <div className="grid grid-cols-[360px_1fr] gap-4">
      <div className="space-y-3">
        <Card title={`Active SOS (${open.length})`}>
          {q.data.items.length === 0 ? <Empty text="No SOS alerts" /> : q.data.items.map((x) => (
            <button key={x.id} onClick={() => setSel(x.id)} className={`mb-2 w-full rounded-[10px] border p-3 text-left ${x.status === 'open' ? 'border-danger bg-danger-container' : 'border-outline-variant'} ${sel === x.id ? 'ring-2 ring-primary' : ''}`}>
              <div className="flex justify-between"><b>{x.raised_by_name} ({x.raised_role})</b><Badge tone={stateTone(x.status)}>{x.status}</Badge></div>
              <div className="text-xs">{x.ride_code ?? 'outstation'} · {dt(x.created_at)}</div>
            </button>
          ))}
        </Card>
        <Card title={`Safety alerts (${q.data.alerts.length})`}>
          {q.data.alerts.map((a) => (
            <div key={a.id} className="mb-2 flex items-start justify-between gap-2 text-sm"><div><b>{a.kind.replace('_', ' ')}</b> · {a.code}<div className="text-xs text-on-surface-variant">{JSON.stringify(a.details)}</div></div>
              <button className="btn-outline" onClick={() => run(() => api.post(`/admin/alerts/${a.id}/close`), q.reload)}>Close</button></div>
          ))}
        </Card>
      </div>
      {s ? (
        <div className="space-y-3">
          <Card title={`SOS · ${s.raised_by_name}`} actions={<Badge tone={stateTone(s.status)}>{s.status}</Badge>}>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div><span className="label">Raised by</span><div>{s.raised_by_name} · <a className="underline" href={`tel:${s.raised_by_phone}`}>{s.raised_by_phone}</a></div></div>
              <div><span className="label">Driver / vehicle</span><div>{s.driver_name ?? '—'} · {s.registration_no ?? ''}</div></div>
            </div>
            <div className="mt-3"><MiniMap points={[...(s.lat && s.lng ? [{ id: 'sos', lat: s.lat, lng: s.lng, color: '#DC2626', label: 'SOS' }] : []), ...(s.driver_lat && s.driver_lng ? [{ id: 'drv', lat: s.driver_lat, lng: s.driver_lng, color: '#F59E0B', label: 'Vehicle' }] : [])]} height={260} /></div>
            <div className="mt-3 flex flex-wrap gap-2">
              {s.status === 'open' ? <button className="btn-primary" onClick={() => act('acknowledged')}>Acknowledge</button> : null}
              <a className="btn-outline" href={`tel:${s.raised_by_phone}`} onClick={() => act('admin_called_user')}>Call {s.raised_role}</a>
              <a className="btn-danger" href="tel:112" onClick={() => act('admin_called_112')}>Call 112</a>
              <button className="btn-outline" onClick={() => act('note', true)}>Add note</button>
              <button className="btn-success" onClick={() => act('resolved', true)}>Mark resolved</button>
              <button className="btn-outline" onClick={() => act('false_alarm', true)}>False alarm</button>
            </div>
          </Card>
          <Card title="Timeline">{(acts.data?.actions ?? []).map((a, i) => <div key={i} className="text-sm">{dt(a.at)} · <b>{a.action}</b> ({a.actor_type}){a.note ? ` — ${a.note}` : ''}</div>)}</Card>
        </div>
      ) : <Card><Empty text="Select an alert" /></Card>}
    </div>
  );
}
