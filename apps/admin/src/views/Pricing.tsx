'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Card, ErrorBox, Field, Loading } from '@/components/ui';

type RC = { vehicleType: string; enabled: boolean; baseFarePaise: number; baseKmIncluded: number; perKmPaise: number; perMinPaise: number; minFarePaise: number; surgeCapX100: number; commissionBp: number; poolDiscountBp: number; freeWaitMin: number; waitPerMinPaise: number };
interface P { cities: Array<{ id: string; name: string }>; cityId: string; stateSettings: Record<string, number | boolean>; outstation: Record<string, number>; rateCards: RC[] }

const rupees = (p: number) => (p / 100).toString();
const toPaise = (s: string) => Math.round(Number(s || 0) * 100);

/* 12.1 pricing by city & vehicle. Validated by the API against state limits (driver share ≥ minimum, surge within limits). */
export function Pricing(_: { perms: string[] }) {
  const q = useGet<P>('/admin/pricing');
  const [cards, setCards] = useState<RC[]>([]);
  const [ss, setSs] = useState<Record<string, number | boolean>>({});
  const [os, setOs] = useState<Record<string, number>>({});
  useEffect(() => { if (q.data) { setCards(q.data.rateCards); setSs(q.data.stateSettings); setOs(q.data.outstation); } }, [q.data]);
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  const set = (i: number, k: keyof RC, v: unknown) => setCards(cards.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  const save = () => run(() => api.put('/admin/pricing', {
    cityId: q.data!.cityId,
    stateSettings: { surgeMinX100: ss.surgeMinX100, surgeMaxX100: ss.surgeMaxX100, minDriverShareBp: ss.minDriverShareBp, cancellationFeeBp: ss.cancellationFeeBp, cancellationFeeCapPaise: ss.cancellationFeeCapPaise, cancelGraceSec: ss.cancelGraceSec, gstEnabled: ss.gstEnabled, gstRateBp: ss.gstRateBp, welfareFeeBp: ss.welfareFeeBp },
    outstation: { commercialMinPaisePerKm: os.commercial_min_paise_per_km, commercialMaxPaisePerKm: os.commercial_max_paise_per_km, fuelHatchbackPaisePerKm: os.fuel_hatchback_paise_per_km, fuelSedanPaisePerKm: os.fuel_sedan_paise_per_km, fuelSuvPaisePerKm: os.fuel_suv_paise_per_km, privateMaxTripsPerDay: os.private_max_trips_per_day, minSubRoutePricePaise: os.min_sub_route_price_paise, routeBufferM: os.route_buffer_m, requestHoldMin: os.request_hold_min },
    rateCards: cards,
  }), () => { alert('Saved. New rides use these rates.'); q.reload(); });
  const num = (v: number | boolean | undefined) => String(v ?? '');
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">Pricing — {q.data.cities.find((c) => c.id === q.data!.cityId)?.name}</h1><button className="btn-accent" onClick={save}>Save rate card</button></div>
      <Card title="City rate card (₹)">
        <table className="tbl"><thead><tr><th>Vehicle</th><th>On</th><th>Base</th><th>Base km</th><th>Per km</th><th>Per min</th><th>Min fare</th><th>Surge cap ×</th><th>Platform fee %</th><th>Pool disc. %</th><th>Free wait min</th><th>Wait/min</th></tr></thead>
          <tbody>{cards.map((c, i) => (
            <tr key={c.vehicleType}>
              <td className="font-semibold">{c.vehicleType.replace('_', ' ')}</td>
              <td><input type="checkbox" checked={c.enabled} onChange={(e) => set(i, 'enabled', e.target.checked)} /></td>
              <td><input className="input w-20" value={rupees(c.baseFarePaise)} onChange={(e) => set(i, 'baseFarePaise', toPaise(e.target.value))} /></td>
              <td><input className="input w-16" value={c.baseKmIncluded} onChange={(e) => set(i, 'baseKmIncluded', Number(e.target.value))} /></td>
              <td><input className="input w-20" value={rupees(c.perKmPaise)} onChange={(e) => set(i, 'perKmPaise', toPaise(e.target.value))} /></td>
              <td><input className="input w-20" value={rupees(c.perMinPaise)} onChange={(e) => set(i, 'perMinPaise', toPaise(e.target.value))} /></td>
              <td><input className="input w-20" value={rupees(c.minFarePaise)} onChange={(e) => set(i, 'minFarePaise', toPaise(e.target.value))} /></td>
              <td><input className="input w-16" value={c.surgeCapX100 / 100} onChange={(e) => set(i, 'surgeCapX100', Math.round(Number(e.target.value) * 100))} /></td>
              <td><input className="input w-16" value={c.commissionBp / 100} onChange={(e) => set(i, 'commissionBp', Math.round(Number(e.target.value) * 100))} /></td>
              <td><input className="input w-16" value={c.poolDiscountBp / 100} onChange={(e) => set(i, 'poolDiscountBp', Math.round(Number(e.target.value) * 100))} /></td>
              <td><input className="input w-16" value={c.freeWaitMin} onChange={(e) => set(i, 'freeWaitMin', Number(e.target.value))} /></td>
              <td><input className="input w-16" value={rupees(c.waitPerMinPaise)} onChange={(e) => set(i, 'waitPerMinPaise', toPaise(e.target.value))} /></td>
            </tr>
          ))}</tbody></table>
        <p className="mt-2 text-xs text-on-surface-variant">Beta defaults: platform fee 0 %, surge cap 1.0× (no surge). Bike taxi is off until you switch it on. Pool types need the “pooling” flag.</p>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="State limits (Telangana)">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Surge minimum ×"><input className="input" value={Number(ss.surgeMinX100) / 100} onChange={(e) => setSs({ ...ss, surgeMinX100: Math.round(Number(e.target.value) * 100) })} /></Field>
            <Field label="Surge maximum ×"><input className="input" value={Number(ss.surgeMaxX100) / 100} onChange={(e) => setSs({ ...ss, surgeMaxX100: Math.round(Number(e.target.value) * 100) })} /></Field>
            <Field label="Minimum driver share %"><input className="input" value={Number(ss.minDriverShareBp) / 100} onChange={(e) => setSs({ ...ss, minDriverShareBp: Math.round(Number(e.target.value) * 100) })} /></Field>
            <Field label="Cancellation fee % of fare"><input className="input" value={Number(ss.cancellationFeeBp) / 100} onChange={(e) => setSs({ ...ss, cancellationFeeBp: Math.round(Number(e.target.value) * 100) })} /></Field>
            <Field label="Cancellation fee cap ₹"><input className="input" value={Number(ss.cancellationFeeCapPaise) / 100} onChange={(e) => setSs({ ...ss, cancellationFeeCapPaise: toPaise(e.target.value) })} /></Field>
            <Field label="Free cancel window (seconds after assignment)"><input className="input" value={num(ss.cancelGraceSec)} onChange={(e) => setSs({ ...ss, cancelGraceSec: Number(e.target.value) })} /></Field>
            <Field label="GST rate %"><input className="input" value={Number(ss.gstRateBp) / 100} onChange={(e) => setSs({ ...ss, gstRateBp: Math.round(Number(e.target.value) * 100) })} /></Field>
            <Field label="GST on receipts"><select className="input" value={ss.gstEnabled ? '1' : '0'} onChange={(e) => setSs({ ...ss, gstEnabled: e.target.value === '1' })}><option value="0">Off (beta receipts)</option><option value="1">On (tax invoices)</option></select></Field>
            <Field label="Welfare fee % (Telangana)"><input className="input" value={Number(ss.welfareFeeBp) / 100} onChange={(e) => setSs({ ...ss, welfareFeeBp: Math.round(Number(e.target.value) * 100) })} /></Field>
          </div>
        </Card>
        <Card title="Outstation limits">
          <div className="grid grid-cols-2 gap-3">
            {([['commercial_min_paise_per_km', 'Commercial min ₹/km/seat'], ['commercial_max_paise_per_km', 'Commercial max ₹/km/seat'], ['fuel_hatchback_paise_per_km', 'Fuel ₹/km hatchback'], ['fuel_sedan_paise_per_km', 'Fuel ₹/km sedan'], ['fuel_suv_paise_per_km', 'Fuel ₹/km SUV'], ['min_sub_route_price_paise', 'Min sub-route price ₹']] as const).map(([k, l]) => (
              <Field key={k} label={l}><input className="input" value={(os[k] ?? 0) / 100} onChange={(e) => setOs({ ...os, [k]: toPaise(e.target.value) })} /></Field>
            ))}
            <Field label="Private car trips per day"><input className="input" value={os.private_max_trips_per_day ?? 0} onChange={(e) => setOs({ ...os, private_max_trips_per_day: Number(e.target.value) })} /></Field>
            <Field label="Route match buffer (m)"><input className="input" value={os.route_buffer_m ?? 0} onChange={(e) => setOs({ ...os, route_buffer_m: Number(e.target.value) })} /></Field>
            <Field label="Seat request hold (min)"><input className="input" value={os.request_hold_min ?? 0} onChange={(e) => setOs({ ...os, request_hold_min: Number(e.target.value) })} /></Field>
          </div>
        </Card>
      </div>
    </div>
  );
}
