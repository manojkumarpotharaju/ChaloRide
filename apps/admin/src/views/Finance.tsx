'use client';
import { api, inr } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Card, Empty, ErrorBox, Kpi, Loading } from '@/components/ui';

/* 12.3 finance (beta): passengers pay drivers directly; ChaloRide owes drivers the offer discounts and records manual UPI payouts in the ledger. */
export function Finance({ perms }: { perms: string[] }) {
  const q = useGet<{ payables: Array<{ driver_id: string; full_name: string; phone: string; balance_paise: number }>; totals: Record<string, number> }>('/admin/finance');
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  const t = q.data.totals;
  const pay = (id: string, max: number) => {
    const amt = prompt(`Amount paid by UPI/bank (₹, max ${max / 100})`, String(max / 100));
    const ref = amt ? prompt('UPI/UTR reference') : null;
    if (amt && ref) void run(() => api.post(`/admin/finance/payouts/${id}`, { amountPaise: Math.round(Number(amt) * 100), reference: ref }), q.reload);
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-4 gap-3">
        <Kpi label="City ride GMV" value={inr(t.ride_gmv_paise)} sub="collected by drivers" />
        <Kpi label="Outstation GMV" value={inr(t.outstation_gmv_paise)} />
        <Kpi label="Offer spend" value={inr(t.offer_spend_paise)} sub="paid to drivers by ChaloRide" />
        <Kpi label="Platform fees" value={inr(t.platform_fee_paise)} sub="0 % during the beta" />
      </div>
      <Card title="Owed to drivers (offer discounts)">
        {q.data.payables.length === 0 ? <Empty text="Nothing owed" /> : (
          <table className="tbl"><thead><tr><th>Driver</th><th>Phone</th><th>Owed</th><th /></tr></thead>
            <tbody>{q.data.payables.map((p) => (
              <tr key={p.driver_id}><td>{p.full_name}</td><td>{p.phone}</td><td className="font-semibold">{inr(p.balance_paise)}</td>
                <td>{perms.includes('finance.payout') && p.balance_paise > 0 ? <button className="btn-success" onClick={() => pay(p.driver_id, p.balance_paise)}>Record UPI payout</button> : null}</td></tr>
            ))}</tbody></table>
        )}
      </Card>
      <p className="text-xs text-on-surface-variant">GST invoices, GSTR-1 export and Razorpay settlements switch on with online payments (see docs/COPILOT_TASKS.md).</p>
    </div>
  );
}
