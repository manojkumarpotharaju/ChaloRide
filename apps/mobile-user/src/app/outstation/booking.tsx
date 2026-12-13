import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Alert, View } from 'react-native';
import { AppBar, Badge, Button, Card, errMsg, Loading, Screen, T, usePoll, useApp, SosButton, shareTrip } from '@chaloride/app-kit';
import { colors, formatDate, formatTime, space, type BookingView } from '@chaloride/shared';
import { formatPlate } from '@chaloride/core';

import { inr } from '@/lib/format';

/* 5.5 upcoming outstation trip with boarding PIN (shown only to the passenger) */
export default function Booking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<BookingView>(`/outstation/bookings/${id}`), 10_000, [id]);
  const b = q.data;
  if (!b) return <Screen><AppBar title="" onBack={() => router.back()} /><Loading /></Screen>;
  const l = lang ?? 'en';
  const cancel = () => Alert.alert(t('outstation.cancelSeat'), '', [
    { text: t('common.no'), style: 'cancel' },
    { text: t('common.yes'), style: 'destructive', onPress: async () => { try { await api.post(`/outstation/bookings/${id}/cancel`, { reason: 'changed_plans' }); void q.refresh(); } catch (e) { Alert.alert('', errMsg(e)); } } },
  ]);
  const active = ['REQUESTED', 'CONFIRMED', 'BOARDED'].includes(b.state);
  return (
    <Screen footer={active ? <>
      {b.state !== 'BOARDED' ? <Button kind="outline" title={t('outstation.cancelSeat')} onPress={cancel} /> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button style={{ flex: 1 }} kind="outline" icon="chat" title={t('common.chat')} onPress={() => router.push({ pathname: '/chat', params: { kind: 'booking', id: b.id, title: b.driver.name } })} />
        <Button style={{ flex: 1 }} kind="outline" icon="share-location" title={t('ride.share')} onPress={() => shareTrip(api, t, { bookingId: b.id })} />
        {b.state === 'BOARDED' ? <SosButton bookingId={b.id} /> : null}
      </View>
    </> : undefined}>
      <AppBar title={b.code} onBack={() => router.back()} />
      <Badge label={t(`outstation.s_${b.state}`)} tone={b.state === 'CONFIRMED' || b.state === 'BOARDED' ? 'success' : b.state === 'REQUESTED' ? 'accent' : 'neutral'} />
      {b.state === 'REQUESTED' ? <T color={colors.onSurfaceVariant}>{t('outstation.requestNote', { min: 30 })}</T> : null}
      {b.pin ? (
        <Card style={{ backgroundColor: colors.primary, alignItems: 'center' }}>
          <T v="labelMd" color={colors.primaryContainer}>{t('outstation.boardingPin')}</T>
          <T v="displayLg" color={colors.accent} style={{ letterSpacing: 10 }}>{b.pin}</T>
          <T v="labelMd" color={colors.primaryContainer} center>{t('outstation.boardingPinHelp')}</T>
        </Card>
      ) : null}
      <Card>
        <T v="titleLg">{b.fromName} → {b.toName}</T>
        <T color={colors.onSurfaceVariant}>{t('outstation.departs', { time: `${formatDate(b.fromEta, l)} ${formatTime(b.fromEta, l)}` })}</T>
        <T>{t('common.seats', { n: b.seats })} · {inr(b.pricePaise)}</T>
        <T v="labelMd" color={colors.onSurfaceVariant}>{t('outstation.payDriver')}</T>
      </Card>
      <Card>
        <T v="titleMd">{b.driver.name} · ★ {b.driver.rating.toFixed(1)}</T>
        <T color={colors.onSurfaceVariant}>{b.driver.vehicle} · {formatPlate(b.driver.registrationNo)}</T>
      </Card>
    </Screen>
  );
}
