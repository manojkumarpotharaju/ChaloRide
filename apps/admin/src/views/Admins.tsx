'use client';
import { useState } from 'react';
import { api, dt } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { Badge, Card, ErrorBox, Field, Loading } from '@/components/ui';

const ROLES = ['super_admin', 'ops_manager', 'kyc_reviewer', 'safety_officer', 'finance', 'support_agent'];

/* Admin users & role editing (new screen) */
export function Admins(_: { perms: string[] }) {
  const q = useGet<{ items: Array<{ id: string; email: string; full_name: string; role: string; status: string; last_login_at: string | null }>; roles: Record<string, string[]> }>('/admin/admins');
  const [f, setF] = useState({ email: '', fullName: '', role: 'support_agent', password: '' });
  const [secret, setSecret] = useState<string | null>(null);
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  return (
    <div className="space-y-4">
      <Card title="Admins">
        <table className="tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last login</th></tr></thead>
          <tbody>{q.data.items.map((a) => (
            <tr key={a.id}><td>{a.full_name}</td><td>{a.email}</td>
              <td><select className="input" value={a.role} onChange={(e) => run(() => api.patch(`/admin/admins/${a.id}`, { role: e.target.value }), q.reload)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></td>
              <td><button onClick={() => run(() => api.patch(`/admin/admins/${a.id}`, { status: a.status === 'active' ? 'disabled' : 'active' }), q.reload)}><Badge tone={a.status === 'active' ? 'success' : 'danger'}>{a.status}</Badge></button></td>
              <td>{dt(a.last_login_at)}</td></tr>
          ))}</tbody></table>
      </Card>
      <Card title="Add admin">
        <div className="grid grid-cols-4 gap-2">
          <Field label="Email"><input className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Full name"><input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
          <Field label="Role"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
          <Field label="Temporary password (12+ chars)"><input className="input" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        </div>
        <button className="btn-primary mt-2" onClick={() => run(async () => { const r = await api.post<{ totpSecret: string; otpauthUrl: string }>('/admin/admins', f); setSecret(`${r.totpSecret}\n${r.otpauthUrl}`); }, q.reload)}>Create admin</button>
        {secret ? <pre className="mt-2 whitespace-pre-wrap rounded-[10px] bg-accent-container p-3 text-xs">Give this authenticator secret to the new admin privately (shown once):{'\n'}{secret}</pre> : null}
      </Card>
      <Card title="What each role can do">
        {Object.entries(q.data.roles).map(([r, ps]) => <div key={r} className="mb-1 text-sm"><b>{r}</b>: <span className="text-on-surface-variant">{ps.join(', ')}</span></div>)}
      </Card>
    </div>
  );
}
