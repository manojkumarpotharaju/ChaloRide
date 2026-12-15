import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { OtpScreen, PhoneScreen, type LoginChallenge } from '@chaloride/app-kit';

/* 7.1 partner login — 6-digit OTP (fix 9); no "0% fee trial" claim (fix 6): the beta really charges 0 %. */
export default function Login() {
  const router = useRouter();
  const [challenge, setChallenge] = useState<LoginChallenge | null>(null);
  if (!challenge) return <PhoneScreen app="partner" onCode={setChallenge} />;
  return <OtpScreen challenge={challenge} onBack={() => setChallenge(null)} onSignedIn={() => router.replace('/')} />;
}
