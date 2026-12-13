import { useFocusEffect } from 'expo-router';
import React, { useCallback } from 'react';
import { AppBar, Card, Empty, KV, Loading, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, formatDate } from '@chaloride/shared';
import { inr } from '@/lib/format';

/* 9.5 payouts — beta: passengers pay you directly; ChaloRide pays offer discounts by UPI. No "instant withdrawal" claim. */
export default function Payouts() {
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<{ items: Array<{ posted_at: string; memo: string; amount_paise: number }>; balancePaise: number }>('/driver/payouts'), 0);
  useFocusEffect(useCallback(() => { void q.refresh(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  if (!q.data) return <Screen><Loading /></Screen>;
  return (
    <Screen edges={['top']}>
      <AppBar title={t('partner.payoutsTitle')} />
      <Card style={{ backgroundColor: colors.primary }}>
        <T v="labelMd" color={colors.primaryContainer}>{t('partner.balance')}</T>
        <T v="displayLgMobile" color={colors.onPrimary}>{inr(q.data.balancePaise)}</T>
      </Card>
      <T color={colors.onSurfaceVariant}>{t('partner.payoutsBody')}</T>
      <T v="titleLg">{t('partner.history')}</T>
      {q.data.items.length === 0 ? <Empty icon="account-balance-wallet" title={t('partner.noPayouts')} /> : q.data.items.map((p, i) => (
        <Card key={i}><KV k={formatDate(p.posted_at, lang ?? 'en')} v={inr(Number(p.amount_paise))} bold /><T v="labelMd" color={colors.onSurfaceVariant}>{p.memo}</T></Card>
      ))}
    </Screen>
  );
}
