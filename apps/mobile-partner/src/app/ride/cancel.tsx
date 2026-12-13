import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { AppBar, Button, errMsg, Option, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, DRIVER_CANCEL_REASONS } from '@chaloride/shared';
import { useDriver } from '@/lib/driver';

/* Driver cancel (new screen): the ride goes back to searching for the passenger. */
export default function DriverCancel() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, api } = useApp();
  const { refresh } = useDriver();
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Screen footer={<><Button title={t('cancel.keep')} onPress={() => router.back()} />
      <Button kind="danger" title={t('partner.cancelRide')} disabled={!reason} loading={busy} onPress={async () => {
        setBusy(true);
        try { await api.post(`/driver/rides/${id}/cancel`, { reason }); await refresh(); router.dismissTo('/(tabs)'); }
        catch (e) { Alert.alert('', errMsg(e)); } finally { setBusy(false); }
      }} /></>}>
      <AppBar title={t('partner.cancelRide')} onBack={() => router.back()} />
      <T v="titleMd">{t('partner.cancelWhy')}</T>
      {DRIVER_CANCEL_REASONS.map((r) => <Option key={r} title={t(`partner.r_${r}`)} selected={reason === r} onPress={() => setReason(r)} />)}
      <T v="labelMd" color={colors.onSurfaceVariant}>{t('partner.cancelWarning')}</T>
    </Screen>
  );
}
