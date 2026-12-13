import { useRouter } from 'expo-router';
import React from 'react';
import { EditProfileScreen, useApp } from '@chaloride/app-kit';

export default function Name() {
  const router = useRouter();
  const { t } = useApp();
  return <EditProfileScreen title={t('onboarding.profileTitle')} onBack={() => router.replace('/login')} onSaved={() => router.replace('/')} />;
}
