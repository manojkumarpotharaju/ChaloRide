import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { AppBar, Badge, Button, Card, errMsg, Icon, Loading, Map, Screen, Stepper, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, formatDate, formatTime, space, type TripDetail } from '@chaloride/shared';
import { formatPlate, subRoutePrice } from '@chaloride/core';
import { inr } from '@/lib/format';

/* 5.3 outstation trip detail + booking */
export default function Trip() {
  const p = useLocalSearchParams<{ id: string; fromSeq: string; toSeq: string; seats: string }>();
  const router = useRouter();
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<TripDetail>(`/outstation/trips/${p.id}`), 0, [p.id]);
  const [seats, setSeats] = useState(Number(p.seats || 1));
  const [busy, setBusy] = useState(false);
  const idem = useMemo(() => `${p.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`, [p.id]);
  const tr = q.data;
  if (!tr) return <Screen><AppBar title="" onBack={() => router.back()} /><Loading /></Screen>;
  const from = Number(p.fromSeq), to = Number(p.toSeq);
  const segM = (tr.stops[to]?.cum_distance_m ?? 0) - (tr.stops[from]?.cum_distance_m ?? 0);
  const perSeat = subRoutePrice(tr.fullPricePaise, Math.max(1, segM), tr.distanceM, { minSubRoutePricePaise: 5000 });
  const left = Math.min(...tr.segments.filter((s) => s.seq >= from && s.seq < to).map((s) => s.seats_total - s.seats_booked));
  const l = lang ?? 'en';
  const book = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ id: string }>(`/outstation/trips/${tr.id}/book`, { fromSeq: from, toSeq: to, seats, idemKey: idem });
      router.replace({ pathname: '/outstation/booking', params: { id: r.id } });
    } catch (e) { Alert.alert(t('outstation.title'), errMsg(e)); void q.refresh(); } finally { setBusy(false); }
  };
  return (
    <Screen padded={false} footer={<><T v="labelMd" color={colors.onSurfaceVariant}>{t('outstation.payDriver')}</T>
      <Button title={(tr.instantBook ? t('outstation.bookSeats', { n: seats, amount: inr(perSeat * seats) }) : t('outstation.requestSeats', { n: seats, amount: inr(perSeat * seats) }))} disabled={left < seats} loading={busy} onPress={book} /></>}>
      <AppBar title={formatDate(tr.departureAt, l)} onBack={() => router.back()} />
      <Map style={{ height: 200 }} polyline={tr.polyline} markers={tr.stops.map((s) => ({ id: `s${s.seq}`, kind: s.seq === from ? 'pickup' : s.seq === to ? 'drop' : 'stop', lat: s.lat, lng: s.lng }))} />
      <View style={{ padding: space.page, gap: space.md }}>
        <T v="titleMd">{t('outstation.yourStops', { from: tr.stops[from]?.name ?? '', to: tr.stops[to]?.name ?? '' })}</T>
        <Card>
          <T v="titleMd">{t('outstation.stops')}</T>
          {tr.stops.map((s) => (
            <View key={s.seq} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', opacity: s.seq < from || s.seq > to ? 0.5 : 1 }}>
              <T v="labelMd" style={{ width: 64 }}>{formatTime(s.eta, l)}</T>
              <Icon name={s.seq === from ? 'trip-origin' : s.seq === to ? 'location-on' : 'radio-button-unchecked'} size={18} color={s.seq === from || s.seq === to ? colors.primary : colors.onSurfaceVariant} />
              <T style={{ flex: 1 }}>{s.name}</T>
            </View>
          ))}
        </Card>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primaryContainer, alignItems: 'center', justifyContent: 'center' }}><T v="titleLg">{tr.driver.name.slice(0, 1)}</T></View>
          <View style={{ flex: 1 }}>
            <T v="titleMd">{tr.driver.name}</T>
            <T v="labelMd" color={colors.onSurfaceVariant}>★ {tr.driver.rating.toFixed(1)} · {tr.vehicle.makeModel} · {formatPlate(tr.vehicle.registrationNo)}</T>
            <Badge tone="success" label={t('outstation.verified')} />
          </View>
        </Card>
        <Card>
          <T v="titleMd">{t('outstation.rules')}</T>
          {tr.rules.noSmoking ? <T>🚭 {t('outstation.noSmoking')}</T> : null}
          <T>🧳 {t('outstation.luggage', { size: t(`outstation.luggage_${tr.rules.luggage ?? 'medium'}`) })}</T>
          {tr.rules.pets ? <T>🐾 {t('outstation.pets')}</T> : null}
          {tr.instantBook ? <T>⚡ {t('outstation.instant')}</T> : null}
        </Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View><T v="titleLg">{inr(perSeat)}</T><T v="labelMd" color={colors.onSurfaceVariant}>{t('outstation.perSeat')} · {t('outstation.seatsLeft', { n: left })}</T></View>
          <Stepper value={seats} onChange={setSeats} max={Math.max(1, left)} />
        </View>
      </View>
    </Screen>
  );
}
