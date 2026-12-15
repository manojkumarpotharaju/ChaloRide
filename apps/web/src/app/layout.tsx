import type { Metadata } from 'next';
import { translate } from '@chaloride/shared';
import './globals.css';
import { Footer, Header } from '@/components/Site';

export const metadata: Metadata = {
  title: 'ChaloRide — Hyderabad city & outstation rides (beta)',
  description: 'Book autos and cabs in Hyderabad and share intercity rides with verified drivers. Drivers keep 100% of the fare during the beta.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const syntheticOnly = process.env.NEXT_PUBLIC_SYNTHETIC_DATA_ONLY === 'true';
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        {syntheticOnly ? <div role="alert" className="border-b border-danger bg-danger-container px-4 py-2 text-center text-sm font-bold text-on-danger-container">{translate('en', 'deployment.syntheticOnly')}</div> : null}
        <Header />{children}<Footer />
      </body>
    </html>
  );
}
