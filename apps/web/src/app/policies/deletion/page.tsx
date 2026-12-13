import { PolicyPage } from '@/components/Site';

export default function Deletion() {
  return (
    <PolicyPage title="Account Deletion">
      <p>[Placeholder] You can delete your account in the app (Profile → Delete account) or <a className="underline" href="/delete-account">request deletion here</a>. Accounts are deleted 30 days after the request.</p>
      <p>[Placeholder] Records the law requires us to keep (for example, tax records) are retained with personal details removed, for the legally required period.</p>
    </PolicyPage>
  );
}
