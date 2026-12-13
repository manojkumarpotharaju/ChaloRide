import { useRouter } from 'expo-router';
import React from 'react';
import { SupportListScreen } from '@chaloride/app-kit';

export default function SupportList() {
  const router = useRouter();
  return <SupportListScreen onBack={() => router.back()} onNew={() => router.push('/support/new')} onOpen={(id) => router.push(`/support/${id}`)} />;
}
