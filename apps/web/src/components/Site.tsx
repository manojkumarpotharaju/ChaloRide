import Link from 'next/link';
import { brand } from '@chaloride/shared';

export function Header() {
  return (
    <header className="sticky top-0 z-10 border-b border-outline-variant bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold"><span className="rounded-md bg-primary px-2 py-1 text-accent">C</span>{brand.appName}<span className="badge bg-accent-container text-on-accent-container">Beta</span></Link>
        <nav className="ml-auto flex items-center gap-5 text-sm font-semibold">
          <Link href="/#city">City rides</Link>
          <Link href="/#outstation">Outstation</Link>
          <Link href="/drive">Drive with us</Link>
          <Link href="/#invite" className="btn-primary">Join the beta</Link>
        </nav>
      </div>
    </header>
  );
}

/** Legal entity details appear only when configured in packages/shared/src/brand.ts (never sample data). */
export function Footer() {
  const le = brand.legalEntity;
  return (
    <footer className="mt-16 bg-primary text-white">
      <div className="mx-auto grid max-w-6xl gap-6 px-6 py-10 md:grid-cols-3">
        <div><b className="text-lg">{brand.appName}</b><p className="mt-2 text-sm text-primary-container">City and outstation rides, made in Hyderabad. Currently in closed beta.</p>
          {le.name ? <p className="mt-3 text-xs text-primary-container">{le.name}{le.address ? ` · ${le.address}` : ''}{le.gstin ? ` · GSTIN ${le.gstin}` : ''}</p> : null}</div>
        <div className="flex flex-col gap-2 text-sm">
          <Link href="/policies/privacy">Privacy Policy</Link><Link href="/policies/terms">Terms</Link>
          <Link href="/policies/refunds">Cancellations & Refunds</Link><Link href="/delete-account">Account Deletion</Link>
        </div>
        <div className="text-sm text-primary-container">In an emergency, call <a className="font-bold text-accent" href="tel:112">112</a>.{brand.supportEmail ? <><br />Support: {brand.supportEmail}</> : null}</div>
      </div>
    </footer>
  );
}

export function PolicyPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <div className="mb-6 rounded-[12px] border-2 border-dashed border-danger bg-danger-container p-4 text-sm font-semibold text-on-danger-container">
        DRAFT — PLACEHOLDER TEXT PENDING LEGAL REVIEW. This page is not the final policy. Our lawyer will supply the final text before public launch.
      </div>
      <h1 className="mb-4 text-3xl font-bold">{title}</h1>
      <div className="space-y-4 leading-7 text-on-surface-variant">{children}</div>
      <div className="mt-8 flex flex-wrap gap-3 text-sm"><a className="underline" href="/policies/privacy">Privacy</a><a className="underline" href="/policies/terms">Terms</a><a className="underline" href="/policies/refunds">Cancellations & Refunds</a><a className="underline" href="/delete-account">Delete your account</a></div>
    </main>
  );
}
