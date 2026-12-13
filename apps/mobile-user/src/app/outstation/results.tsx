import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, View } from 'react-native';
import { AppBar, Badge, Card, Chip, Empty, ErrorView, Icon, Loading, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, formatDate, formatTime, space, type TripSearchItem } from '@chaloride/shared';
import { inr } from '@/lib/format';

/* 5.2 results — filter defaults to "All"; "Women-only" shows only women-only trips (fix 4) */
export default function Results() {
  const p = useLocalSearchParams<{ fromLat: string; fromLng: string; toLat: string; toLng: string; fromName: string; toName: string; date: string; seats: string }>();
  const router = useRouter();
  const { t, api, lang } = useApp();
  const [womenOnly, setWomenOnly] = useState(false);
  const qs = `fromLat=${p.fromLat}&fromLng=${p.fromLng}&toLat=${p.toLat}&toLng=${p.toLng}&date=${p.date}&seats=${p.seats}${womenOnly ? '&womenOnly=true' : ''}`;
  const q = usePoll(() => api.get<{ items: TripSearchItem[]; womenOnlyAvailable: boolean }>(`/outstation/search?${qs}`), 0, [qs]);
  const l = lang ?? 'en';
  return (
    <Screen scroll={false} padded={false}>
      <AppBar title={t('outstation.results', { from: p.fromName, to: p.toName })} onBack={() => router.back()} />
      <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.page, paddingVertical: space.sm }}>
        <Chip label={t('outstation.all')} active={!womenOnly} onPress={() => setWomenOnly(false)} />
        {q.data?.womenOnlyAvailable ? <Chip icon="woman" label={t('outstation.womenOnly')} active={womenOnly} onPress={() => setWomenOnly(true)} /> : null}
      </View>
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView error={q.error} onRetry={q.refresh} /> : (
        <FlatList data={q.data?.items ?? []} keyExtractor={(i) => `${i.tripId}-${i.fromSeq}-${i.toSeq}`} contentContainerStyle={{ padding: space.page, gap: space.sm, flexGrow: 1 }}
          ListEmptyComponent={<Empty icon="event-busy" title={t('outstation.noResults')} body={t('outstation.noResultsBody')} />}
          renderItem={({ item }) => (
            <Card onPress={() => router.push({ pathname: '/outstation/trip', params: { id: item.tripId, fromSeq: item.fromSeq, toSeq: item.toSeq, seats: p.seats } })}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T v="titleMd">{formatTime(item.fromEta, l)} → {formatTime(item.toEta, l)}</T>
                <View style={{ alignItems: 'flex-end' }}><T v="titleLg">{inr(item.pricePerSeatPaise)}</T><T v="labelSm" color={colors.onSurfaceVariant}>{t('outstation.perSeat')}</T></View>
              </View>
              <T color={colors.onSurfaceVariant}>{item.fromName} → {item.toName} · {formatDate(item.departureAt, l)}</T>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <Icon name="verified" size={16} color={colors.success} />
                <T v="labelMd">{item.driver.name} · ★ {item.driver.rating.toFixed(1)} · {item.vehicle.makeModel}</T>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Badge label={t('outstation.seatsLeft', { n: item.seatsLeft })} tone="primary" />
                {item.instantBook ? <Badge label={t('outstation.instant')} tone="success" /> : null}
                {item.womenOnly ? <Badge label={t('outstation.womenOnly')} tone="accent" /> : null}
              </View>
            </Card>
          )} />
      )}
    </Screen>
  );
}
