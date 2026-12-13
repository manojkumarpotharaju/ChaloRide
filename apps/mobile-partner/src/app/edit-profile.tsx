import { useRouter } from 'expo-router';
import React from 'react';
import { EditProfileScreen } from '@chaloride/app-kit';

export default function EditProfile() {
  const router = useRouter();
  return <EditProfileScreen onBack={() => router.back()} onSaved={() => router.back()} />;
}
