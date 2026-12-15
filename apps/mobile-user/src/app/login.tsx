import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { OtpScreen, PhoneScreen, type LoginChallenge } from '@chaloride/app-kit';

export default function Login() {
  const router = useRouter();
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  if (!challenge) return <PhoneScreen app="user" onCode={setChallenge} />;
  return <OtpScreen challenge={challenge} onBack={() => setChallenge(null)} onSignedIn={(r) => router.replace(r.isNewUser ? '/profile-setup' : '/')} />;
}
