import Link from 'next/link';
import { InviteForm } from '@/components/InviteForm';

/* 10.1 landing. Claims limited to what is true today (fix 6). Hero art is a local SVG (fix 12). */
export default function Home() {
  const android = process.env.NEXT_PUBLIC_ANDROID_APP_URL;
  return (
    <main>
      <section className="bg-surface-container">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-16 md:grid-cols-2">
          <div className="space-y-5">
            <span className="badge bg-accent-container text-on-accent-container">HYDERABAD · CLOSED BETA</span>
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">Chalo! Autos, cabs and intercity seats — fair and simple.</h1>
            <p className="text-lg text-on-surface-variant">Upfront fares, no surge pricing during the beta, and a 4-digit PIN on every ride. Pay your driver directly by cash or UPI.</p>
            <div className="flex flex-wrap gap-3">
              <a href="#invite" className="btn-accent">Request an invite</a>
              {android ? <a href={android} className="btn-outline">Get the Android app</a> : null}
              <Link href="/drive" className="btn-outline">Drive with us</Link>
            </div>
          </div>
          <img src="/hero.svg" alt="An auto and a cab on a Hyderabad road" className="w-full" />
        </div>
      </section>
      <section id="city" className="mx-auto grid max-w-6xl gap-4 px-6 py-14 md:grid-cols-3">
        {[
          ['Upfront fares', 'See the full fare before you book — including how much goes to the driver. During the beta, ChaloRide takes 0%.'],
          ['Safety built in', 'Start PIN, live trip sharing with family, SOS with a one-tap “Call 112”, and phone numbers kept private.'],
          ['Your language', 'Use the app in English, తెలుగు or हिन्दी.'],
        ].map(([t, b]) => <div key={t} className="card"><h3 className="mb-2 text-lg font-bold">{t}</h3><p className="text-on-surface-variant">{b}</p></div>)}
      </section>
      <section id="outstation" className="bg-primary text-white">
        <div className="mx-auto max-w-6xl px-6 py-14">
          <h2 className="text-3xl font-bold">Outstation ride-sharing</h2>
          <p className="mt-3 max-w-2xl text-primary-container">Verified drivers publish intercity trips with stops along the way. Book a seat from any stop to any later stop, and pay the driver directly. Women-only trips are available.</p>
        </div>
      </section>
      <section id="invite" className="mx-auto grid max-w-6xl gap-8 px-6 py-14 md:grid-cols-2">
        <div><h2 className="text-3xl font-bold">Join the beta</h2><p className="mt-3 text-on-surface-variant">We are testing with friends, family and a small group of drivers in Hyderabad. Leave your number and we will invite you as we add people. Your feedback shapes the app.</p></div>
        <InviteForm />
      </section>
    </main>
  );
}
