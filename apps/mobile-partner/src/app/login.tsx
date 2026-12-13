import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { OtpScreen, PhoneScreen } from '@chaloride/app-kit';
import type { OtpStartRes } from '@chaloride/shared';

/* 7.1 partner login — 6-digit OTP (fix 9); no "0% fee trial" claim (fix 6): the beta really charges 0 %. */
export default function Login() {
  const router = useRouter();
  const [challenge, setChallenge] = useState<(OtpStartRes & { phone: string }) | null>(null);
  if (!challenge) return <PhoneScreen app="partner" onCode={setChallenge} />;
  return <OtpScreen challenge={challenge} onBack={() => setChallenge(null)} onSignedIn={() => router.replace('/')} />;
}
