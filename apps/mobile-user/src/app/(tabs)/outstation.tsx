import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Button, Card, Chip, Icon, Screen, Stepper, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, formatDate, radius, space, type PlaceAddr } from '@chaloride/shared';
import { PlacePicker } from '@/components/PlacePicker';
import { inr } from '@/lib/format';

const istDate = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

/* 5.1 outstation search */
export default function OutstationSearch() {
  const router = useRouter();
  const { t, api, lang } = useApp();
  const [from, setFrom] = useState<(PlaceAddr & { name: string }) | null>(null);
  const [to, setTo] = useState<(PlaceAddr & { name: string }) | null>(null);
  const [picker, setPicker] = useState<'from' | 'to' | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() + i * 86_400_000));
  const [date, setDate] = useState(istDate(days[0]!));
  const [seats, setSeats] = useState(1);
  const corridors = usePoll(() => api.get<{ items: Array<{ from_name: string; to_name: string; trips: number; from_paise: number }> }>('/outstation/corridors'), 0);
  const field = (label: string, value: string | undefined, onPress: () => void, icon: 'trip-origin' | 'location-on') => (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', minHeight: 56, paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceContainer }}>
      <Icon name={icon} /><View style={{ flex: 1 }}><T v="labelSm" color={colors.onSurfaceVariant}>{label}</T><T v="titleMd" numberOfLines={1}>{value ?? '—'}</T></View>
    </Pressable>
  );
  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T v="headlineMd" style={{ flex: 1 }}>{t('outstation.title')}</T>
        <Button small kind="outline" title={t('outstation.bookings')} onPress={() => router.push('/outstation/bookings')} />
      </View>
      <T color={colors.onSurfaceVariant}>{t('outstation.subtitle')}</T>
      <Card>
        {field(t('outstation.from'), from?.name, () => setPicker('from'), 'trip-origin')}
        {field(t('outstation.to'), to?.name, () => setPicker('to'), 'location-on')}
        <T v="labelMd" color={colors.onSurfaceVariant}>{t('outstation.date')}</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {days.map((d, i) => <Chip key={i} label={i === 0 ? t('common.today') : i === 1 ? t('common.tomorrow') : formatDate(d, lang ?? 'en')} active={date === istDate(d)} onPress={() => setDate(istDate(d))} />)}
        </ScrollView>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><T v="titleMd">{t('outstation.seats')}</T><Stepper value={seats} onChange={setSeats} max={6} /></View>
        <Button title={t('outstation.search')} icon="search" disabled={!from || !to} onPress={() => router.push({ pathname: '/outstation/results', params: { fromLat: from!.lat, fromLng: from!.lng, toLat: to!.lat, toLng: to!.lng, fromName: from!.name, toName: to!.name, date, seats } })} />
      </Card>
      <T v="titleLg">{t('outstation.popular')}</T>
      {(corridors.data?.items ?? []).length === 0 ? <T color={colors.onSurfaceVariant}>{t('outstation.noPopular')}</T> : corridors.data!.items.map((c) => (
        <Card key={`${c.from_name}${c.to_name}`} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1 }}><T v="titleMd">{c.from_name} → {c.to_name}</T><T v="labelMd" color={colors.onSurfaceVariant}>{c.trips} · {inr(c.from_paise)}+</T></View>
        </Card>
      ))}
      <PlacePicker visible={picker !== null} title={picker === 'from' ? t('outstation.from') : t('outstation.to')} onClose={() => setPicker(null)}
        onPick={(p) => { if (picker === 'from') setFrom(p); else setTo(p); setPicker(null); }} />
    </Screen>
  );
}
