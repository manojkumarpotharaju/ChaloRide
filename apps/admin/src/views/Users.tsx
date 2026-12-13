'use client';
import { useState } from 'react';
import { api, dt, inr } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Badge, Card, ErrorBox, Loading, stateTone } from '@/components/ui';
import { PartnerReview } from './Kyc';

interface U { id: string; full_name: string | null; phone: string; status: string; rating_avg: string; created_at: string; partner_type: string | null; partner_status: string | null; registration_no: string | null; is_partner: boolean; founding_number: number | null }

/* 11.4 users & partners — partners show "payable balance" (no wallet) */
export function Users({ perms }: { perms: string[] }) {
  const [q, setQ] = useState('');
  const [role, setRole] = useState<'' | 'passenger' | 'partner'>('');
  const [sel, setSel] = useState<U | null>(null);
  const list = useGet<{ items: U[] }>(`/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(role ? { role } : {}) })}`);
  const pay = useGet<{ payablePaise: number }>(sel?.is_partner ? `/admin/partners/${sel.id}` : null);
  const block = (u: U) => { const note = prompt('Reason for blocking'); if (note) void run(() => api.post(`/admin/users/${u.id}/block`, { note }), list.reload); };
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <input className="input max-w-md" placeholder="Search name, phone or plate…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input max-w-40" value={role} onChange={(e) => setRole(e.target.value as never)}><option value="">Everyone</option><option value="passenger">Passengers</option><option value="partner">Partners</option></select>
      </div>
      {list.error ? <ErrorBox error={list.error} /> : !list.data ? <Loading /> : (
        <Card>
          <table className="tbl"><thead><tr><th>Name</th><th>Role</th><th>Phone</th><th>Rating</th><th>Status</th><th>Joined</th><th /></tr></thead>
            <tbody>{list.data.items.map((u) => (
              <tr key={u.id} className={sel?.id === u.id ? 'bg-primary-container' : ''}>
                <td><button className="font-semibold underline" onClick={() => setSel(u)}>{u.full_name ?? '—'}</button>{u.founding_number ? <span className="ml-1 text-xs text-accent">#{u.founding_number}</span> : null}</td>
                <td>{u.is_partner ? `Partner (${u.partner_type ?? '—'})` : 'Passenger'}{u.registration_no ? <div className="text-xs text-on-surface-variant">{u.registration_no}</div> : null}</td>
                <td>{u.phone}</td><td>{Number(u.rating_avg).toFixed(1)} ★</td>
                <td><Badge tone={stateTone(u.status)}>{u.status}</Badge> {u.partner_status ? <Badge tone={stateTone(u.partner_status)}>{u.partner_status}</Badge> : null}</td>
                <td>{dt(u.created_at)}</td>
                <td>{perms.includes('users.block') ? (u.status === 'blocked' ? <button className="btn-outline" onClick={() => run(() => api.post(`/admin/users/${u.id}/unblock`), list.reload)}>Unblock</button> : <button className="btn-outline text-danger" onClick={() => block(u)}>Block</button>) : null}</td>
              </tr>
            ))}</tbody></table>
        </Card>
      )}
      {sel?.is_partner ? (
        <div className="space-y-2">
          <Card title="Payable balance (offer discounts owed to this partner)"><div className="text-2xl font-bold">{inr(pay.data?.payablePaise ?? 0)}</div></Card>
          {perms.includes('kyc.review') ? <PartnerReview id={sel.id} onChanged={list.reload} /> : null}
        </div>
      ) : null}
    </div>
  );
}
