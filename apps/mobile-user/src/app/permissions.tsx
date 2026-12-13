import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { AppBar, Button, Card, currentPosition, Icon, registerPush, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, space } from '@chaloride/shared';

/* 1.5 permissions */
export default function Permissions() {
  const router = useRouter();
  const { t, api } = useApp();
  const [busy, setBusy] = useState(false);
  const allow = async () => {
    setBusy(true);
    const pos = await currentPosition().catch(() => null);
    await api.post('/me/consents', { purpose: 'location', granted: !!pos }).catch(() => {});
    await registerPush(api);
    await api.post('/me/consents', { purpose: 'notifications', granted: true }).catch(() => {});
    setBusy(false);
    router.replace('/(tabs)');
  };
  const item = (icon: 'location-on' | 'notifications-active', title: string, body: string) => (
    <Card style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} /></View>
      <View style={{ flex: 1 }}><T v="titleMd">{title}</T><T color={colors.onSurfaceVariant}>{body}</T></View>
    </Card>
  );
  return (
    <Screen footer={<><Button title={t('onboarding.allow')} loading={busy} onPress={allow} /><Button kind="ghost" title={t('onboarding.setManually')} onPress={() => router.replace('/(tabs)')} /></>}>
      <AppBar title={t('onboarding.permissionsTitle')} right={<T v="labelMd" color={colors.onSurfaceVariant}>{t('onboarding.step', { a: 2, b: 2 })}</T>} />
      <T color={colors.onSurfaceVariant}>{t('onboarding.permissionsSubtitle')}</T>
      {item('location-on', t('onboarding.locationTitle'), t('onboarding.locationBody'))}
      {item('notifications-active', t('onboarding.notifTitle'), t('onboarding.notifBody'))}
    </Screen>
  );
}
