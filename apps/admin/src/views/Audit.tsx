'use client';
import { dt } from '@/lib/api';
import { useGet } from '@/lib/hooks';
import { Card, ErrorBox, Loading } from '@/components/ui';

/* 12.5 immutable audit log */
export function Audit(_: { perms: string[] }) {
  const q = useGet<{ items: Array<{ id: number; actor_type: string; action: string; entity: string; entity_id: string | null; at: string; actor_name: string | null }> }>('/admin/audit');
  if (q.error) return <ErrorBox error={q.error} retry={q.reload} />;
  if (!q.data) return <Loading />;
  return (
    <Card title="Audit log (append-only)">
      <table className="tbl"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
        <tbody>{q.data.items.map((a) => <tr key={a.id}><td>{dt(a.at)}</td><td>{a.actor_name ?? a.actor_type}</td><td>{a.action}</td><td>{a.entity} {a.entity_id ? <span className="text-xs text-on-surface-variant">{a.entity_id.slice(0, 13)}</span> : null}</td></tr>)}</tbody></table>
    </Card>
  );
}
