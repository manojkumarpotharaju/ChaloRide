'use client';
import { useState } from 'react';
import { api, dt } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Card, ErrorBox, Field, Loading } from '@/components/ui';

interface S { flags: Array<{ key: string; enabled: boolean; description: string }>; settings: Array<{ key: string; value: unknown; description: string }>; surgeZones: Array<{ id: string; name: string; lat: number; lng: number; radius_m: number; multiplier_x100: number; active: boolean; valid_until: string | null }> }

/* Feature flags, app settings and manual surge zones */
export function Settings(_: { perms: string[] }) {
  const q = useGet<S>('/admin/settings');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [zone, setZone] = useState({ name: '', lat: '', lng: '', radiusM: '1500', multiplier: '1.2', hours: '3' });
  const pricing = useGet<{ cityId: string }>('/admin/pricing');
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  const saveSettings = () => {
    const settings: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(edits)) { try { settings[k] = JSON.parse(v); } catch { alert(`${k}: not valid JSON (use "text" with quotes)`); return; } }
    void run(() => api.put('/admin/settings', { settings }), () => { setEdits({}); q.reload(); });
  };
  return (
    <div className="space-y-4">
      <Card title="Feature flags">
        {q.data.flags.map((f) => (
          <label key={f.key} className="flex items-start gap-3 border-b border-outline-variant py-2">
            <input type="checkbox" className="mt-1" checked={f.enabled} onChange={(e) => run(() => api.put('/admin/settings', { flags: { [f.key]: e.target.checked } }), q.reload)} />
            <span><b>{f.key}</b><br /><span className="text-xs text-on-surface-variant">{f.description}</span></span>
          </label>
        ))}
        <p className="mt-2 text-xs text-danger">“private_car_sharing” stays off until your lawyer confirms white-plate cost sharing is allowed (Q-11).</p>
      </Card>
      <Card title="App settings" actions={<button className="btn-accent" disabled={!Object.keys(edits).length} onClick={saveSettings}>Save settings</button>}>
        <table className="tbl"><thead><tr><th>Key</th><th>Value (JSON)</th><th>Meaning</th></tr></thead>
          <tbody>{q.data.settings.map((s) => (
            <tr key={s.key}><td className="font-mono text-xs">{s.key}</td>
              <td><input className="input font-mono text-xs" value={edits[s.key] ?? JSON.stringify(s.value)} onChange={(e) => setEdits({ ...edits, [s.key]: e.target.value })} /></td>
              <td className="text-xs text-on-surface-variant">{s.description}</td></tr>
          ))}</tbody></table>
      </Card>
      <Card title="Manual surge zones (off during the beta: surge cap is 1.0× on every rate card)">
        <div className="grid grid-cols-6 gap-2">
          <Field label="Name"><input className="input" value={zone.name} onChange={(e) => setZone({ ...zone, name: e.target.value })} /></Field>
          <Field label="Lat"><input className="input" value={zone.lat} onChange={(e) => setZone({ ...zone, lat: e.target.value })} /></Field>
          <Field label="Lng"><input className="input" value={zone.lng} onChange={(e) => setZone({ ...zone, lng: e.target.value })} /></Field>
          <Field label="Radius m"><input className="input" value={zone.radiusM} onChange={(e) => setZone({ ...zone, radiusM: e.target.value })} /></Field>
          <Field label="Multiplier ×"><input className="input" value={zone.multiplier} onChange={(e) => setZone({ ...zone, multiplier: e.target.value })} /></Field>
          <Field label="Hours"><input className="input" value={zone.hours} onChange={(e) => setZone({ ...zone, hours: e.target.value })} /></Field>
        </div>
        <button className="btn-outline mt-2" onClick={() => run(() => api.post('/admin/surge-zones', { cityId: pricing.data?.cityId, name: zone.name, lat: Number(zone.lat), lng: Number(zone.lng), radiusM: Number(zone.radiusM), multiplierX100: Math.round(Number(zone.multiplier) * 100), hours: Number(zone.hours) }), q.reload)}>Add zone</button>
        <table className="tbl mt-3"><tbody>{q.data.surgeZones.map((z) => (
          <tr key={z.id}><td>{z.name}</td><td>{(z.multiplier_x100 / 100).toFixed(2)}×</td><td>{z.radius_m} m</td><td>until {dt(z.valid_until)}</td><td>{z.active ? <button className="btn-outline" onClick={() => run(() => api.del(`/admin/surge-zones/${z.id}`), q.reload)}>Disable</button> : 'off'}</td></tr>
        ))}</tbody></table>
      </Card>
    </div>
  );
}
