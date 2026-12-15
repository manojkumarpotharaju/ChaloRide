import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import React, { useState } from 'react';
import { Alert, Modal, View } from 'react-native';
import { AppBar, Badge, Button, Card, errMsg, Icon, Input, T, useApp } from '@chaloride/app-kit';
import { colors, EXPIRING_DOCS, NUMBERED_DOCS, space, type DocType } from '@chaloride/shared';

type DocRow = { id: string; doc_type: string; status: string; number_masked: string | null; valid_until: string | null; rejection_reason: string | null };

/** One document row: take/choose a photo, add number + expiry where needed, upload (encrypted by the API). */
export function DocUpload({ docType, doc, onUploaded }: { docType: DocType; doc?: DocRow; onUploaded: () => void }) {
  const { t, api } = useApp();
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const needsNumber = (NUMBERED_DOCS as readonly string[]).includes(docType);
  const needsExpiry = (EXPIRING_DOCS as readonly string[]).includes(docType);
  const status = doc?.status ?? 'missing';
  const syntheticOnly = process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY === 'true';
  const tone = status === 'verified' ? 'success' : status === 'rejected' || status === 'expired' ? 'danger' : status === 'pending' ? 'accent' : 'neutral';

  const pick = async (camera: boolean) => {
    if (syntheticOnly) { Alert.alert(t('partner.docsTitle'), t('deployment.syntheticUploadsDisabled')); return; }
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = camera ? await ImagePicker.launchCameraAsync({ quality: 0.8 }) : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    try {
      const ctx = ImageManipulator.ImageManipulator.manipulate(res.assets[0].uri);
      ctx.resize({ width: 1280 });
      const img = await ctx.renderAsync();
      const out = await img.saveAsync({ compress: 0.6, format: ImageManipulator.SaveFormat.JPEG, base64: true });
      await api.post('/partner/documents', { docType, number: needsNumber ? number : undefined, validUntil: needsExpiry && validUntil ? validUntil : undefined, imageBase64: out.base64, mime: 'image/jpeg' });
      setOpen(false); setNumber(''); setValidUntil('');
      onUploaded();
    } catch (e) { Alert.alert(t(`partner.d_${docType}`), errMsg(e)); } finally { setBusy(false); }
  };
  const ready = (!needsNumber || number.trim().length >= 4) && (!needsExpiry || /^\d{4}-\d{2}-\d{2}$/.test(validUntil));

  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Icon name={status === 'verified' ? 'verified' : docType.startsWith('photo') || docType === 'profile_photo' ? 'add-a-photo' : 'description'} color={status === 'verified' ? colors.success : colors.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="titleMd">{t(`partner.d_${docType}`)}</T>
        <Badge tone={tone} label={t(`partner.s_${status}`)} />
        {doc?.number_masked ? <T v="labelMd" color={colors.onSurfaceVariant}>{doc.number_masked}</T> : null}
        {doc?.rejection_reason && (status === 'rejected') ? <T v="labelMd" color={colors.danger}>{doc.rejection_reason}</T> : null}
      </View>
      {syntheticOnly ? <T v="labelMd">{t('deployment.syntheticUploadsDisabled')}</T> : status !== 'verified' && status !== 'pending' ? <Button small kind={status === 'missing' ? 'primary' : 'outline'} title={status === 'missing' ? t('partner.upload') : t('partner.reupload')} onPress={() => setOpen(true)} />
        : status === 'verified' && needsExpiry ? <Button small kind="ghost" title={t('partner.reupload')} onPress={() => setOpen(true)} /> : null}
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 32, padding: space.page, gap: space.md }}>
          <AppBar title={t(`partner.d_${docType}`)} onBack={() => setOpen(false)} />
          {needsNumber ? <Input label={t('partner.number')} value={number} onChangeText={(x) => setNumber(x.toUpperCase())} autoCapitalize="characters" maxLength={30} /> : null}
          {needsExpiry ? <Input label={t('partner.validUntil')} value={validUntil} onChangeText={setValidUntil} placeholder="2027-06-30" maxLength={10} /> : null}
          <T v="labelMd" color={colors.onSurfaceVariant}>{t('partner.noAadhaar')}</T>
          <Button icon="photo-camera" title={t('partner.upload')} disabled={!ready} loading={busy} onPress={() => pick(true)} />
          <Button kind="outline" icon="photo-library" title={t('common.search')} disabled={!ready || busy} onPress={() => pick(false)} />
        </View>
      </Modal>
    </Card>
  );
}
