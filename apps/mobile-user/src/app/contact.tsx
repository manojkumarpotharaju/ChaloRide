import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert } from 'react-native';
import { AppBar, Button, errMsg, Input, Option, Screen, useApp } from '@chaloride/app-kit';

/* Add / edit trusted contact (new screen) */
export default function ContactEdit() {
  const p = useLocalSearchParams<{ id?: string; name?: string; phone?: string; relation?: string; mode?: string }>();
  const router = useRouter();
  const { t, api } = useApp();
  const [name, setName] = useState(p.name ?? '');
  const [phone, setPhone] = useState(p.phone ?? '');
  const [relation, setRelation] = useState(p.relation ?? '');
  const [mode, setMode] = useState<'auto_share' | 'sos_only'>(p.mode === 'auto_share' ? 'auto_share' : 'sos_only');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const body = { name, phone, relation: relation || undefined, mode };
      if (p.id) await api.put(`/me/contacts/${p.id}`, body); else await api.post('/me/contacts', body);
      router.back();
    } catch (e) { Alert.alert(t('safety.addContact'), errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<>
      <Button title={t('common.save')} disabled={name.trim().length < 1 || phone.replace(/\D/g, '').length < 10} loading={busy} onPress={save} />
      {p.id ? <Button kind="ghost" title={t('common.delete')} onPress={async () => { await api.del(`/me/contacts/${p.id}`); router.back(); }} /> : null}
    </>}>
      <AppBar title={t('safety.addContact')} onBack={() => router.back()} />
      <Input label={t('safety.contactName')} value={name} onChangeText={setName} maxLength={60} />
      <Input label={t('safety.contactPhone')} prefix="+91" keyboardType="phone-pad" value={phone} onChangeText={setPhone} maxLength={11} />
      <Input label={t('safety.relation')} value={relation} onChangeText={setRelation} maxLength={30} />
      <Option title={t('safety.autoShare')} selected={mode === 'auto_share'} onPress={() => setMode('auto_share')} icon="share-location" />
      <Option title={t('safety.sosOnly')} selected={mode === 'sos_only'} onPress={() => setMode('sos_only')} icon="sos" />
    </Screen>
  );
}
