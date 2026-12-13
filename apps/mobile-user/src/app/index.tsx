import { Redirect } from 'expo-router';
import React from 'react';
import { Screen, Button, Empty, useApp } from '@chaloride/app-kit';
import Constants from 'expo-constants';

const older = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); }
  return false;
};

/** Entry gate: language → login → profile → home. */
export default function Index() {
  const { lang, token, me, config, t } = useApp();
  if (config && older(Constants.expoConfig?.version ?? '0.0.0', config.minAppVersion))
    return <Screen><Empty icon="system-update" title={t('states.updateTitle')} body={t('states.updateBody')} action={<Button title={t('common.retry')} kind="outline" />} /></Screen>;
  if (!lang) return <Redirect href="/language" />;
  if (!token) return <Redirect href="/login" />;
  if (me && !me.profileComplete) return <Redirect href="/profile-setup" />;
  return <Redirect href="/(tabs)" />;
}
