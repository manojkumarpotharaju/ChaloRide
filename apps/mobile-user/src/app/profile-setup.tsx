import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { AppBar, Button, Chip, errMsg, Input, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, space } from '@chaloride/shared';

/* 1.4 profile setup: the emergency contact becomes the first trusted contact. */
export default function ProfileSetup() {
  const router = useRouter();
  const { t, api, refreshMe, me } = useApp();
  const [name, setName] = useState(me?.fullName ?? '');
  const [gender, setGender] = useState<'female' | 'male' | 'other' | null>(me?.gender ?? null);
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api.patch('/me', { fullName: name.trim(), gender });
      if (contact.trim()) await api.post('/me/contacts', { name: t('onboarding.emergencyContact'), phone: contact, mode: 'sos_only' }).catch(() => {});
      await refreshMe();
      router.replace('/permissions');
    } catch (e) { Alert.alert(t('onboarding.profileTitle'), errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button title={t('onboarding.saveContinue')} disabled={name.trim().length < 2} loading={busy} onPress={save} />}>
      <AppBar title={t('onboarding.profileTitle')} right={<T v="labelMd" color={colors.onSurfaceVariant}>{t('onboarding.step', { a: 1, b: 2 })}</T>} />
      <T color={colors.onSurfaceVariant}>{t('onboarding.profileSubtitle')}</T>
      <Input label={t('onboarding.fullName')} value={name} onChangeText={setName} placeholder={t('onboarding.fullNamePlaceholder')} autoFocus maxLength={80} />
      <T v="labelMd" color={colors.onSurfaceVariant}>{t('onboarding.gender')}</T>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {(['female', 'male', 'other'] as const).map((g) => <Chip key={g} label={t(`onboarding.${g}`)} active={gender === g} onPress={() => setGender(g)} />)}
      </View>
      <T v="labelMd" color={colors.onSurfaceVariant}>{t('onboarding.genderHint')}</T>
      <Input label={`${t('onboarding.emergencyContact')} (${t('common.optional')})`} prefix="+91" keyboardType="phone-pad" value={contact} onChangeText={setContact} hint={t('onboarding.emergencyHint')} maxLength={11} />
    </Screen>
  );
}
