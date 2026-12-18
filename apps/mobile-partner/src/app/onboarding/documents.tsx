import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { AppBar, Button, Card, errMsg, Loading, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, type DocType } from '@chaloride/shared';
import { DocUpload } from '@/components/DocUpload';
import { usePartner } from '@/lib/partner';

/* 7.3 documents + 7.4 vehicle photos. No DigiLocker yet (mock provider, Q-3); no "10 seconds" claim. */
export default function Documents() {
  const router = useRouter();
  const { t, api } = useApp();
  const { partner, refresh } = usePartner();
  const [busy, setBusy] = useState(false);
  if (!partner) return <Screen><Loading /></Screen>;
  const byType = new Map(partner.documents.map((d) => [d.doc_type, d]));
  const missing = partner.requiredDocs.filter((d) => !byType.has(d) || ['rejected', 'expired'].includes(byType.get(d)!.status));
  const submit = async () => {
    setBusy(true);
    try { await api.post('/partner/submit'); router.replace('/onboarding/status'); }
    catch (e) { Alert.alert(t('partner.docsTitle'), errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={partner.status === 'draft' || partner.status === 'action_required' ? <Button title={t('partner.submit')} disabled={missing.length > 0} loading={busy} onPress={submit} /> : <Button title={t('common.done')} onPress={() => router.replace('/')} />}>
      <AppBar title={t('partner.docsTitle')} onBack={() => router.replace(partner.status === 'draft' ? '/onboarding/vehicle' : '/')} right={<T v="labelMd" color={colors.onSurfaceVariant}>{t('onboarding.step', { a: 3, b: 3 })}</T>} />
      <T color={colors.onSurfaceVariant}>{t('partner.docsSubtitle')}</T>
      <Card style={{ backgroundColor: colors.successContainer }}><T v="labelMd" color={colors.onSuccessContainer}>{t('partner.noAadhaar')}</T></Card>
      {process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY === 'true' ? <Card><T v="labelMd" color={colors.onSurfaceVariant}>{t('deployment.syntheticUploadsDisabled')}</T></Card> : null}
      {partner.requiredDocs.map((d) => <DocUpload key={d} docType={d as DocType} doc={byType.get(d)} onUploaded={refresh} />)}
    </Screen>
  );
}
