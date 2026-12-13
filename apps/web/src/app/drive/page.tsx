import { InviteForm } from '@/components/InviteForm';

/* 10.4 drive with us — only true statements (fix 6). Private car owners: cost sharing only, no earnings or commission claims (fix 3). */
export default function Drive() {
  return (
    <main className="mx-auto max-w-6xl px-6 py-12">
      <span className="badge bg-accent-container text-on-accent-container">CHALORIDE PARTNER · HYDERABAD BETA</span>
      <h1 className="mt-3 text-4xl font-bold">Drive with ChaloRide</h1>
      <p className="mt-3 max-w-2xl text-lg text-on-surface-variant">For auto drivers and commercial (yellow-plate) cab drivers in Hyderabad.</p>
      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {[
          ['0% platform fee in the beta', 'During the closed beta ChaloRide takes no commission. Passengers pay you the full fare directly, in cash or by UPI.'],
          ['No joining fee', 'Sign up with your mobile number and upload your documents in the app. Our team reviews them by hand.'],
          ['Founding partner badge', 'The first partners we approve get a founding partner badge shown to passengers.'],
        ].map(([t, b]) => <div key={t} className="card"><h3 className="mb-2 text-lg font-bold">{t}</h3><p className="text-on-surface-variant">{b}</p></div>)}
      </div>
      <div className="mt-6 card">
        <h3 className="text-lg font-bold">Private car owners</h3>
        <p className="mt-1 text-on-surface-variant">If private (white-plate) car sharing opens in your area, it will be for sharing fuel and toll costs on intercity trips only — not for earning. It is not open during the beta.</p>
      </div>
      <h2 className="mt-10 text-2xl font-bold">What you need</h2>
      <ul className="mt-2 list-disc space-y-1 pl-6 text-on-surface-variant">
        <li>Driving licence, PAN card, vehicle RC and insurance</li>
        <li>Permit for autos and commercial cabs</li>
        <li>Clear photos of your vehicle with the number plate</li>
        <li>We never ask for your Aadhaar number or card.</li>
      </ul>
      <div className="mt-10 grid gap-8 md:grid-cols-2">
        <div><h2 className="text-2xl font-bold">Register your interest</h2><p className="mt-2 text-on-surface-variant">We onboard drivers in small batches during the beta and will contact you on WhatsApp.</p></div>
        <InviteForm role="partner" />
      </div>
    </main>
  );
}
