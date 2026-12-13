import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { FlatList, View } from 'react-native';
import { AppBar, Badge, Card, Empty, Loading, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, formatDate, formatTime, space, type BookingView } from '@chaloride/shared';
import { inr } from '@/lib/format';

/* 5.4 booking request status */
export default function Bookings() {
  const router = useRouter();
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<{ items: BookingView[] }>('/outstation/bookings'), 15_000);
  useFocusEffect(useCallback(() => { void q.refresh(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const l = lang ?? 'en';
  return (
    <Screen scroll={false} padded={false}>
      <AppBar title={t('outstation.bookings')} onBack={() => router.back()} />
      {!q.data ? <Loading /> : (
        <FlatList data={q.data.items} keyExtractor={(b) => b.id} contentContainerStyle={{ padding: space.page, gap: space.sm, flexGrow: 1 }}
          ListEmptyComponent={<Empty icon="event-seat" title={t('history.empty')} />}
          renderItem={({ item }) => (
            <Card onPress={() => router.push({ pathname: '/outstation/booking', params: { id: item.id } })}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Badge label={t(`outstation.s_${item.state}`)} tone={item.state === 'CONFIRMED' ? 'success' : item.state === 'REQUESTED' ? 'accent' : item.state === 'DECLINED' || item.state === 'EXPIRED' ? 'danger' : 'neutral'} />
                <T v="labelMd" color={colors.onSurfaceVariant}>{formatDate(item.departureAt, l)} · {formatTime(item.fromEta, l)}</T>
              </View>
              <T v="titleMd">{item.fromName} → {item.toName} ({t('common.seats', { n: item.seats })})</T>
              <T color={colors.onSurfaceVariant}>{item.driver.name} · {inr(item.pricePaise)}</T>
            </Card>
          )} />
      )}
    </Screen>
  );
}
