import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { OtpScreen, PhoneScreen } from '@chaloride/app-kit';
import type { OtpStartRes } from '@chaloride/shared';

export default function Login() {
  const router = useRouter();
  const [challenge, setChallenge] = useState<(OtpStartRes & { phone: string }) | null>(null);
  if (!challenge) return <PhoneScreen app="user" onCode={setChallenge} />;
  return <OtpScreen challenge={challenge} onBack={() => setChallenge(null)} onSignedIn={(r) => router.replace(r.isNewUser ? '/profile-setup' : '/')} />;
}
