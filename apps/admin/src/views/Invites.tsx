'use client';
import { useState } from 'react';
import { api, dt } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Badge, Card, Empty, ErrorBox, Field, Loading } from '@/components/ui';

interface I { invites: Array<{ phone: string; name: string | null; note: string | null; created_at: string; first_login_at: string | null }>; requests: Array<{ id: string; name: string; phone: string; role_wanted: string; note: string | null; created_at: string }> }

/* Closed beta allowlist: only invited numbers can sign in */
export function Invites(_: { perms: string[] }) {
  const q = useGet<I>('/admin/invites', 30_000);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  const invite = (p: string, n?: string, nt?: string) => run(() => api.post('/admin/invites', { phone: p, name: n || undefined, note: nt || undefined }), () => { setPhone(''); setName(''); setNote(''); q.reload(); });
  return (
    <div className="space-y-4">
      <Card title="Invite a tester (friend, family, driver)">
        <div className="grid grid-cols-4 gap-2">
          <Field label="Mobile number"><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" /></Field>
          <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Note (e.g. driver, cousin)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex items-end"><button className="btn-primary w-full" disabled={phone.replace(/\D/g, '').length < 10} onClick={() => invite(phone, name, note)}>Invite</button></div>
        </div>
        <p className="mt-2 text-xs text-on-surface-variant">Send them the app link on WhatsApp. They sign in with their email address and this mobile number; the login code is emailed to them (no SMS cost). In dev/synthetic builds the code appears on screen instead.</p>
      </Card>
      <Card title={`Requests from the website (${q.data.requests.length})`}>
        {q.data.requests.length === 0 ? <Empty text="No new requests" /> : (
          <table className="tbl"><thead><tr><th>Name</th><th>Phone</th><th>Wants to be</th><th>Note</th><th>When</th><th /></tr></thead>
            <tbody>{q.data.requests.map((r) => (
              <tr key={r.id}><td>{r.name}</td><td>{r.phone}</td><td>{r.role_wanted}</td><td>{r.note}</td><td>{dt(r.created_at)}</td>
                <td className="flex gap-2"><button className="btn-success" onClick={() => invite(r.phone, r.name, `website: ${r.role_wanted}`)}>Invite</button><button className="btn-outline" onClick={() => run(() => api.post(`/admin/invite-requests/${r.id}/dismiss`), q.reload)}>Dismiss</button></td></tr>
            ))}</tbody></table>
        )}
      </Card>
      <Card title={`Invited testers (${q.data.invites.length})`}>
        <table className="tbl"><thead><tr><th>Phone</th><th>Name</th><th>Note</th><th>Invited</th><th>Joined</th><th /></tr></thead>
          <tbody>{q.data.invites.map((i) => (
            <tr key={i.phone}><td>{i.phone}</td><td>{i.name}</td><td>{i.note}</td><td>{dt(i.created_at)}</td><td>{i.first_login_at ? <Badge tone="success">{dt(i.first_login_at)}</Badge> : <Badge>not yet</Badge>}</td>
              <td><button className="btn-outline" onClick={() => run(() => api.del(`/admin/invites/${encodeURIComponent(i.phone)}`), q.reload)}>Remove</button></td></tr>
          ))}</tbody></table>
      </Card>
    </div>
  );
}
