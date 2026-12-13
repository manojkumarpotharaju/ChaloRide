import { useRouter } from 'expo-router';
import React from 'react';
import { LanguageScreen } from '@chaloride/app-kit';

export default function Language() {
  const router = useRouter();
  return <LanguageScreen onDone={() => router.replace('/')} />;
}
