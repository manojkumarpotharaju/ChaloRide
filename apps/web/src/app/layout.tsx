import type { Metadata } from 'next';
import './globals.css';
import { Footer, Header } from '@/components/Site';

export const metadata: Metadata = {
  title: 'ChaloRide — Hyderabad city & outstation rides (beta)',
  description: 'Book autos and cabs in Hyderabad and share intercity rides with verified drivers. Drivers keep 100% of the fare during the beta.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col"><Header />{children}<Footer /></body>
    </html>
  );
}
