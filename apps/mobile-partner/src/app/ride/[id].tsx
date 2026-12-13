import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { AppBar, Badge, Button, Card, Chip, DigitBoxes, Empty, ErrorView, errMsg, Input, Keypad, Loading, Map, OfflineBanner, Screen, SosButton, Stars, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, PASSENGER_RATING_TAGS, radius, space, type RideView } from '@chaloride/shared';
import { haversineM } from '@chaloride/core';
import { useDriver } from '@/lib/driver';
import { inr, km } from '@/lib/format';

const openMaps = (p: { lat: number; lng: number }) => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`);

/* 8.3 navigate to pickup · 8.4 start PIN · 8.5 trip in progress · trip summary & rate passenger (new) */
export default function DriverRide() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, api } = useApp();
  const { refresh: refreshDriver } = useDriver();
  const q = usePoll(() => api.get<RideView>(`/driver/rides/${id}`), 3000, [id]);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [early, setEarly] = useState<string | null>(null);
  const [stars, setStars] = useState(5);
  const [tags, setTags] = useState<string[]>([]);
  const r = q.data;
  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    try { await api.post(`/driver/rides/${id}/${path}`, body); await q.refresh(); await refreshDriver(); return true; }
    catch (e) { Alert.alert('', errMsg(e)); return false; } finally { setBusy(false); }
  };
  const home = () => router.dismissTo('/(tabs)');
  if (!r) return <Screen><AppBar title="" onBack={home} />{q.error ? <ErrorView error={q.error} onRetry={q.refresh} /> : <Loading />}</Screen>;
  const name = r.passenger?.name ?? '';

  if (r.state === 'DRIVER_ARRIVED') {
    return (
      <Screen footer={<><Button title={t('partner.startTrip')} disabled={pin.length !== 4} loading={busy} onPress={async () => { if (!(await act('start', { pin }))) setPin(''); }} />
        <Button kind="ghost" title={t('partner.cancelRide')} onPress={() => router.push({ pathname: '/ride/cancel', params: { id } })} /></>}>
        <AppBar title={t('partner.enterPin')} onBack={home} />
        <T v="titleLg" center>{t('partner.askPin', { name })}</T>
        <DigitBoxes length={4} value={pin} onChange={setPin} autoFocus={false} />
        <Keypad value={pin} onChange={setPin} />
      </Screen>
    );
  }

  if (r.state === 'COMPLETED') {
    return (
      <Screen footer={<Button title={r.rated ? t('common.done') : t('rate.submit')} loading={busy} onPress={async () => { if (!r.rated) await act('rate', { stars, tags }); home(); }} />}>
        <AppBar title={t('partner.summary')} onBack={home} />
        <Card style={{ alignItems: 'center', backgroundColor: colors.successContainer }}>
          <T v="labelMd" color={colors.onSuccessContainer}>{r.paymentMode === 'direct' ? t('partner.collect') : t('common.paid')}</T>
          <T v="displayLgMobile" color={colors.onSuccessContainer}>{inr(r.totalPaise)}</T>
          <T v="labelMd" color={colors.onSuccessContainer}>{t('partner.youGet', { amount: inr(r.fare.driverSharePaise) })}{r.fare.couponDiscountPaise > 0 ? ` · ${t('partner.owedToYou', { amount: inr(r.fare.couponDiscountPaise) })}` : ''}</T>
        </Card>
        {!r.rated ? (
          <>
            <T v="titleLg" center>{t('partner.ratePassenger', { name })}</T>
            <Stars value={stars} onChange={setStars} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {PASSENGER_RATING_TAGS.map((tg) => <Chip key={tg} label={t(`rate.t_${tg}`)} active={tags.includes(tg)} onPress={() => setTags((x) => (x.includes(tg) ? x.filter((y) => y !== tg) : [...x, tg]))} />)}
            </View>
          </>
        ) : null}
      </Screen>
    );
  }

  if (!['DRIVER_ASSIGNED', 'IN_PROGRESS'].includes(r.state)) {
    return <Screen footer={<Button title={t('common.done')} onPress={home} />}><Empty icon="cancel" title={t('ride.cancelled')} body={t('ride.cancelledBody')} /></Screen>;
  }

  const inTrip = r.state === 'IN_PROGRESS';
  const target = inTrip ? r.drop : r.pickup;
  const dist = r.driverLocation ? haversineM(r.driverLocation, target) : null;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Map style={{ flex: 1 }} polyline={inTrip ? r.polyline : null}
        markers={[{ id: 't', kind: inTrip ? 'drop' : 'pickup', lat: target.lat, lng: target.lng }, ...(r.driverLocation ? [{ id: 'me', kind: 'driver' as const, lat: r.driverLocation.lat, lng: r.driverLocation.lng, heading: r.driverLocation.heading }] : [])]} />
      <View style={{ position: 'absolute', top: 40, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' }}>
        <Button small kind="outline" icon="arrow-back" title="" onPress={home} />
        {inTrip ? <SosButton rideId={r.id} /> : null}
      </View>
      <View style={{ padding: space.page, gap: space.sm, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, marginTop: -16, backgroundColor: colors.background }}>
        <OfflineBanner error={q.error} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T v="headlineMd" style={{ flex: 1 }}>{inTrip ? t('partner.tripActive') : t('partner.toPickup')}</T>
          {dist !== null ? <Badge tone="primary" label={km(dist)} /> : null}
        </View>
        <T v="titleMd">{inTrip ? t('partner.dropAt', { place: r.drop.address }) : `${name} · ${r.pickup.address}`}</T>
        {r.paymentMode === 'direct' ? (
          <Card style={{ backgroundColor: colors.accentContainer, borderColor: colors.accent }}>
            <T v="labelMd" color={colors.onAccentContainer}>{t('partner.collect')}</T>
            <T v="headlineMd" color={colors.onAccentContainer}>{inr(r.totalPaise)}</T>
          </Card>
        ) : null}
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button style={{ flex: 1 }} kind="outline" icon="navigation" title={t('partner.navigate')} onPress={() => openMaps(target)} />
          <Button style={{ flex: 1 }} kind="outline" icon="chat" title={t('common.chat')} onPress={() => router.push({ pathname: '/chat', params: { kind: 'ride', id: r.id, title: name } })} />
        </View>
        {inTrip ? (
          early === null ? (
            <Button kind="success" icon="flag" title={t('partner.complete')} loading={busy} onPress={async () => {
              setBusy(true);
              try { await api.post(`/driver/rides/${id}/complete`, {}); await q.refresh(); await refreshDriver(); }
              catch (e) { if ((e as { code?: string }).code === 'NOT_AT_DROP') setEarly(''); else Alert.alert('', errMsg(e)); } finally { setBusy(false); }
            }} />
          ) : (
            <Card>
              <Input label={t('partner.earlyReason')} value={early} onChangeText={setEarly} maxLength={200} />
              <Button kind="danger" title={t('partner.completeEarly')} disabled={early.trim().length < 3} loading={busy} onPress={() => act('complete', { earlyReason: early })} />
            </Card>
          )
        ) : (
          <>
            <Button kind="success" icon="where-to-vote" title={t('partner.arrived')} loading={busy} onPress={() => act('arrived')} />
            <Button kind="ghost" title={t('partner.cancelRide')} onPress={() => router.push({ pathname: '/ride/cancel', params: { id } })} />
          </>
        )}
      </View>
    </View>
  );
}
