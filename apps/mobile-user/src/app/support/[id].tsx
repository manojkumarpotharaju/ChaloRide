import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { SupportThreadScreen } from '@chaloride/app-kit';

export default function SupportThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return <SupportThreadScreen id={id} onBack={() => router.back()} />;
}
