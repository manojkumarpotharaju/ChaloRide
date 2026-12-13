import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { View } from 'react-native';
import { AppBar, Badge, Button, Card, Empty, Loading, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, space } from '@chaloride/shared';
import { usePartner } from '@/lib/partner';

/* 7.5 verification status */
export default function Status() {
  const router = useRouter();
  const { t, config } = useApp();
  const { partner, refresh } = usePartner();
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  if (!partner) return <Screen><Loading /></Screen>;
  const problems = partner.documents.filter((d) => d.status === 'rejected' || d.status === 'expired');
  const ok = partner.documents.filter((d) => d.status === 'verified');
  return (
    <Screen footer={<>
      {partner.status === 'approved' ? <Button title={t('partner.goHome')} onPress={() => router.replace('/(tabs)')} /> : null}
      {problems.length || partner.status === 'action_required' ? <Button title={t('partner.fixDocs')} onPress={() => router.push('/onboarding/documents')} /> : null}
      <Button kind="ghost" title={t('common.retry')} onPress={refresh} />
    </>}>
      <AppBar title={t('partner.statusTitle')} right={<Button small kind="ghost" title={t('profile.help')} onPress={() => router.push('/support/new')} />} />
      <Empty icon={partner.status === 'approved' ? 'verified' : partner.status === 'submitted' ? 'pending-actions' : 'report-problem'}
        title={t(`partner.st_${partner.status}`)} body={partner.statusNote ?? (partner.status === 'submitted' ? t('partner.submittedBody') : partner.status === 'approved' ? t('partner.approvedBody') : undefined)} />
      {problems.map((d) => (
        <Card key={d.id} style={{ borderColor: colors.danger }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="titleMd">{t(`partner.d_${d.doc_type}`)}</T><Badge tone="danger" label={t(`partner.s_${d.status}`)} /></View>
          {d.rejection_reason ? <T color={colors.danger}>{d.rejection_reason}</T> : null}
          {d.valid_until && d.status === 'expired' ? <T color={colors.onSurfaceVariant}>{d.valid_until}</T> : null}
        </Card>
      ))}
      {ok.length ? <Card><T v="titleMd">{t('partner.s_verified')}</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>{ok.map((d) => <Badge key={d.id} tone="success" label={t(`partner.d_${d.doc_type}`)} />)}</View></Card> : null}
      {config?.support.phone ? <T v="labelMd" color={colors.onSurfaceVariant} center>{config.support.phone}</T> : null}
    </Screen>
  );
}
