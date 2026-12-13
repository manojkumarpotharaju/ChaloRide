'use client';
import { useEffect, useState } from 'react';
import { API_URL, dt, tokenStore } from '@/lib/api';
import { run, useGet } from '@/lib/hooks';
import { api } from '@/lib/api';
import { Badge, Card, Empty, ErrorBox, Field, Loading, stateTone } from '@/components/ui';

interface QItem { user_id: string; partner_type: string; status: string; full_name: string; phone: string; registration_no: string | null; pending_docs: number; updated_at: string }
interface Doc { id: string; doc_type: string; status: string; number_masked: string | null; valid_until: string | null; rejection_reason: string | null; created_at: string; mime: string }
interface Detail { partner: Record<string, any>; vehicles: Array<Record<string, any>>; documents: Doc[]; requiredDocs: string[] }

const REASONS = ['Photo is blurry — please re-upload a clear photo', 'Document has expired', 'Name does not match the other documents', 'Number on the photo does not match the number entered', 'Wrong document uploaded'];

/* 11.3 KYC review split view — files are decrypted by the API on demand; every view is audit-logged */
export function Kyc(_: { perms: string[] }) {
  const q = useGet<{ items: QItem[] }>('/admin/kyc/queue', 30_000);
  const [sel, setSel] = useState<string | null>(null);
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  return (
    <div className="grid grid-cols-[320px_1fr] gap-4">
      <Card title={`Queue (${q.data.items.length})`}>
        {q.data.items.length === 0 ? <Empty text="Nothing to review" /> : q.data.items.map((i) => (
          <button key={i.user_id} onClick={() => setSel(i.user_id)} className={`mb-2 w-full rounded-[10px] border p-3 text-left ${sel === i.user_id ? 'border-primary bg-primary-container' : 'border-outline-variant'}`}>
            <div className="font-semibold">{i.full_name ?? '—'}</div>
            <div className="text-xs text-on-surface-variant">{i.partner_type} · {i.registration_no ?? 'no vehicle'} · {i.phone}</div>
            <div className="mt-1 flex gap-1"><Badge tone={stateTone(i.status)}>{i.status}</Badge>{i.pending_docs ? <Badge tone="accent">{i.pending_docs} pending</Badge> : null}</div>
          </button>
        ))}
      </Card>
      {sel ? <PartnerReview id={sel} onChanged={q.reload} /> : <Card><Empty text="Select a partner to review" /></Card>}
    </div>
  );
}

function DocImage({ id, mime }: { id: string; mime: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    fetch(`${API_URL}/admin/documents/${id}/file`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } })
      .then((r) => r.blob()).then((b) => { u = URL.createObjectURL(b); setUrl(u); }).catch(() => setUrl(null));
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [id]);
  if (!url) return <div className="flex h-48 items-center justify-center rounded-[10px] bg-surface-container text-xs">Loading file…</div>;
  return mime === 'application/pdf' ? <a className="btn-outline" href={url} target="_blank" rel="noreferrer">Open PDF</a> : <img src={url} alt="Document" className="max-h-80 w-full rounded-[10px] object-contain bg-surface-container" />;
}

export function PartnerReview({ id, onChanged }: { id: string; onChanged: () => void }) {
  const q = useGet<Detail>(`/admin/partners/${id}`);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [validUntil, setValidUntil] = useState<Record<string, string>>({});
  if (!q.data) return <Loading />;
  const { partner: p, vehicles, documents, requiredDocs } = q.data;
  const latest = new Map<string, Doc>();
  documents.forEach((d) => { if (!latest.has(d.doc_type)) latest.set(d.doc_type, d); });
  const review = (d: Doc, status: 'verified' | 'rejected') => run(() => api.post(`/admin/documents/${d.id}/review`, { status, reason: reason[d.id], validUntil: validUntil[d.id] || undefined }), () => { q.reload(); onChanged(); });
  const allVerified = requiredDocs.every((t) => latest.get(t)?.status === 'verified');
  return (
    <div className="space-y-4">
      <Card title={`${p.full_name ?? '—'} · ${p.partner_type ?? ''}`} actions={<>
        <button className="btn-success" disabled={!allVerified || p.status === 'approved'} onClick={() => run(() => api.post(`/admin/partners/${id}/approve`), () => { q.reload(); onChanged(); })}>Approve partner</button>
        <button className="btn-outline" onClick={() => { const note = prompt('What should the partner fix?'); if (note) void run(() => api.post(`/admin/partners/${id}/reject`, { note }), () => { q.reload(); onChanged(); }); }}>Ask for changes</button>
      </>}>
        <div className="grid grid-cols-2 gap-2 text-sm lg:grid-cols-4">
          <div><span className="label">Phone</span><div>{p.phone}</div></div>
          <div><span className="label">Status</span><div><Badge tone={stateTone(p.status)}>{p.status}</Badge></div></div>
          <div><span className="label">Vehicle</span><div>{vehicles[0] ? `${vehicles[0].make_model} · ${vehicles[0].registration_no} · ${vehicles[0].plate_type}` : '—'}</div></div>
          <div><span className="label">Gender on ID (women-only trips)</span>
            <select className="input" value={p.kyc_gender ?? ''} onChange={(e) => run(() => api.patch(`/admin/partners/${id}`, { kycGender: e.target.value || null }), q.reload)}>
              <option value="">Not set</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
            </select></div>
        </div>
        {!allVerified ? <p className="mt-2 text-xs text-on-surface-variant">Approve becomes available when every required document is verified.</p> : null}
      </Card>
      {requiredDocs.map((t) => {
        const d = latest.get(t);
        return (
          <Card key={t} title={<span>{t.replace(/_/g, ' ')} {d ? <Badge tone={stateTone(d.status)}>{d.status}</Badge> : <Badge tone="danger">missing</Badge>}</span>}>
            {d ? (
              <div className="grid grid-cols-[1fr_280px] gap-4">
                <DocImage id={d.id} mime={d.mime} />
                <div className="space-y-2 text-sm">
                  <div><span className="label">Number</span><div>{d.number_masked ?? '—'}</div></div>
                  <div><span className="label">Uploaded</span><div>{dt(d.created_at)}</div></div>
                  <Field label="Valid until (check against the photo)"><input className="input" type="date" defaultValue={d.valid_until ?? ''} onChange={(e) => setValidUntil({ ...validUntil, [d.id]: e.target.value })} /></Field>
                  <Field label="Rejection reason"><select className="input" value={reason[d.id] ?? ''} onChange={(e) => setReason({ ...reason, [d.id]: e.target.value })}><option value="">Choose if rejecting…</option>{REASONS.map((r) => <option key={r}>{r}</option>)}</select></Field>
                  <div className="flex gap-2">
                    <button className="btn-success flex-1" onClick={() => review(d, 'verified')}>Verify</button>
                    <button className="btn-danger flex-1" disabled={!reason[d.id]} onClick={() => review(d, 'rejected')}>Reject</button>
                  </div>
                  {d.rejection_reason ? <p className="text-xs text-danger">{d.rejection_reason}</p> : null}
                </div>
              </div>
            ) : <Empty text="Not uploaded yet" />}
          </Card>
        );
      })}
    </div>
  );
}
