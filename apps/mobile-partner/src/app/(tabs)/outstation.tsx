import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { FlatList, View } from 'react-native';
import { AppBar, Badge, Button, Card, Empty, Loading, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, formatDate, formatTime, space } from '@chaloride/shared';
import { inr } from '@/lib/format';

interface MyTrip { id: string; code: string; state: string; departure_at: string; seats_total: number; full_price_paise: number; from_name: string; to_name: string; max_booked: number; pending: number }

/* 9.2 my outstation trips & seat requests */
export default function MyTrips() {
  const router = useRouter();
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<{ items: MyTrip[] }>('/outstation/my-trips'), 15_000);
  useFocusEffect(useCallback(() => { void q.refresh(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const l = lang ?? 'en';
  return (
    <Screen scroll={false} padded={false} edges={['top']}>
      <AppBar title={t('partner.myTrips')} right={<Button small kind="accent" icon="add" title={t('partner.publish')} onPress={() => router.push('/outstation/publish')} />} />
      {!q.data ? <Loading /> : (
        <FlatList data={q.data.items} keyExtractor={(i) => i.id} contentContainerStyle={{ padding: space.page, gap: space.sm, flexGrow: 1 }}
          ListEmptyComponent={<Empty icon="commute" title={t('partner.noTrips')} action={<Button title={t('partner.publishTitle')} onPress={() => router.push('/outstation/publish')} />} />}
          renderItem={({ item }) => (
            <Card onPress={() => router.push({ pathname: '/outstation/trip', params: { id: item.id } })}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Badge tone={item.state === 'PUBLISHED' ? 'primary' : item.state === 'IN_PROGRESS' ? 'accent' : 'neutral'} label={t('partner.booked', { a: item.max_booked, b: item.seats_total })} />
                {item.pending > 0 ? <Badge tone="danger" label={t('partner.pending', { n: item.pending })} /> : null}
              </View>
              <T v="titleMd">{item.from_name} → {item.to_name}</T>
              <T color={colors.onSurfaceVariant}>{formatDate(item.departure_at, l)} · {formatTime(item.departure_at, l)} · {inr(item.full_price_paise)}/{t('outstation.perSeat')}</T>
            </Card>
          )} />
      )}
    </Screen>
  );
}
