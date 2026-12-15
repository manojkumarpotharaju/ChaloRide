import type { Metadata } from 'next';
import { translate } from '@chaloride/shared';
import './globals.css';

export const metadata: Metadata = { title: 'ChaloRide Admin', robots: { index: false, follow: false } };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const syntheticOnly = process.env.NEXT_PUBLIC_SYNTHETIC_DATA_ONLY === 'true';
  return (
    <html lang="en">
      <body className="min-h-screen">
        {syntheticOnly ? <div role="alert" className="border-b border-danger bg-danger-container px-4 py-2 text-center text-sm font-bold text-on-danger-container">{translate('en', 'deployment.syntheticOnly')}</div> : null}
        {children}
      </body>
    </html>
  );
}
