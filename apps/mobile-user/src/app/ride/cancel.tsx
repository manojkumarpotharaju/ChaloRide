import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { AppBar, Button, Card, errMsg, Loading, Option, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors } from '@chaloride/shared';
import { PASSENGER_CANCEL_REASONS } from '@chaloride/shared';
import { inr, km } from '@/lib/format';

/* 3.5 cancel ride — fee = admin setting (default 10 % of fare, max ₹100), never a fixed ₹25 (fix 2) */
export default function Cancel() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, api, config } = useApp();
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const p = usePoll(() => api.get<{ feeIfNoValidReasonPaise: number; graceSecondsLeft: number | null; driverAssigned: boolean; driverDistanceM: number | null }>(`/rides/${id}/cancel-preview`), 5000, [id]);
  const valid = reason ? (config?.cancelReasonsValid ?? []).includes(reason) : false;
  const fee = !p.data || valid ? 0 : p.data.feeIfNoValidReasonPaise;
  const confirm = async () => {
    if (!reason) return;
    setBusy(true);
    try { await api.post(`/rides/${id}/cancel`, { reason }); router.dismissTo('/(tabs)'); }
    catch (e) { Alert.alert(t('cancel.title'), errMsg(e)); } finally { setBusy(false); }
  };
  if (!p.data) return <Screen><AppBar title={t('cancel.title')} onBack={() => router.back()} /><Loading /></Screen>;
  return (
    <Screen footer={<><Button kind="primary" title={t('cancel.keep')} onPress={() => router.back()} />
      <Button kind="danger" title={fee > 0 ? t('cancel.confirmFee', { fee: inr(fee) }) : t('cancel.confirm')} disabled={!reason} loading={busy} onPress={confirm} /></>}>
      <AppBar title={t('cancel.title')} onBack={() => router.back()} />
      <Card style={{ backgroundColor: fee > 0 ? colors.dangerContainer : colors.successContainer }}>
        <T v="titleMd" color={fee > 0 ? colors.onDangerContainer : colors.onSuccessContainer}>{fee > 0 ? t('cancel.feeNotice', { fee: inr(fee) }) : t('cancel.freeNotice')}</T>
        {p.data.graceSecondsLeft ? <T color={colors.onSuccessContainer}>{t('cancel.graceLeft', { s: p.data.graceSecondsLeft })}</T> : null}
        {p.data.driverDistanceM ? <T v="labelMd">{t('cancel.driverTravelled', { km: km(p.data.driverDistanceM) })}</T> : null}
      </Card>
      <T v="titleMd">{t('cancel.why')}</T>
      {PASSENGER_CANCEL_REASONS.filter((r) => p.data!.driverAssigned || !r.startsWith('driver') && r !== 'vehicle_mismatch').map((r) => (
        <Option key={r} title={t(`cancel.r_${r}`)} selected={reason === r} onPress={() => setReason(r)} />
      ))}
      <T v="labelMd" color={colors.onSurfaceVariant}>{t('cancel.validReasonNote')}</T>
    </Screen>
  );
}
