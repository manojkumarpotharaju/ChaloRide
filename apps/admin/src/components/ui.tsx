'use client';
import React from 'react';

export function Card({ title, children, actions, className = '' }: { title?: React.ReactNode; children: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <section className={`card ${className}`}>
      {title || actions ? <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-base font-semibold">{title}</h2><div className="flex gap-2">{actions}</div></div> : null}
      {children}
    </section>
  );
}

const TONES: Record<string, string> = {
  success: 'bg-success-container text-on-success-container', danger: 'bg-danger-container text-on-danger-container',
  accent: 'bg-accent-container text-on-accent-container', neutral: 'bg-surface-container text-on-surface-variant', primary: 'bg-primary-container text-primary',
};
export const Badge = ({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: keyof typeof TONES }) => <span className={`badge ${TONES[tone]}`}>{children}</span>;

export function stateTone(s: string): keyof typeof TONES {
  if (['COMPLETED', 'DROPPED', 'approved', 'verified', 'resolved', 'active', 'CONFIRMED'].includes(s)) return 'success';
  if (s.startsWith('CANCELLED') || ['NO_DRIVERS', 'rejected', 'blocked', 'expired', 'open', 'DECLINED', 'EXPIRED', 'NO_SHOW'].includes(s)) return 'danger';
  if (['SEARCHING', 'DRIVER_ASSIGNED', 'DRIVER_ARRIVED', 'IN_PROGRESS', 'submitted', 'pending', 'acknowledged', 'in_progress', 'REQUESTED', 'PUBLISHED'].includes(s)) return 'accent';
  return 'neutral';
}

export const Loading = () => <p className="p-6 text-on-surface-variant">Loading…</p>;
export const ErrorBox = ({ error, retry }: { error: string; retry?: () => void }) => (
  <div className="card border-danger bg-danger-container text-on-danger-container">{error} {retry ? <button className="btn-outline ml-2" onClick={retry}>Retry</button> : null}</div>
);
export const Empty = ({ text }: { text: string }) => <p className="p-6 text-center text-on-surface-variant">{text}</p>;

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1"><span className="label">{label}</span>{children}</label>;
}

export function Kpi({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: string; tone?: 'danger' }) {
  return (
    <div className={`card ${tone === 'danger' ? 'border-danger bg-danger-container' : ''}`}>
      <div className="label uppercase">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
      {sub ? <div className="text-xs text-on-surface-variant">{sub}</div> : null}
    </div>
  );
}
