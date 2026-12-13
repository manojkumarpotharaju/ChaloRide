'use client';
import { useState } from 'react';
import { api, dt, inr } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Badge, Card, ErrorBox, Field, Loading } from '@/components/ui';

interface C { code: string; title: string; description: string; kind: 'flat' | 'percent'; value: number; max_discount_paise: number; min_fare_paise: number; scope: string; vehicle_types: string[] | null; first_n_rides_only: number | null; valid_from: string | null; valid_to: string | null; usage_limit_total: number | null; usage_limit_per_user: number; audience: string; budget_paise: number; spent_paise: number; active: boolean; used: number }

const blank = { code: '', title: '', description: '', kind: 'flat', value: '', maxDiscount: '', minFare: '0', scope: 'city', firstN: '', limitTotal: '', perUser: '1', audience: 'all', budget: '0', active: true, validTo: '' };

/* 12.5 coupons + admin coupon editor (new). Offers cost real money: the platform pays the driver the discount. Budget 0 = off. */
export function Offers(_: { perms: string[] }) {
  const q = useGet<{ items: C[] }>('/admin/coupons');
  const [f, setF] = useState<typeof blank>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  const edit = (c: C) => {
    setEditing(c.code);
    setF({ code: c.code, title: c.title, description: c.description, kind: c.kind, value: c.kind === 'flat' ? String(c.value / 100) : String(c.value / 100), maxDiscount: String(c.max_discount_paise / 100), minFare: String(c.min_fare_paise / 100), scope: c.scope, firstN: c.first_n_rides_only ? String(c.first_n_rides_only) : '', limitTotal: c.usage_limit_total ? String(c.usage_limit_total) : '', perUser: String(c.usage_limit_per_user), audience: c.audience, budget: String(c.budget_paise / 100), active: c.active, validTo: c.valid_to ? c.valid_to.slice(0, 10) : '' });
  };
  const body = () => ({
    code: f.code.toUpperCase(), title: f.title, description: f.description, kind: f.kind, value: Math.round(Number(f.value) * 100), maxDiscountPaise: Math.round(Number(f.maxDiscount || 0) * 100),
    minFarePaise: Math.round(Number(f.minFare || 0) * 100), scope: f.scope, vehicleTypes: null, firstNRidesOnly: f.firstN ? Number(f.firstN) : null, validFrom: null,
    validTo: f.validTo ? new Date(`${f.validTo}T23:59:59+05:30`).toISOString() : null, usageLimitTotal: f.limitTotal ? Number(f.limitTotal) : null, usageLimitPerUser: Number(f.perUser || 1),
    audience: f.audience, budgetPaise: Math.round(Number(f.budget || 0) * 100), active: f.active,
  });
  const save = () => run(() => (editing ? api.put(`/admin/coupons/${editing}`, body()) : api.post('/admin/coupons', body())), () => { setF(blank); setEditing(null); q.reload(); });
  const inp = (k: keyof typeof blank, label: string, extra = {}) => <Field label={label}><input className="input" value={String(f[k])} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...extra} /></Field>;
  return (
    <div className="space-y-4">
      <Card title="Offers" >
        <table className="tbl"><thead><tr><th>Code</th><th>Offer</th><th>Scope</th><th>Budget used</th><th>Uses</th><th>Status</th><th /></tr></thead>
          <tbody>{q.data.items.map((c) => (
            <tr key={c.code}><td className="font-mono font-semibold">{c.code}</td><td>{c.title}<div className="text-xs text-on-surface-variant">{c.kind === 'percent' ? `${c.value / 100}% up to ${inr(c.max_discount_paise)}` : inr(c.value)} · {c.audience}{c.first_n_rides_only ? ` · first ${c.first_n_rides_only} rides` : ''}{c.valid_to ? ` · until ${dt(c.valid_to)}` : ''}</div></td>
              <td>{c.scope}</td><td>{inr(c.spent_paise)} / {inr(c.budget_paise)}</td><td>{c.used}</td>
              <td>{!c.active ? <Badge>inactive</Badge> : c.budget_paise <= c.spent_paise ? <Badge tone="danger">no budget</Badge> : <Badge tone="success">live</Badge>}</td>
              <td><button className="btn-outline" onClick={() => edit(c)}>Edit</button></td></tr>
          ))}</tbody></table>
      </Card>
      <Card title={editing ? `Edit ${editing}` : 'Create offer'} actions={editing ? <button className="btn-outline" onClick={() => { setEditing(null); setF(blank); }}>New instead</button> : undefined}>
        <div className="mb-3 rounded-[10px] bg-danger-container p-2 text-xs text-on-danger-container">Every discount is paid by ChaloRide to the driver (passengers pay drivers directly). Set a budget you are happy to spend — the offer stops automatically when it runs out. Pay drivers from Finance.</div>
        <div className="grid grid-cols-4 gap-3">
          {inp('code', 'Code (A–Z, 0–9)', { disabled: !!editing })}
          {inp('title', 'Title')}
          {inp('description', 'Description')}
          <Field label="Type"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="flat">Flat ₹</option><option value="percent">Percent %</option></select></Field>
          {inp('value', f.kind === 'flat' ? 'Discount ₹' : 'Discount %')}
          {inp('maxDiscount', 'Max discount ₹ (percent offers)')}
          {inp('minFare', 'Minimum fare ₹')}
          <Field label="Where"><select className="input" value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })}><option value="city">City rides</option><option value="outstation">Outstation</option><option value="any">Both</option></select></Field>
          {inp('firstN', 'Only first N rides (blank = any)')}
          {inp('perUser', 'Uses per person')}
          {inp('limitTotal', 'Total uses (blank = unlimited)')}
          <Field label="Who"><select className="input" value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}><option value="all">Everyone</option><option value="referral">Referral pairs only</option></select></Field>
          {inp('budget', 'Budget ₹ (0 = off)')}
          <Field label="Valid until"><input className="input" type="date" value={f.validTo} onChange={(e) => setF({ ...f, validTo: e.target.value })} /></Field>
          <Field label="Active"><select className="input" value={f.active ? '1' : '0'} onChange={(e) => setF({ ...f, active: e.target.value === '1' })}><option value="1">Yes</option><option value="0">No</option></select></Field>
        </div>
        <button className="btn-accent mt-3" onClick={save}>{editing ? 'Save offer' : 'Create offer'}</button>
      </Card>
    </div>
  );
}
