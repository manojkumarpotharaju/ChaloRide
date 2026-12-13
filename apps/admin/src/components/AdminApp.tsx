'use client';
import { useEffect, useState } from 'react';
import { ApiError } from '@chaloride/shared';
import { api, setOnLogout, tokenStore } from '@/lib/api';
import { Field } from './ui';
import { Overview } from '@/views/Overview';
import { Kyc } from '@/views/Kyc';
import { Users } from '@/views/Users';
import { Rides } from '@/views/Rides';
import { Pricing } from '@/views/Pricing';
import { Settings } from '@/views/Settings';
import { Invites } from '@/views/Invites';
import { Offers } from '@/views/Offers';
import { Sos } from '@/views/Sos';
import { Support } from '@/views/Support';
import { Finance } from '@/views/Finance';
import { Audit } from '@/views/Audit';
import { Admins } from '@/views/Admins';

interface Me { id: string; name: string; email: string; role: string; permissions: string[] }

const NAV = [
  { key: 'overview', label: 'Overview', perm: 'overview.view', view: Overview },
  { key: 'invites', label: 'Beta invites', perm: 'invites.manage', view: Invites },
  { key: 'kyc', label: 'KYC review', perm: 'kyc.review', view: Kyc },
  { key: 'users', label: 'Users & partners', perm: 'users.view', view: Users },
  { key: 'rides', label: 'Rides & trips', perm: 'rides.view', view: Rides },
  { key: 'pricing', label: 'Pricing', perm: 'pricing.edit', view: Pricing },
  { key: 'sos', label: 'SOS console', perm: 'safety.respond', view: Sos },
  { key: 'support', label: 'Support & feedback', perm: 'support.respond', view: Support },
  { key: 'offers', label: 'Offers & coupons', perm: 'offers.manage', view: Offers },
  { key: 'finance', label: 'Finance', perm: 'finance.view', view: Finance },
  { key: 'settings', label: 'Settings & flags', perm: 'settings.edit', view: Settings },
  { key: 'audit', label: 'Audit log', perm: 'audit.view', view: Audit },
  { key: 'admins', label: 'Admins & roles', perm: 'admins.manage', view: Admins },
] as const;

export function AdminApp() {
  const [me, setMe] = useState<Me | null>(null);
  const [checked, setChecked] = useState(false);
  const [tab, setTab] = useState<string>('overview');
  const [sosCount, setSosCount] = useState(0);
  useEffect(() => {
    setOnLogout(() => setMe(null));
    if (!tokenStore.get()) { setChecked(true); return; }
    api.get<Me>('/admin/me').then(setMe).catch(() => tokenStore.set(null)).finally(() => setChecked(true));
  }, []);
  useEffect(() => {
    if (!me?.permissions.includes('safety.respond')) return;
    const poll = () => api.get<{ items: Array<{ status: string }> }>('/admin/sos').then((r) => setSosCount(r.items.filter((s) => s.status === 'open').length)).catch(() => {});
    void poll();
    const id = setInterval(poll, 10_000);
    return () => clearInterval(id);
  }, [me]);
  if (!checked) return null;
  if (!me) return <Login onDone={setMe} />;
  const items = NAV.filter((n) => me.permissions.includes(n.perm));
  const current = items.find((n) => n.key === tab) ?? items[0];
  const View = current?.view;
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col gap-1 bg-primary p-3 text-white">
        <div className="mb-4 flex items-center gap-2 px-2 pt-2"><span className="rounded-md bg-accent px-2 py-1 font-bold text-on-accent">CR</span><b>ChaloRide Admin</b></div>
        {items.map((n) => (
          <button key={n.key} onClick={() => setTab(n.key)} className={`flex items-center justify-between rounded-[10px] px-3 py-2 text-left text-sm ${current?.key === n.key ? 'bg-accent font-semibold text-on-accent' : 'hover:bg-white/10'}`}>
            {n.label}{n.key === 'sos' && sosCount > 0 ? <span className="rounded-full bg-danger px-2 text-xs text-white">{sosCount}</span> : null}
          </button>
        ))}
        <div className="mt-auto px-2 pt-4 text-xs text-primary-container">{me.name}<br />{me.role.replace('_', ' ')}</div>
        <button className="mt-2 rounded-[10px] px-3 py-2 text-left text-sm hover:bg-white/10" onClick={() => { tokenStore.set(null); setMe(null); }}>Sign out</button>
      </aside>
      <main className="flex-1 overflow-auto bg-white p-6">
        <div className="mb-4 rounded-[10px] bg-accent-container px-3 py-1 text-xs text-on-accent-container">Closed beta · Hyderabad · all money figures in ₹ · data shown is live</div>
        {View ? <View perms={me.permissions} /> : null}
      </main>
    </div>
  );
}

function Login({ onDone }: { onDone: (m: Me) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const r = await api.post<{ token: string }>('/auth/admin/login', { email, password, totp });
      tokenStore.set(r.token);
      onDone(await api.get<Me>('/admin/me'));
    } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : 'Sign-in failed'); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-container p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 bg-white">
        <div className="flex items-center gap-2"><span className="rounded-md bg-primary px-2 py-1 font-bold text-accent">CR</span><h1 className="text-xl font-bold">ChaloRide Ops Console</h1></div>
        <Field label="Admin email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" /></Field>
        <Field label="Password"><input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></Field>
        <Field label="Authenticator code (2FA)"><input className="input tracking-[0.5em]" inputMode="numeric" pattern="\d{6}" maxLength={6} value={totp} onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))} required autoComplete="one-time-code" /></Field>
        {err ? <p className="text-sm text-danger">{err}</p> : null}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in to console'}</button>
        <p className="text-xs text-on-surface-variant">First admin? Run <code>pnpm admin:create</code> (see README).</p>
      </form>
    </div>
  );
}
