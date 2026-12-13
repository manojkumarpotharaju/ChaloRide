import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { AppBar, Button, Card, errMsg, Icon, Input, Row, Screen, Stepper, T, Toggle, useApp } from '@chaloride/app-kit';
import { colors, space, type PlaceAddr } from '@chaloride/shared';
import { PlacePicker } from '@/components/PlacePicker';
import { usePartner } from '@/lib/partner';

type Stop = PlaceAddr & { name: string };

/* 9.1 publish outstation trip — price checked against commercial limits or the cost-sharing cap */
export default function Publish() {
  const router = useRouter();
  const { t, api } = useApp();
  const { partner } = usePartner();
  const [stops, setStops] = useState<Array<Stop | null>>([null, null]);
  const [picker, setPicker] = useState<number | null>(null);
  const [when, setWhen] = useState('');
  const [seats, setSeats] = useState(3);
  const [price, setPrice] = useState('');
  const [tolls, setTolls] = useState('');
  const [instant, setInstant] = useState(false);
  const [womenOnly, setWomenOnly] = useState(false);
  const [range, setRange] = useState<{ mode: string; minPaise: number; maxPaise: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const filled = stops.filter((s): s is Stop => !!s);
  const ready = filled.length === stops.length && filled.length >= 2;
  const departureIso = () => { const m = /^(\d{4}-\d{2}-\d{2})\s+(\d{2}):(\d{2})$/.exec(when.trim()); return m ? new Date(`${m[1]}T${m[2]}:${m[3]}:00+05:30`).toISOString() : null; };
  const check = async () => {
    try { setRange(await api.post('/outstation/trips/price-preview', { stops: filled, seats, tollsPaise: Math.round(Number(tolls || 0) * 100) })); }
    catch (e) { Alert.alert(t('partner.checkPrice'), errMsg(e)); }
  };
  const publish = async () => {
    const dep = departureIso();
    if (!dep) { Alert.alert(t('partner.departure')); return; }
    setBusy(true);
    try {
      await api.post('/outstation/trips', { stops: filled, departureAt: dep, seats, pricePerSeatPaise: Math.round(Number(price) * 100), tollsPaise: Math.round(Number(tolls || 0) * 100), instantBook: instant, womenOnly });
      router.replace('/(tabs)/outstation');
    } catch (e) { Alert.alert(t('partner.publishTitle'), errMsg(e)); } finally { setBusy(false); }
  };
  const isPrivate = partner?.partnerType === 'private_car';
  return (
    <Screen footer={<Button title={t('partner.publish')} disabled={!ready || !price || !departureIso()} loading={busy} onPress={publish} />}>
      <AppBar title={t('partner.publishTitle')} onBack={() => router.back()} />
      <Card style={{ paddingVertical: 0 }}>
        {stops.map((s, i) => (
          <Row key={i} icon={i === 0 ? 'trip-origin' : i === stops.length - 1 ? 'location-on' : 'more-vert'}
            title={s?.name ?? (i === 0 ? t('partner.origin') : i === stops.length - 1 ? t('partner.destination') : t('partner.stopover', { n: i }))}
            subtitle={s?.address} onPress={() => setPicker(i)}
            right={i > 0 && i < stops.length - 1 ? <Icon name="close" color={colors.danger} /> : undefined} />
        ))}
      </Card>
      {stops.length < 8 ? <Button small kind="outline" icon="add" title={t('partner.addStop')} onPress={() => setStops((x) => [...x.slice(0, -1), null, x[x.length - 1]!])} /> : null}
      {stops.length > 2 ? <Button small kind="ghost" title={`${t('common.delete')} ${t('partner.stopover', { n: stops.length - 2 })}`} onPress={() => setStops((x) => [...x.slice(0, -2), x[x.length - 1]!])} /> : null}
      <Input label={t('partner.departure')} value={when} onChangeText={setWhen} placeholder="2027-01-15 06:30" maxLength={16} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><T v="titleMd">{t('partner.seatsOffered')}</T><Stepper value={seats} onChange={setSeats} max={Math.max(1, (partner?.vehicle?.seats ?? 5) - 1)} /></View>
      <Input label={t('partner.tolls')} value={tolls} onChangeText={setTolls} keyboardType="number-pad" maxLength={5} />
      <Button kind="outline" title={t('partner.checkPrice')} disabled={!ready} onPress={check} />
      {range ? <T v="titleMd" color={colors.primary}>{range.mode === 'cost_share' ? t('partner.allowedMax', { max: range.maxPaise / 100 }) : t('partner.allowedRange', { min: range.minPaise / 100, max: range.maxPaise / 100 })}</T> : null}
      <Input label={t('partner.pricePerSeat')} value={price} onChangeText={setPrice} keyboardType="number-pad" maxLength={5} prefix="₹" />
      <Toggle label={t('partner.instantBook')} body={t('partner.instantBookBody')} value={instant} onChange={setInstant} />
      {partner?.kycGender === 'female' ? <Toggle label={t('partner.womenOnly')} value={womenOnly} onChange={setWomenOnly} /> : null}
      {isPrivate ? <T v="labelMd" color={colors.onSurfaceVariant}>{t('partner.private_carDesc')}</T> : null}
      <PlacePicker visible={picker !== null} title={picker === 0 ? t('partner.origin') : t('partner.destination')} onClose={() => setPicker(null)}
        onPick={(p) => { setStops((x) => x.map((s, i) => (i === picker ? p : s))); setPicker(null); setRange(null); }} />
      <View style={{ height: space.lg }} />
    </Screen>
  );
}
