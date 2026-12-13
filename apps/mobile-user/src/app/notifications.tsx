import { useRouter } from 'expo-router';
import React from 'react';
import { NotificationsScreen } from '@chaloride/app-kit';

export default function Notifications() {
  const router = useRouter();
  return <NotificationsScreen onBack={() => router.back()} />;
}
