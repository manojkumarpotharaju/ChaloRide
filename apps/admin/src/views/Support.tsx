'use client';
import { useState } from 'react';
import { api, dt } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Badge, Card, Empty, ErrorBox, Loading, stateTone } from '@/components/ui';

interface T { id: string; code: string; category: string; priority: string; status: string; subject: string; rating: number | null; app: string; created_at: string; full_name: string; phone: string; ride_code: string | null; assignee: string | null }
interface D { ticket: Record<string, any>; messages: Array<{ id: string; author_type: string; body: string; internal: boolean; created_at: string; admin_name: string | null }> }

/* 12.4 support tickets & disputes + beta feedback inbox */
export function Support(_: { perms: string[] }) {
  const [status, setStatus] = useState('open');
  const [category, setCategory] = useState('');
  const q = useGet<{ items: T[] }>(`/admin/tickets?${new URLSearchParams({ ...(status ? { status } : {}), ...(category ? { category } : {}) })}`, 20_000);
  const [sel, setSel] = useState<string | null>(null);
  const d = useGet<D>(sel ? `/admin/tickets/${sel}` : null);
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  return (
    <div className="grid grid-cols-[400px_1fr] gap-4">
      <div className="space-y-3">
        <div className="flex gap-2">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select>
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Any type</option>{['feedback', 'lost_item', 'fare_dispute', 'safety', 'payment', 'account', 'other'].map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        {!q.data ? <Loading /> : q.data.items.length === 0 ? <Empty text="No tickets" /> : q.data.items.map((t) => (
          <button key={t.id} onClick={() => setSel(t.id)} className={`w-full rounded-[10px] border p-3 text-left ${sel === t.id ? 'border-primary bg-primary-container' : 'border-outline-variant'}`}>
            <div className="flex justify-between text-xs"><span>{t.code} · {t.category}{t.rating ? ` · ${'★'.repeat(t.rating)}` : ''}</span><Badge tone={t.priority === 'high' ? 'danger' : 'neutral'}>{t.priority}</Badge></div>
            <div className="font-semibold">{t.subject}</div>
            <div className="text-xs text-on-surface-variant">{t.full_name} · {t.app} · {dt(t.created_at)}</div>
          </button>
        ))}
      </div>
      {d.data ? (
        <Card title={`${d.data.ticket.code} — ${d.data.ticket.subject}`} actions={<>
          <Badge tone={stateTone(d.data.ticket.status)}>{d.data.ticket.status}</Badge>
          <button className="btn-outline" onClick={() => run(() => api.patch(`/admin/tickets/${sel}`, { assignToMe: true }), d.reload)}>Assign to me</button>
          <button className="btn-success" onClick={() => run(() => api.patch(`/admin/tickets/${sel}`, { status: 'resolved' }), () => { d.reload(); q.reload(); })}>Resolve</button>
        </>}>
          <div className="mb-3 text-sm">{d.data.ticket.full_name} · {d.data.ticket.phone}{d.data.ticket.ride_id ? ` · ride ${d.data.ticket.ride_id.slice(0, 8)}` : ''}</div>
          <div className="space-y-2">{d.data.messages.map((m) => (
            <div key={m.id} className={`rounded-[10px] p-3 text-sm ${m.internal ? 'border border-dashed border-accent bg-accent-container' : m.author_type === 'admin' ? 'bg-primary-container' : 'bg-surface-container'}`}>
              <div className="text-xs text-on-surface-variant">{m.author_type === 'admin' ? m.admin_name ?? 'Admin' : 'User'}{m.internal ? ' · internal note' : ''} · {dt(m.created_at)}</div>{m.body}
            </div>
          ))}</div>
          <textarea className="input mt-3 min-h-24 py-2" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to the user (they get a notification)" />
          <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note (not visible to the user)</label>
          <button className="btn-primary mt-2" disabled={!reply.trim()} onClick={() => run(() => api.post(`/admin/tickets/${sel}/messages`, { body: reply, internal }), () => { setReply(''); d.reload(); })}>Send</button>
          <p className="mt-2 text-xs text-on-surface-variant">Goodwill: create a one-person coupon in Offers (no wallet credits).</p>
        </Card>
      ) : <Card><Empty text="Select a ticket" /></Card>}
    </div>
  );
}
