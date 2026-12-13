import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { AppBar, Badge, Button, Card, Empty, ErrorView, Icon, Loading, Map, OfflineBanner, Screen, T, usePoll, useApp, type MapMarker, SosButton, shareTrip } from '@chaloride/app-kit';
import { colors, formatTime, radius, space, type RideView } from '@chaloride/shared';
import { haversineM, formatPlate } from '@chaloride/core';

import { inr, mins, VEHICLE_ICON } from '@/lib/format';

/* 3.1 searching · 3.2 no drivers · 3.3 driver assigned · 3.4 live trip · driver-cancelled (new) */
export default function RideScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<RideView>(`/rides/${id}`), 3000, [id]);
  const prev = useRef<string | null>(null);
  const [driverCancelled, setDriverCancelled] = useState(false);
  const r = q.data;

  useEffect(() => {
    if (!r) return;
    if (prev.current && ['DRIVER_ASSIGNED', 'DRIVER_ARRIVED'].includes(prev.current) && r.state === 'SEARCHING') setDriverCancelled(true);
    if (r.state === 'DRIVER_ASSIGNED') setDriverCancelled(false);
    if (r.state === 'COMPLETED' && prev.current && prev.current !== 'COMPLETED') router.replace({ pathname: '/ride/rate', params: { id: r.id } });
    prev.current = r.state;
  }, [r?.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const home = () => router.dismissTo('/(tabs)');
  if (!r) return <Screen><AppBar title="" onBack={home} />{q.error ? <ErrorView error={q.error} onRetry={q.refresh} /> : <Loading />}</Screen>;

  const vehicleName = t(`vehicles.${r.vehicleType}`);
  const markers: MapMarker[] = [
    { id: 'p', kind: 'pickup', lat: r.pickup.lat, lng: r.pickup.lng },
    { id: 'd', kind: 'drop', lat: r.drop.lat, lng: r.drop.lng },
    ...(r.driverLocation ? [{ id: 'car', kind: 'driver' as const, lat: r.driverLocation.lat, lng: r.driverLocation.lng, heading: r.driverLocation.heading }] : []),
  ];

  if (r.state === 'SEARCHING' || r.state === 'REQUESTED') {
    return (
      <Screen footer={<Button kind="outline" title={t('ride.cancelSearch')} onPress={() => router.push({ pathname: '/ride/cancel', params: { id: r.id } })} />}>
        <OfflineBanner error={q.error} />
        {driverCancelled ? <Card style={{ backgroundColor: colors.accentContainer, borderColor: colors.accent }}><T v="titleMd" color={colors.onAccentContainer}>{t('ride.driverCancelled')}</T></Card> : null}
        <Map style={{ height: 260, borderRadius: radius.md }} markers={markers.slice(0, 1)} fit={false} center={r.pickup} zoom={14} />
        <View style={{ alignItems: 'center', gap: space.md, paddingVertical: space.lg }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: colors.primaryContainer, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={VEHICLE_ICON[r.vehicleType]} size={44} />
          </View>
          <T v="headlineMd" center>{t('ride.searching', { vehicle: vehicleName })}</T>
          <T color={colors.onSurfaceVariant} center>{t('ride.searchingBody')}</T>
          <ActivityIndicator color={colors.primary} />
          <T v="titleLg">{inr(r.totalPaise)}</T>
          <T v="labelMd" color={colors.onSurfaceVariant} center>{r.pickup.address} → {r.drop.address}</T>
        </View>
      </Screen>
    );
  }

  if (r.state === 'NO_DRIVERS') {
    return (
      <Screen footer={<><Button title={t('ride.tryAgain')} onPress={() => router.replace('/ride/choose')} /><Button kind="ghost" title={t('common.close')} onPress={home} /></>}>
        <AppBar title="" onBack={home} />
        <Empty icon="wrong-location" title={t('ride.noDrivers')} body={t('ride.noDriversBody')} />
      </Screen>
    );
  }

  if (r.state.startsWith('CANCELLED')) {
    return (
      <Screen footer={<Button title={t('common.done')} onPress={home} />}>
        <AppBar title="" onBack={home} />
        <Empty icon="cancel" title={t('ride.cancelled')} body={r.cancelFeePaise > 0 ? t('cancel.feeNotice', { fee: inr(r.cancelFeePaise) }) : t('ride.cancelledBody')} />
      </Screen>
    );
  }

  if (r.state === 'COMPLETED') {
    return (
      <Screen footer={<Button title={t('rate.submit')} onPress={() => router.replace({ pathname: '/ride/rate', params: { id: r.id } })} />}>
        <Empty icon="check-circle" title={t('ride.completed')} body={t('ride.payDirect', { amount: inr(r.totalPaise) })} />
      </Screen>
    );
  }

  const assigned = r.state === 'DRIVER_ASSIGNED';
  const arrived = r.state === 'DRIVER_ARRIVED';
  const inTrip = r.state === 'IN_PROGRESS';
  const etaMin = r.driverLocation && assigned ? Math.max(1, Math.round(haversineM(r.driverLocation, r.pickup) * 1.3 / (20_000 / 60))) : null;
  const etaAt = inTrip && r.startedAt ? new Date(new Date(r.startedAt).getTime() + r.durationS * 1000) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Map style={{ flex: 1 }} markers={inTrip ? markers.filter((m) => m.id !== 'p') : markers.filter((m) => m.id !== 'd')} polyline={inTrip ? r.polyline : null} />
      <View style={{ position: 'absolute', top: 40, left: 12 }}><Button small kind="outline" icon="arrow-back" title="" onPress={home} /></View>
      <View style={{ padding: space.page, gap: space.sm, backgroundColor: colors.background, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, marginTop: -16 }}>
        <OfflineBanner error={q.error} />
        <T v="headlineMd">{inTrip ? t('ride.inProgress') : arrived ? t('ride.arrived') : t('ride.arriving')}</T>
        <T color={colors.onSurfaceVariant}>{inTrip && etaAt ? t('ride.eta', { time: formatTime(etaAt, lang ?? 'en') }) : arrived ? t('ride.arrivedBody') : etaMin ? t('ride.arrivingIn', { min: etaMin }) : r.pickup.address}</T>
        {!inTrip && r.pin ? (
          <Card style={{ backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}><T v="labelMd" color={colors.primaryContainer}>{t('ride.pin')}</T><T v="labelSm" color={colors.primaryContainer}>{t('ride.pinHelp')}</T></View>
            <T v="displayLgMobile" color={colors.accent} style={{ letterSpacing: 6 }}>{r.pin}</T>
          </Card>
        ) : null}
        {r.driver ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><T v="titleLg">{(r.driver.name ?? '?').slice(0, 1)}</T></View>
            <View style={{ flex: 1 }}>
              <T v="titleMd">{r.driver.name}</T>
              <T v="labelMd" color={colors.onSurfaceVariant}>★ {r.driver.rating.toFixed(1)} · {t('ride.trips', { n: r.driver.completedTrips })}</T>
              {r.driver.foundingPartner ? <Badge tone="accent" label={t('ride.foundingPartner')} /> : null}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <View style={{ borderWidth: 2, borderColor: colors.primary, borderRadius: 6, paddingHorizontal: 6, backgroundColor: colors.accentContainer }}><T v="titleMd">{r.vehicle ? formatPlate(r.vehicle.registrationNo) : ''}</T></View>
              <T v="labelMd" color={colors.onSurfaceVariant}>{r.vehicle?.makeModel}{r.vehicle?.color ? ` · ${r.vehicle.color}` : ''}</T>
            </View>
          </Card>
        ) : null}
        <T v="labelMd" color={colors.onSurfaceVariant}>{t('ride.payDirect', { amount: inr(r.totalPaise) })}</T>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button style={{ flex: 1 }} kind="outline" icon="chat" title={t('common.chat')} onPress={() => router.push({ pathname: '/chat', params: { kind: 'ride', id: r.id, title: r.driver?.name ?? '' } })} />
          <Button style={{ flex: 1 }} kind="outline" icon="share-location" title={t('ride.share')} onPress={() => shareTrip(api, t, { rideId: r.id })} />
          <SosButton rideId={r.id} />
        </View>
        {!inTrip ? <Button kind="ghost" title={t('cancel.title')} onPress={() => router.push({ pathname: '/ride/cancel', params: { id: r.id } })} /> : null}
        <T v="labelSm" color={colors.onSurfaceVariant} center>{t('ride.callsNote')} · {r.code} · {mins(r.durationS)} min</T>
      </View>
    </View>
  );
}

