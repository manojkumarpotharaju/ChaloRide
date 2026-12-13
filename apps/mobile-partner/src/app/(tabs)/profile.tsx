import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, View } from 'react-native';
import { Badge, Card, Divider, Row, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, space } from '@chaloride/shared';
import { formatPlate } from '@chaloride/core';
import { usePartner } from '@/lib/partner';

/* Partner profile & settings (new screen; fix 11 Profile tab) */
export default function PartnerProfile() {
  const router = useRouter();
  const { t, me, signOut, api, lang } = useApp();
  const { partner } = usePartner();
  const del = () => Alert.alert(t('profile.deleteTitle'), t('profile.deleteBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('common.delete'), style: 'destructive', onPress: async () => { await api.post('/me/delete').catch(() => {}); await signOut(); router.replace('/'); } },
  ]);
  return (
    <Screen edges={['top']}>
      <Card style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><T v="titleLg" color={colors.onPrimary}>{(me?.fullName ?? '?').slice(0, 1)}</T></View>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="titleLg">{me?.fullName}</T>
          <T color={colors.onSurfaceVariant}>{me?.phone} · ★ {(me?.rating ?? 5).toFixed(1)}</T>
          {partner?.partnerType ? <Badge tone="primary" label={t(`partner.${partner.partnerType}`)} /> : null}
        </View>
      </Card>
      {partner?.vehicle ? <Card><T v="titleMd">{t('partner.vehicle')}</T><T>{partner.vehicle.make_model} · {formatPlate(partner.vehicle.registration_no)}</T></Card> : null}
      <Card style={{ paddingVertical: 0 }}>
        <Row icon="description" title={t('partner.documents')} onPress={() => router.push('/onboarding/documents')} /><Divider />
        <Row icon="verified-user" title={t('partner.statusTitle')} onPress={() => router.push('/onboarding/status')} /><Divider />
        <Row icon="edit" title={t('profile.edit')} onPress={() => router.push('/edit-profile')} /><Divider />
        <Row icon="notifications" title={t('profile.notifications')} onPress={() => router.push('/notifications')} /><Divider />
        <Row icon="support-agent" title={t('partner.support')} onPress={() => router.push('/support')} /><Divider />
        <Row icon="rate-review" title={t('profile.feedback')} onPress={() => router.push({ pathname: '/support/new', params: { category: 'feedback' } })} /><Divider />
        <Row icon="translate" title={t('profile.language')} subtitle={t(`language.${lang ?? 'en'}`)} onPress={() => router.push('/language')} />
      </Card>
      <Card style={{ paddingVertical: 0 }}>
        <Row icon="logout" title={t('profile.logout')} onPress={async () => { await signOut(); router.replace('/'); }} /><Divider />
        <Row icon="delete-forever" title={t('profile.deleteAccount')} danger onPress={del} />
      </Card>
      <T v="labelSm" color={colors.onSurfaceVariant} center>{t('profile.version', { v: Constants.expoConfig?.version ?? '' })} · {t('common.beta')}</T>
    </Screen>
  );
}
