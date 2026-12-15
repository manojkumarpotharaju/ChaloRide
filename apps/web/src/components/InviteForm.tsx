'use client';
import { useState } from 'react';
import { ApiError, translate } from '@chaloride/shared';
import { api } from '@/lib/api';

export function InviteForm({ role = 'passenger' }: { role?: 'passenger' | 'partner' }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [roleWanted, setRole] = useState(role);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [err, setErr] = useState<string | null>(null);
  if (process.env.NEXT_PUBLIC_SYNTHETIC_DATA_ONLY === 'true')
    return <p className="card bg-warning-container text-on-warning-container">{translate('en', 'deployment.publicRequestsDisabled')}</p>;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setState('busy'); setErr(null);
    try { await api.post('/public/invite-request', { name, phone, roleWanted, note: note || undefined }); setState('done'); }
    catch (e2) { setErr(e2 instanceof ApiError ? e2.message : 'Could not send. Try again.'); setState('idle'); }
  };
  if (state === 'done') return <div className="card bg-success-container text-on-success-container"><b>Thanks! We received your request.</b><p className="text-sm">We invite testers in small groups and will message you on WhatsApp.</p></div>;
  return (
    <form onSubmit={submit} className="card space-y-3 bg-white">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1"><span className="label">Full name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></label>
        <label className="flex flex-col gap-1"><span className="label">Mobile number (+91)</span><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" /></label>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setRole('passenger')} className={roleWanted === 'passenger' ? 'btn-primary' : 'btn-outline'}>I want to ride</button>
        <button type="button" onClick={() => setRole('partner')} className={roleWanted === 'partner' ? 'btn-primary' : 'btn-outline'}>I want to drive</button>
      </div>
      <label className="flex flex-col gap-1"><span className="label">{roleWanted === 'partner' ? 'Vehicle (auto, cab…) — optional' : 'Area you travel in — optional'}</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
      {err ? <p className="text-sm text-danger">{err}</p> : null}
      <button className="btn-accent w-full" disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Request an invite'}</button>
    </form>
  );
}
