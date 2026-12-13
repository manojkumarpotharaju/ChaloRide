import { useFocusEffect } from 'expo-router';
import React, { useCallback } from 'react';
import { View } from 'react-native';
import { AppBar, Card, Divider, ErrorView, KV, Loading, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, radius } from '@chaloride/shared';
import { usePartner } from '@/lib/partner';
import { inr } from '@/lib/format';

interface Day { day: string; trips: number; gross_paise: number; fee_paise: number; subsidy_paise: number; collected_paise: number }

/* 9.4 earnings — fee from settings (0 % in the beta). Private cars see "costs shared", not earnings (fix 3). */
export default function Earnings() {
  const { t, api } = useApp();
  const { partner } = usePartner();
  const q = usePoll(() => api.get<{ daily: Day[]; outstation: { collected_paise: number; seats_trips: number }; platformOwesYouPaise: number }>('/driver/earnings?days=7'), 0);
  useFocusEffect(useCallback(() => { void q.refresh(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  if (q.error) return <Screen><ErrorView error={q.error} onRetry={q.refresh} /></Screen>;
  if (!q.data) return <Screen><Loading /></Screen>;
  const d = q.data;
  const sum = (k: keyof Day) => d.daily.reduce((a, x) => a + Number(x[k]), 0);
  const gross = sum('gross_paise'), fee = sum('fee_paise'), subsidy = sum('subsidy_paise');
  const max = Math.max(1, ...d.daily.map((x) => x.gross_paise));
  const isPrivate = partner?.partnerType === 'private_car';
  return (
    <Screen edges={['top']}>
      <AppBar title={t('partner.earningsTitle')} />
      <Card style={{ backgroundColor: colors.primary }}>
        <T v="labelMd" color={colors.primaryContainer}>{isPrivate ? t('partner.costRecovered') : t('partner.net')} · {t('partner.thisWeek')}</T>
        <T v="displayLgMobile" color={colors.onPrimary}>{inr(isPrivate ? d.outstation.collected_paise : gross - fee + d.outstation.collected_paise)}</T>
        <T v="labelMd" color={colors.accent}>{t('partner.zeroFee')}</T>
      </Card>
      {!isPrivate ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: 8 }}>
            {d.daily.map((x) => (
              <View key={x.day} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <View style={{ width: '100%', height: Math.max(4, (x.gross_paise / max) * 96), backgroundColor: colors.accent, borderRadius: radius.sm }} />
                <T v="labelSm">{x.day.slice(8)}</T>
              </View>
            ))}
          </View>
          <KV k={t('partner.gross')} v={inr(gross)} />
          <KV k={t('partner.fee')} v={`−${inr(fee)}`} />
          <KV k={t('partner.offersPaid')} v={inr(subsidy)} color={colors.success} />
          <KV k={t('partner.outstationCollected')} v={inr(d.outstation.collected_paise)} />
          <Divider />
          <KV k={t('partner.net')} v={inr(gross - fee + d.outstation.collected_paise)} bold />
        </Card>
      ) : <Card><KV k={t('partner.costRecovered')} v={inr(d.outstation.collected_paise)} bold /></Card>}
      {d.platformOwesYouPaise > 0 ? <Card style={{ backgroundColor: colors.successContainer }}><T color={colors.onSuccessContainer}>{t('partner.owedToYou', { amount: inr(d.platformOwesYouPaise) })}</T></Card> : null}
    </Screen>
  );
}
