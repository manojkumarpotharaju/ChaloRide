import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { AppBar, Badge, Card, Chip, Empty, ErrorView, Icon, Loading, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, formatDate, formatTime, space, type BookingView } from '@chaloride/shared';
import { inr, VEHICLE_ICON } from '@/lib/format';

interface RideRow { id: string; code: string; state: string; vehicle_type: keyof typeof VEHICLE_ICON; pickup_address: string; drop_address: string; total_paise: number; created_at: string }

/* 4.3 ride history (city + outstation) */
export default function Rides() {
  const router = useRouter();
  const { t, api, lang, config } = useApp();
  const [tab, setTab] = useState<'city' | 'outstation'>('city');
  const city = usePoll(() => api.get<{ items: RideRow[] }>('/rides'), 0);
  const out = usePoll(() => (config?.flags.outstation ? api.get<{ items: BookingView[] }>('/outstation/bookings') : Promise.resolve({ items: [] as BookingView[] })), 0);
  useFocusEffect(useCallback(() => { void city.refresh(); void out.refresh(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const l = lang ?? 'en';
  const stateLabel = (s: string) => s === 'COMPLETED' ? t('history.s_COMPLETED') : s.startsWith('CANCELLED') ? t('history.s_CANCELLED') : s === 'NO_DRIVERS' ? t('history.s_NO_DRIVERS') : t('history.s_ACTIVE');
  const q = tab === 'city' ? city : out;
  return (
    <Screen scroll={false} padded={false} edges={['top']}>
      <AppBar title={t('history.title')} />
      <View style={{ flexDirection: 'row', gap: space.sm, padding: space.page }}>
        <Chip label={t('history.city')} active={tab === 'city'} onPress={() => setTab('city')} />
        {config?.flags.outstation ? <Chip label={t('history.outstation')} active={tab === 'outstation'} onPress={() => setTab('outstation')} /> : null}
      </View>
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView error={q.error} onRetry={q.refresh} /> : tab === 'city' ? (
        <FlatList data={city.data?.items ?? []} keyExtractor={(i) => i.id} contentContainerStyle={{ padding: space.page, paddingTop: 0, gap: space.sm, flexGrow: 1 }}
          onRefresh={city.refresh} refreshing={false}
          ListEmptyComponent={<Empty icon="receipt-long" title={t('history.empty')} />}
          renderItem={({ item }) => (
            <Card onPress={() => router.push(['COMPLETED', 'CANCELLED_BY_PASSENGER', 'CANCELLED_BY_ADMIN', 'NO_DRIVERS'].includes(item.state) ? { pathname: '/ride/receipt', params: { id: item.id } } : `/ride/${item.id}`)}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Badge label={stateLabel(item.state)} tone={item.state === 'COMPLETED' ? 'success' : item.state.startsWith('CANCELLED') || item.state === 'NO_DRIVERS' ? 'danger' : 'accent'} />
                <T v="titleMd">{inr(item.state === 'COMPLETED' ? item.total_paise : 0)}</T>
              </View>
              <T v="titleMd" numberOfLines={1}>{item.pickup_address.split(',')[0]} → {item.drop_address.split(',')[0]}</T>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <Icon name={VEHICLE_ICON[item.vehicle_type]} size={16} color={colors.onSurfaceVariant} />
                <T v="labelMd" color={colors.onSurfaceVariant}>{formatDate(item.created_at, l)} · {formatTime(item.created_at, l)} · {t(`vehicles.${item.vehicle_type}`)}</T>
              </View>
            </Card>
          )} />
      ) : (
        <FlatList data={out.data?.items ?? []} keyExtractor={(i) => i.id} contentContainerStyle={{ padding: space.page, paddingTop: 0, gap: space.sm, flexGrow: 1 }}
          ListEmptyComponent={<Empty icon="commute" title={t('history.empty')} />}
          renderItem={({ item }) => (
            <Card onPress={() => router.push({ pathname: '/outstation/booking', params: { id: item.id } })}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Badge label={t(`outstation.s_${item.state}`)} tone={item.state === 'CONFIRMED' || item.state === 'DROPPED' ? 'success' : item.state === 'REQUESTED' ? 'accent' : 'neutral'} />
                <T v="titleMd">{inr(item.pricePaise)}</T>
              </View>
              <T v="titleMd">{item.fromName} → {item.toName}</T>
              <T v="labelMd" color={colors.onSurfaceVariant}>{formatDate(item.departureAt, l)} · {formatTime(item.fromEta, l)} · {t('common.seats', { n: item.seats })}</T>
            </Card>
          )} />
      )}
    </Screen>
  );
}
