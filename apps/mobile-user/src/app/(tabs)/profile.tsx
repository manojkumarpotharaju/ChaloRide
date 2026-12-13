import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, Linking, View } from 'react-native';
import { Badge, Card, Divider, Row, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, space } from '@chaloride/shared';

/* 6.1 profile & settings */
export default function Profile() {
  const router = useRouter();
  const { t, me, signOut, api, lang } = useApp();
  const web = process.env.EXPO_PUBLIC_WEB_URL;
  const del = () => Alert.alert(t('profile.deleteTitle'), t('profile.deleteBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: async () => { await api.post('/me/delete').catch(() => {}); await signOut(); router.replace('/'); } },
  ]);
  return (
    <Screen edges={['top']}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><T v="titleLg" color={colors.onPrimary}>{(me?.fullName ?? '?').split(' ').map((p) => p[0]).slice(0, 2).join('')}</T></View>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="titleLg">{me?.fullName}</T>
          <T color={colors.onSurfaceVariant}>{me?.phone} · {t('profile.rating', { r: (me?.rating ?? 5).toFixed(1) })}</T>
          {me?.foundingRiderNumber ? <Badge tone="accent" label={t('profile.foundingRider', { n: me.foundingRiderNumber })} /> : null}
        </View>
      </Card>
      <Card style={{ paddingVertical: 0 }}>
        <Row icon="edit" title={t('profile.edit')} onPress={() => router.push('/edit-profile')} /><Divider />
        <Row icon="shield" title={t('profile.safety')} onPress={() => router.push('/safety')} /><Divider />
        <Row icon="local-offer" title={t('profile.offers')} onPress={() => router.push('/offers')} /><Divider />
        <Row icon="notifications" title={t('profile.notifications')} onPress={() => router.push('/notifications')} /><Divider />
        <Row icon="help" title={t('profile.help')} onPress={() => router.push('/help')} /><Divider />
        <Row icon="rate-review" title={t('profile.feedback')} onPress={() => router.push({ pathname: '/support/new', params: { category: 'feedback' } })} /><Divider />
        <Row icon="translate" title={t('profile.language')} subtitle={t(`language.${lang ?? 'en'}`)} onPress={() => router.push('/language')} />
        {web ? <><Divider /><Row icon="policy" title={t('profile.policies')} onPress={() => Linking.openURL(`${web}/policies/privacy`)} /></> : null}
      </Card>
      <Card style={{ paddingVertical: 0 }}>
        <Row icon="logout" title={t('profile.logout')} onPress={async () => { await signOut(); router.replace('/'); }} /><Divider />
        <Row icon="delete-forever" title={t('profile.deleteAccount')} danger onPress={del} />
      </Card>
      <T v="labelSm" color={colors.onSurfaceVariant} center>{t('profile.version', { v: Constants.expoConfig?.version ?? '' })} · {t('common.beta')}</T>
    </Screen>
  );
}
