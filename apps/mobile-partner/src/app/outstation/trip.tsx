import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Modal, View } from 'react-native';
import { AppBar, Badge, Button, Card, DigitBoxes, errMsg, Keypad, Loading, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, formatDate, formatTime, space, type BookingView, type TripDetail } from '@chaloride/shared';
import { inr } from '@/lib/format';

/* 9.3 stop-by-stop checklist + 9.2 seat requests. The checklist shows "Enter PIN", never the passenger's PIN (fix 1). */
export default function TripChecklist() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<TripDetail & { bookings: BookingView[] }>(`/outstation/my-trips/${id}`), 10_000, [id]);
  const [pinFor, setPinFor] = useState<BookingView | null>(null);
  const [pin, setPin] = useState('');
  const tr = q.data;
  if (!tr) return <Screen><AppBar title="" onBack={() => router.back()} /><Loading /></Screen>;
  const l = lang ?? 'en';
  const act = async (path: string, body?: unknown) => {
    try { await api.post(path, body); await q.refresh(); return true; } catch (e) { Alert.alert('', errMsg(e)); return false; }
  };
  const requests = tr.bookings.filter((b) => b.state === 'REQUESTED');
  const live = tr.bookings.filter((b) => ['CONFIRMED', 'BOARDED', 'DROPPED', 'NO_SHOW'].includes(b.state));
  return (
    <Screen footer={tr.state === 'PUBLISHED' ? <><Button title={t('partner.startOutstation')} onPress={() => act(`/outstation/my-trips/${id}/start`)} />
      <Button kind="ghost" title={t('partner.cancelTrip')} onPress={() => Alert.alert(t('partner.cancelTrip'), '', [{ text: t('common.no') }, { text: t('common.yes'), style: 'destructive', onPress: () => act(`/outstation/my-trips/${id}/cancel`) }])} /></>
      : tr.state === 'IN_PROGRESS' ? <Button kind="success" title={t('partner.completeOutstation')} onPress={() => act(`/outstation/my-trips/${id}/complete`)} /> : undefined}>
      <AppBar title={`${tr.stops[0]?.name} → ${tr.stops[tr.stops.length - 1]?.name}`} onBack={() => router.back()} />
      <T color={colors.onSurfaceVariant}>{formatDate(tr.departureAt, l)} · {formatTime(tr.departureAt, l)} · {tr.code}</T>
      {requests.length ? <T v="titleLg">{t('partner.requests')}</T> : null}
      {requests.map((b) => (
        <Card key={b.id}>
          <T v="titleMd">{b.passenger.name} · ★ {b.passenger.rating.toFixed(1)}</T>
          <T color={colors.onSurfaceVariant}>{t('common.seats', { n: b.seats })} · {b.fromName} → {b.toName} · {inr(b.pricePaise)}</T>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button style={{ flex: 1 }} small kind="outline" title={t('partner.declineSeat')} onPress={() => act(`/outstation/bookings/${b.id}/decline`)} />
            <Button style={{ flex: 1 }} small kind="success" title={t('partner.acceptSeat')} onPress={() => act(`/outstation/bookings/${b.id}/accept`)} />
          </View>
        </Card>
      ))}
      <T v="titleLg">{t('partner.checklist')}</T>
      {tr.stops.map((s) => {
        const ups = live.filter((b) => b.fromSeq === s.seq);
        const downs = live.filter((b) => b.toSeq === s.seq);
        if (!ups.length && !downs.length) return null;
        return (
          <Card key={s.seq}>
            <T v="titleMd">{s.seq + 1}. {s.name} ({formatTime(s.eta, l)})</T>
            {ups.map((b) => (
              <View key={`u${b.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <View style={{ flex: 1 }}><T>{b.passenger.name}</T><T v="labelMd" color={colors.onSurfaceVariant}>{t('search.drop')}: {b.toName} · {t('common.seats', { n: b.seats })} · {inr(b.pricePaise)}</T></View>
                {b.state === 'CONFIRMED' ? <><Button small kind="ghost" title={t('partner.noShow')} onPress={() => act(`/outstation/bookings/${b.id}/no-show`)} /><Button small title={t('partner.board')} onPress={() => { setPin(''); setPinFor(b); }} /></>
                  : <Badge tone={b.state === 'NO_SHOW' ? 'danger' : 'success'} label={t(`outstation.s_${b.state}`)} />}
              </View>
            ))}
            {downs.map((b) => (
              <View key={`d${b.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <View style={{ flex: 1 }}><T>{b.passenger.name}</T><T v="labelMd" color={colors.onSurfaceVariant}>{t('partner.drops')} · {inr(b.pricePaise)}</T></View>
                {b.state === 'BOARDED' ? <Button small kind="success" title={t('partner.dropOff')} onPress={() => act(`/outstation/bookings/${b.id}/drop`)} /> : <Badge label={t(`outstation.s_${b.state}`)} />}
              </View>
            ))}
          </Card>
        );
      })}
      <Modal visible={!!pinFor} animationType="slide" onRequestClose={() => setPinFor(null)}>
        <View style={{ flex: 1, backgroundColor: colors.background, padding: space.page, paddingTop: 40, gap: space.md }}>
          <AppBar title={t('partner.enterPin')} onBack={() => setPinFor(null)} />
          <T v="titleLg" center>{t('partner.askPin', { name: pinFor?.passenger.name ?? '' })}</T>
          <DigitBoxes length={4} value={pin} onChange={setPin} autoFocus={false} />
          <Keypad value={pin} onChange={setPin} />
          <Button title={t('partner.board')} disabled={pin.length !== 4} onPress={async () => { if (pinFor && (await act(`/outstation/bookings/${pinFor.id}/board`, { pin }))) setPinFor(null); else setPin(''); }} />
        </View>
      </Modal>
    </Screen>
  );
}
