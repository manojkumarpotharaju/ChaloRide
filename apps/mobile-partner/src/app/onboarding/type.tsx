import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { AppBar, Button, errMsg, Loading, Option, Screen, T, useApp } from '@chaloride/app-kit';
import { colors } from '@chaloride/shared';
import { usePartner } from '@/lib/partner';

const ICON = { bike: 'two-wheeler', auto: 'electric-rickshaw', commercial_cab: 'local-taxi', private_car: 'commute' } as const;

/* 7.2 partner type — bike only where admin enabled it (fix 10); private cars only if the flag is on; no earnings claims (fix 3) */
export default function PartnerType() {
  const router = useRouter();
  const { t, api } = useApp();
  const { partner } = usePartner();
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!partner) return <Screen><Loading /></Screen>;
  const choice = sel ?? partner.partnerType;
  const save = async () => {
    setBusy(true);
    try { await api.post('/partner/type', { partnerType: choice }); router.replace('/onboarding/vehicle'); }
    catch (e) { Alert.alert(t('partner.typeTitle'), errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button title={choice ? t('partner.continueAs', { type: t(`partner.${choice}`) }) : t('common.continue')} disabled={!choice} loading={busy} onPress={save} />}>
      <AppBar title={t('partner.typeTitle')} right={<T v="labelMd" color={colors.onSurfaceVariant}>{t('onboarding.step', { a: 1, b: 3 })}</T>} />
      <T color={colors.onSurfaceVariant}>{t('partner.typeSubtitle')}</T>
      {partner.availableTypes.map((pt) => (
        <Option key={pt} icon={ICON[pt as keyof typeof ICON]} title={t(`partner.${pt}`)} body={t(`partner.${pt}Desc`)} selected={choice === pt} onPress={() => setSel(pt)} />
      ))}
    </Screen>
  );
}
