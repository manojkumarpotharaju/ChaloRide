'use client';
import { useState } from 'react';
import { ApiError, translate } from '@chaloride/shared';
import { api } from '@/lib/api';

/* 10.5 account deletion request (web). The in-app option deletes directly. */
export default function DeleteAccount() {
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (process.env.NEXT_PUBLIC_SYNTHETIC_DATA_ONLY === 'true') {
    return (
      <main className="mx-auto max-w-xl space-y-4 px-6 py-12">
        <h1 className="text-3xl font-bold">Delete your ChaloRide account</h1>
        <p className="card bg-warning-container text-on-warning-container">{translate('en', 'deployment.publicRequestsDisabled')}</p>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-xl space-y-4 px-6 py-12">
      <h1 className="text-3xl font-bold">Delete your ChaloRide account</h1>
      <p className="text-on-surface-variant">The fastest way: open the ChaloRide app → Profile → Delete account. Your account is deleted after 30 days; signing in again before then cancels it. Trip and tax records are kept for the period the law requires, with personal details removed.</p>
      <p className="text-on-surface-variant">No access to the app? Send a request here and we will confirm it with you before deleting.</p>
      {msg ? <div className="card bg-success-container text-on-success-container">{msg}</div> : (
        <form className="card space-y-3 bg-white" onSubmit={async (e) => { e.preventDefault(); setErr(null); try { const r = await api.post<{ message: string }>('/public/deletion-request', { phone }); setMsg(r.message); } catch (e2) { setErr(e2 instanceof ApiError ? e2.message : 'Could not send'); } }}>
          <label className="flex flex-col gap-1"><span className="label">Registered mobile number</span><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" /></label>
          {err ? <p className="text-sm text-danger">{err}</p> : null}
          <button className="btn-danger w-full">Request deletion</button>
        </form>
      )}
    </main>
  );
}
