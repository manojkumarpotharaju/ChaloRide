import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppBar, Button, Card, Empty, ErrorView, Icon, Input, Loading, Map, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, radius, space, type QuoteRes } from '@chaloride/shared';
import { setDraft, useDraft } from '@/lib/draft';
import { inr, km, mins, VEHICLE_ICON } from '@/lib/format';

/* 2.3 choose vehicle (only types enabled for the city; bike only where admin enabled it — fix 10) */
export default function Choose() {
  const router = useRouter();
  const { t, api } = useApp();
  const d = useDraft();
  const [quote, setQuote] = useState<QuoteRes | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [code, setCode] = useState(d.coupon ?? '');
  const [selected, setSelected] = useState(d.vehicle);
  const load = useCallback(async (coupon?: string) => {
    if (!d.pickup || !d.drop) return;
    setError(null);
    try {
      const q = await api.post<QuoteRes>('/rides/quote', { pickup: d.pickup, drop: d.drop, couponCode: coupon || undefined });
      setQuote(q); setDraft({ quote: q, coupon: coupon || undefined });
      if (!selected || !q.options.some((o) => o.vehicleType === selected)) setSelected(q.options[0]?.vehicleType);
    } catch (e) { setError(e); }
  }, [api, d.pickup, d.drop, selected]);
  useEffect(() => { void load(d.coupon); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <Screen><AppBar title={t('vehicles.title')} onBack={() => router.back()} /><ErrorView error={error} onRetry={() => load(code)} /></Screen>;
  if (!quote) return <Screen><AppBar title={t('vehicles.title')} onBack={() => router.back()} /><Loading /></Screen>;
  const opt = quote.options.find((o) => o.vehicleType === selected);
  const couponInfo = quote.options.find((o) => o.coupon)?.coupon;

  return (
    <Screen padded={false} footer={opt ? <Button title={t('vehicles.continueWith', { amount: inr(opt.fare.totalPaise + quote.outstandingFeePaise) })} onPress={() => { setDraft({ vehicle: opt.vehicleType }); router.push('/ride/confirm'); }} /> : null}>
      <AppBar title={t('vehicles.title')} onBack={() => router.back()} />
      <Map style={{ height: 200 }} polyline={quote.polyline} markers={[{ id: 'p', kind: 'pickup', lat: d.pickup!.lat, lng: d.pickup!.lng }, { id: 'd', kind: 'drop', lat: d.drop!.lat, lng: d.drop!.lng }]} />
      <View style={{ padding: space.page, gap: space.sm }}>
        <T v="labelMd" color={colors.onSurfaceVariant}>{t('vehicles.trip', { km: km(quote.distanceM), min: mins(quote.durationS) })}</T>
        {quote.options.length === 0 ? <Empty icon="no-crash" title={t('vehicles.noneNearby')} /> : quote.options.map((o) => {
          const on = o.vehicleType === selected;
          return (
            <Pressable key={o.vehicleType} onPress={() => setSelected(o.vehicleType)} accessibilityRole="radio" accessibilityState={{ selected: on }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: on ? 2 : 1, borderColor: on ? colors.primary : colors.outlineVariant, backgroundColor: on ? colors.primaryContainer : colors.surfaceCard }}>
              <Icon name={VEHICLE_ICON[o.vehicleType]} size={32} />
              <View style={{ flex: 1 }}>
                <T v="titleMd">{t(`vehicles.${o.vehicleType}`)}</T>
                <T v="labelMd" color={colors.onSurfaceVariant}>{o.etaMin ? t('vehicles.away', { n: o.etaMin }) : t('vehicles.noneNearby')} · {t(`vehicles.${o.vehicleType === 'auto_pool' || o.vehicleType === 'cab_pool' ? 'poolDesc' : `${o.vehicleType}Desc`}`)}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T v="titleLg">{inr(o.fare.totalPaise)}</T>
                {o.fare.couponDiscountPaise > 0 ? <T v="labelSm" color={colors.success} style={{ textDecorationLine: 'line-through' }}>{inr(o.fare.farePaise)}</T> : null}
              </View>
            </Pressable>
          );
        })}
        <Card>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Input label={t('vehicles.coupon')} value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" maxLength={16} /></View>
            {d.coupon ? <Button small kind="outline" title={t('vehicles.removeCoupon')} onPress={() => { setCode(''); void load(undefined); }} />
              : <Button small kind="accent" title={t('vehicles.applyCoupon')} disabled={code.length < 4} onPress={() => load(code)} />}
          </View>
          {couponInfo?.error ? <T color={colors.danger}>{couponInfo.error}</T> : null}
          {couponInfo && !couponInfo.error && opt?.coupon?.discountPaise ? <T color={colors.success}>{t('vehicles.couponApplied', { code: couponInfo.code, amount: inr(opt.coupon.discountPaise) })}</T> : null}
        </Card>
      </View>
    </Screen>
  );
}
