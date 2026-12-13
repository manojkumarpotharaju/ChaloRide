import { PolicyPage } from '@/components/Site';

/* No fixed ₹25 fee and no refund-time promises (fix 2, fix 6): figures come from admin settings. */
export default function Refunds() {
  return (
    <PolicyPage title="Cancellations & Refunds">
      <p>[Placeholder] Cancelling before a driver is assigned is free. After a driver is assigned there is a short free window; after that a cancellation fee may apply. The fee is a percentage of the fare with a maximum amount, both set by ChaloRide and shown in the app before you confirm.</p>
      <p>[Placeholder] There is no fee when you cancel for a listed valid reason, such as the driver not moving towards you or the driver asking you to cancel.</p>
      <p>[Placeholder] During the beta, passengers pay drivers directly. Online payments and refunds will be described here when they are available.</p>
    </PolicyPage>
  );
}
