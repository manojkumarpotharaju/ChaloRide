import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { AppBar, Badge, Button, Card, Divider, errMsg, KV, Option, Screen, T, useApp } from '@chaloride/app-kit';
import { colors, space, type RideView } from '@chaloride/shared';
import { useDraft } from '@/lib/draft';
import { inr, km, mins } from '@/lib/format';

/* 2.4 fare & payment. A ride is prepaid OR pay-the-driver, never both (fix 7). */
export default function Confirm() {
  const router = useRouter();
  const { t, api } = useApp();
  const d = useDraft();
  const [busy, setBusy] = useState(false);
  const opt = d.quote?.options.find((o) => o.vehicleType === d.vehicle);
  if (!d.quote || !opt) { router.back(); return null; }
  const f = opt.fare;
  const outstanding = d.quote.outstandingFeePaise;
  const request = async () => {
    setBusy(true);
    try {
      const ride = await api.post<RideView>('/rides', { quoteId: d.quote!.quoteId, vehicleType: opt.vehicleType, paymentMode: 'direct', couponCode: opt.coupon && !opt.coupon.error ? opt.coupon.code : undefined });
      router.replace(`/ride/${ride.id}`);
    } catch (e) {
      Alert.alert(t('fare.title'), errMsg(e));
      if ((e as { code?: string }).code === 'QUOTE_EXPIRED') router.back();
    } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button title={t('fare.request', { vehicle: t(`vehicles.${opt.vehicleType}`), amount: inr(f.totalPaise + outstanding) })} loading={busy} onPress={request} />}>
      <AppBar title={t('fare.title')} onBack={() => router.back()} />
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T v="titleMd">{t(`vehicles.${opt.vehicleType}`)}</T><Badge tone="primary" label={t('fare.upfront')} />
        </View>
        <KV k={t('fare.baseFare')} v={inr(f.baseFarePaise)} />
        <KV k={t('fare.distance', { km: km(f.billableDistanceM) })} v={inr(f.distanceChargePaise)} />
        {f.timeChargePaise > 0 ? <KV k={t('fare.time', { min: t('common.mins', { n: mins(f.durationS) }) })} v={inr(f.timeChargePaise)} /> : null}
        {f.minFareTopUpPaise > 0 ? <KV k={t('fare.minFare')} v={inr(f.minFareTopUpPaise)} /> : null}
        {f.surgeAmountPaise !== 0 ? <KV k={t('fare.surge', { x: (f.surgeX100 / 100).toFixed(1) })} v={inr(f.surgeAmountPaise)} /> : null}
        {f.poolDiscountPaise > 0 ? <KV k={t('fare.pool')} v={`−${inr(f.poolDiscountPaise)}`} color={colors.success} /> : null}
        {f.couponDiscountPaise > 0 ? <KV k={t('fare.coupon', { code: opt.coupon?.code ?? '' })} v={`−${inr(f.couponDiscountPaise)}`} color={colors.success} /> : null}
        {f.gstPaise > 0 ? <KV k={t('fare.gst', { rate: 5 })} v={inr(f.gstPaise)} /> : null}
        {f.roundingPaise !== 0 ? <KV k={t('fare.rounding')} v={inr(f.roundingPaise)} /> : null}
        {outstanding > 0 ? <KV k={t('fare.previousFee')} v={inr(outstanding)} color={colors.danger} /> : null}
        <Divider />
        <KV k={t('fare.total')} v={inr(f.totalPaise + outstanding)} bold />
        <T v="labelMd" color={colors.onSurfaceVariant}>{t('fare.driverGets', { amount: inr(f.driverSharePaise) })} · {t('fare.platformFee', { amount: inr(f.platformFeePaise) })}</T>
        {f.platformFeePaise === 0 ? <T v="labelMd" color={colors.success}>{t('fare.zeroFee')}</T> : null}
      </Card>
      <T v="titleMd">{t('fare.payment')}</T>
      <View style={{ gap: space.sm }}>
        <Option title={t('fare.payDirect')} body={t('fare.payDirectBody')} selected icon="payments" onPress={() => {}} />
        <Option title={t('fare.prepaid')} body={t('fare.prepaidSoon')} selected={false} disabled icon="qr-code-2" onPress={() => {}} />
      </View>
    </Screen>
  );
}
