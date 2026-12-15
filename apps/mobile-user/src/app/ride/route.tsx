import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { AppBar, Button, currentPosition, Icon, Input, Map, Row, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, space, type PlaceAddr, type PlaceResult } from '@chaloride/shared';
import { setDraft, useDraft } from '@/lib/draft';

/* 2.2 pickup & drop search */
export default function RouteScreen() {
  const router = useRouter();
  const { t, api } = useApp();
  const syntheticOnly = process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY === 'true';
  const d = useDraft();
  const [field, setField] = useState<'pickup' | 'drop'>(d.pickup ? 'drop' : 'pickup');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (q.trim().length < 2) { setResults([]); return; }
    timer.current = setTimeout(async () => {
      setBusy(true);
      const near = d.pickup ? `&lat=${d.pickup.lat}&lng=${d.pickup.lng}` : '';
      try { setResults((await api.get<{ items: PlaceResult[] }>(`/me/places/search?q=${encodeURIComponent(q)}${near}`)).items); } catch { setResults([]); } finally { setBusy(false); }
    }, 350);
  }, [q, api, d.pickup]);

  const choose = (p: PlaceAddr) => {
    setDraft({ [field]: p });
    setQ('');
    setResults([]);
    if (field === 'pickup') setField('drop');
  };
  const useCurrent = async () => {
    const p = await currentPosition();
    if (!p) return;
    const r = await api.get<{ place: PlaceResult | null }>(`/me/places/reverse?lat=${p.lat}&lng=${p.lng}`).catch(() => ({ place: null }));
    choose({ ...p, address: r.place ? `${r.place.name}, ${r.place.address}` : t('home.yourLocation') });
  };
  const tapMap = async (p: { lat: number; lng: number }) => {
    const r = await api.get<{ place: PlaceResult | null }>(`/me/places/reverse?lat=${p.lat}&lng=${p.lng}`).catch(() => ({ place: null }));
    setDraft({ pickup: { ...p, address: r.place ? `${r.place.name}, ${r.place.address}` : `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}` } });
  };
  const markers = [
    ...(d.pickup ? [{ id: 'p', kind: 'pickup' as const, lat: d.pickup.lat, lng: d.pickup.lng, label: t('search.pickup') }] : []),
    ...(d.drop ? [{ id: 'd', kind: 'drop' as const, lat: d.drop.lat, lng: d.drop.lng }] : []),
  ];

  return (
    <Screen scroll={false} padded={false} footer={<Button title={t('search.confirm')} disabled={!d.pickup || !d.drop} onPress={() => router.push('/ride/choose')} />}>
      <AppBar title={t('search.title')} onBack={() => router.back()} />
      <View style={{ padding: space.page, gap: space.sm }}>
        <Input label={t('search.pickup')} value={field === 'pickup' ? q : d.pickup?.address ?? ''} onFocus={() => { setField('pickup'); setQ(''); }} onChangeText={setQ} placeholder={t('search.pickup')} />
        <Input label={t('search.drop')} value={field === 'drop' ? q : d.drop?.address ?? ''} onFocus={() => { setField('drop'); setQ(''); }} onChangeText={setQ} placeholder={t('search.drop')} autoFocus={!!d.pickup} />
      </View>
      {q.trim().length >= 2 ? (
        <FlatList data={results} keyExtractor={(p, i) => `${p.lat},${p.lng},${i}`} contentContainerStyle={{ paddingHorizontal: space.page }} keyboardShouldPersistTaps="handled"
          ListHeaderComponent={busy ? <ActivityIndicator color={colors.primary} /> : undefined}
          ListEmptyComponent={!busy ? <T color={colors.onSurfaceVariant}>{t('search.noResults')}</T> : undefined}
          renderItem={({ item }) => <Row icon="place" title={item.name} subtitle={item.address} onPress={() => choose({ lat: item.lat, lng: item.lng, address: `${item.name}, ${item.address}` })} />} />
      ) : (
        <View style={{ flex: 1 }}>
          {field === 'pickup' ? <Row icon="my-location" title={t('search.useCurrent')} onPress={useCurrent} /> : null}
          <Map style={{ flex: 1 }} markers={markers} fit={markers.length > 1} center={d.pickup} onTap={syntheticOnly ? undefined : tapMap} />
          <View style={{ position: 'absolute', bottom: 8, alignSelf: 'center', backgroundColor: colors.background, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 4, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Icon name="touch-app" size={16} /><T v="labelMd">{syntheticOnly ? t('deployment.syntheticLocationHint') : t('search.pinHint')}</T>
          </View>
        </View>
      )}
    </Screen>
  );
}
