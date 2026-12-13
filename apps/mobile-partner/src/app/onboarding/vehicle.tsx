import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { AppBar, Button, Chip, errMsg, Input, Loading, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, space } from '@chaloride/shared';
import { usePartner } from '@/lib/partner';

const CLASSES: Record<string, string[]> = { bike: ['two_wheeler'], auto: ['three_wheeler'], commercial_cab: ['hatchback', 'sedan', 'suv'], private_car: ['hatchback', 'sedan', 'suv'] };
const SEATS: Record<string, number> = { two_wheeler: 2, three_wheeler: 4, hatchback: 5, sedan: 5, suv: 7 };

/* 7.4 vehicle details (photos are uploaded on the documents screen) */
export default function Vehicle() {
  const router = useRouter();
  const { t, api } = useApp();
  const { partner } = usePartner();
  const v = partner?.vehicle;
  const [reg, setReg] = useState(v?.registration_no ?? '');
  const [cls, setCls] = useState<string | null>(v?.vehicle_class ?? null);
  const [model, setModel] = useState(v?.make_model ?? '');
  const [fuel, setFuel] = useState(v?.fuel ?? 'cng');
  const [year, setYear] = useState(v ? String(v.year) : '');
  const [color, setColor] = useState(v?.color ?? '');
  const [busy, setBusy] = useState(false);
  if (!partner?.partnerType) return <Screen><Loading /></Screen>;
  const classes = CLASSES[partner.partnerType] ?? [];
  const vc = cls ?? (classes.length === 1 ? classes[0]! : null);
  const save = async () => {
    setBusy(true);
    try {
      await api.post('/partner/vehicle', { registrationNo: reg, vehicleClass: vc, makeModel: model, fuel, year: Number(year), color: color || undefined, seats: SEATS[vc!] ?? 4 });
      router.replace('/onboarding/documents');
    } catch (e) { Alert.alert(t('partner.vehicleTitle'), errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button title={t('common.continue')} disabled={!vc || reg.length < 6 || model.length < 2 || !/^\d{4}$/.test(year)} loading={busy} onPress={save} />}>
      <AppBar title={t('partner.vehicleTitle')} onBack={() => router.replace('/onboarding/type')} right={<T v="labelMd" color={colors.onSurfaceVariant}>{t('onboarding.step', { a: 2, b: 3 })}</T>} />
      <Input label={t('partner.regNo')} value={reg} onChangeText={(x) => setReg(x.toUpperCase())} autoCapitalize="characters" placeholder="TS 09 AB 1234" maxLength={15} />
      {classes.length > 1 ? (
        <>
          <T v="labelMd" color={colors.onSurfaceVariant}>{t('partner.vehicleClass')}</T>
          <View style={{ flexDirection: 'row', gap: space.sm }}>{classes.map((c) => <Chip key={c} label={t(`partner.${c}`)} active={vc === c} onPress={() => setCls(c)} />)}</View>
        </>
      ) : null}
      <Input label={t('partner.makeModel')} value={model} onChangeText={setModel} maxLength={60} />
      <T v="labelMd" color={colors.onSurfaceVariant}>{t('partner.fuel')}</T>
      <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>{['petrol', 'diesel', 'cng', 'electric', 'hybrid'].map((f) => <Chip key={f} label={t(`partner.${f}`)} active={fuel === f} onPress={() => setFuel(f)} />)}</View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={{ flex: 1 }}><Input label={t('partner.year')} value={year} onChangeText={setYear} keyboardType="number-pad" maxLength={4} /></View>
        <View style={{ flex: 1 }}><Input label={`${t('partner.color')} (${t('common.optional')})`} value={color} onChangeText={setColor} maxLength={30} /></View>
      </View>
    </Screen>
  );
}
