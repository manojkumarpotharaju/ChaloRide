import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, BetaBanner, Button, Card, currentPosition, Icon, Map, T, useApp } from '@chaloride/app-kit';
import { colors, radius, space, type PlaceResult, type RideView } from '@chaloride/shared';
import { resetDraft, setDraft } from '@/lib/draft';

/* 2.1 passenger home */
export default function Home() {
  const router = useRouter();
  const { t, api, config, me } = useApp();
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [place, setPlace] = useState<PlaceResult | null>(null);
  const [active, setActive] = useState<RideView | null>(null);
  const [unrated, setUnrated] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const p = await currentPosition().catch(() => null);
      if (!p) return;
      setPos(p);
      api.get<{ place: PlaceResult | null }>(`/me/places/reverse?lat=${p.lat}&lng=${p.lng}`).then((r) => setPlace(r.place)).catch(() => {});
    })();
  }, [api]);

  useFocusEffect(useCallback(() => {
    api.get<{ ride: RideView | null; unratedRideId: string | null }>('/rides/active').then((r) => { setActive(r.ride); setUnrated(r.unratedRideId); }).catch(() => {});
  }, [api]));

  const city = config?.cities[0];
  const center = pos ?? (city ? { lat: city.lat, lng: city.lng } : { lat: 17.385, lng: 78.4867 });
  const startBooking = () => {
    resetDraft();
    if (pos) setDraft({ pickup: { lat: pos.lat, lng: pos.lng, address: place ? `${place.name}, ${place.address}` : t('home.yourLocation') } });
    router.push('/ride/route');
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Map style={{ flex: 1 }} center={center} fit={false} zoom={15} markers={pos ? [{ id: 'me', kind: 'me', lat: pos.lat, lng: pos.lng }] : []} />
      <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
        <BetaBanner />
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: space.md, gap: space.sm }}>
          <View style={{ backgroundColor: colors.primary, borderRadius: radius.md, padding: 8 }}><Icon name="directions-car" color={colors.accent} /></View>
          <View style={{ flex: 1 }}><T v="titleLg">ChaloRide</T><T v="labelMd" color={colors.onSurfaceVariant}>{city?.name ?? ''}</T></View>
          {me?.foundingRiderNumber ? <Badge tone="accent" label={t('profile.foundingRider', { n: me.foundingRiderNumber })} /> : null}
          <Pressable accessibilityLabel={t('notifications.title')} onPress={() => router.push('/notifications')} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}><Icon name="notifications" /></Pressable>
        </View>
      </SafeAreaView>
      <View style={{ padding: space.page, gap: space.sm, backgroundColor: colors.background, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, marginTop: -16 }}>
        {active ? (
          <Card style={{ backgroundColor: colors.accentContainer, borderColor: colors.accent, flexDirection: 'row', alignItems: 'center' }}>
            <T v="titleMd" style={{ flex: 1 }}>{t('home.activeRide')}</T>
            <Button small kind="primary" title={t('home.openRide')} onPress={() => router.push(`/ride/${active.id}`)} />
          </Card>
        ) : null}
        {unrated && !active ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
            <T v="titleMd" style={{ flex: 1 }}>{t('home.rateLast')}</T>
            <Button small kind="outline" title={t('home.rateNow')} onPress={() => router.push({ pathname: '/ride/rate', params: { id: unrated } })} />
          </Card>
        ) : null}
        <Pressable onPress={startBooking} disabled={!!active} accessibilityRole="search"
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, borderRadius: radius.md, backgroundColor: colors.surfaceContainer, paddingHorizontal: space.md, opacity: active ? 0.5 : 1 }}>
          <Icon name="search" />
          <T v="titleLg" style={{ flex: 1 }}>{t('home.whereTo')}</T>
          <View style={{ backgroundColor: colors.background, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full }}><T v="labelMd">{t('home.now')}</T></View>
        </Pressable>
        <T v="labelMd" color={colors.onSurfaceVariant}>{place ? `${t('home.yourLocation')}: ${place.name}` : t('home.locating')}</T>
        <View style={{ backgroundColor: colors.successContainer, borderRadius: radius.md, padding: space.sm }}>
          <T v="labelMd" color={colors.onSuccessContainer}>{t('home.betaOffer', { min: 3 })}</T>
        </View>
      </View>
    </View>
  );
}
