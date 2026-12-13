import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { AppBar, Badge, Button, Card, Divider, ErrorView, Icon, KV, Loading, Map, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { brand, colors, formatDate, formatTime, space, type RideView } from '@chaloride/shared';
import { formatPlate } from '@chaloride/core';
import { inr, km, mins } from '@/lib/format';

/* 4.1 receipt + 4.4 past trip detail. Shows the driver/platform split (MVAG 2025). Legal entity only from config. */
export default function Receipt() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<RideView & { receiptType?: string }>(`/rides/${id}/receipt`).catch(() => api.get<RideView>(`/rides/${id}`)), 0, [id]);
  const r = q.data;
  if (!r) return <Screen><AppBar title={t('receipt.title')} onBack={() => router.back()} />{q.error ? <ErrorView error={q.error} onRetry={q.refresh} /> : <Loading />}</Screen>;
  const f = r.fare;
  const l = lang ?? 'en';
  return (
    <Screen padded={false} footer={<Button kind="outline" icon="report-problem" title={t('receipt.report')} onPress={() => router.push({ pathname: '/support/new', params: { rideId: r.id, category: 'lost_item' } })} />}>
      <AppBar title={t('receipt.title')} onBack={() => router.dismissTo('/(tabs)/rides')} />
      <Map style={{ height: 180 }} polyline={r.polyline} markers={[{ id: 'p', kind: 'pickup', lat: r.pickup.lat, lng: r.pickup.lng }, { id: 'd', kind: 'drop', lat: r.drop.lat, lng: r.drop.lng }]} />
      <View style={{ padding: space.page, gap: space.md }}>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Icon name={r.state === 'COMPLETED' ? 'check-circle' : 'cancel'} size={40} color={r.state === 'COMPLETED' ? colors.success : colors.danger} />
          <T v="headlineLg">{inr(r.state === 'COMPLETED' ? r.totalPaise : r.cancelFeePaise)}</T>
          <Badge label={r.state === 'COMPLETED' ? t('receipt.paidDriver') : t('history.s_CANCELLED')} tone={r.state === 'COMPLETED' ? 'success' : 'danger'} />
        </View>
        <Card>
          <T v="labelMd" color={colors.onSurfaceVariant}>{(r as { receiptType?: string }).receiptType === 'tax_invoice' ? t('receipt.taxInvoice') : t('receipt.tripReceipt')} · {r.code}</T>
          <T v="labelMd" color={colors.onSurfaceVariant}>{formatDate(r.createdAt, l)} · {r.startedAt ? formatTime(r.startedAt, l) : ''}{r.completedAt ? ` – ${formatTime(r.completedAt, l)}` : ''}</T>
          <KV k={t('search.pickup')} v="" /><T>{r.pickup.address}</T>
          <KV k={t('search.drop')} v="" /><T>{r.drop.address}</T>
          {r.driver ? <T v="labelMd" color={colors.onSurfaceVariant}>{r.driver.name} · {r.vehicle ? formatPlate(r.vehicle.registrationNo) : ''} · {t(`vehicles.${r.vehicleType}`)}</T> : null}
        </Card>
        {r.state === 'COMPLETED' ? (
          <Card>
            <T v="titleMd">{t('receipt.fareBreakdown')}</T>
            <KV k={t('fare.baseFare')} v={inr(f.baseFarePaise)} />
            <KV k={t('fare.distance', { km: km(f.billableDistanceM) })} v={inr(f.distanceChargePaise)} />
            {f.timeChargePaise ? <KV k={t('fare.time', { min: t('common.mins', { n: mins(f.durationS) }) })} v={inr(f.timeChargePaise)} /> : null}
            {f.waitChargePaise ? <KV k={t('fare.waiting')} v={inr(f.waitChargePaise)} /> : null}
            {f.minFareTopUpPaise ? <KV k={t('fare.minFare')} v={inr(f.minFareTopUpPaise)} /> : null}
            {f.couponDiscountPaise ? <KV k={t('fare.coupon', { code: '' })} v={`−${inr(f.couponDiscountPaise)}`} color={colors.success} /> : null}
            {f.cgstPaise ? <KV k="CGST" v={inr(f.cgstPaise)} /> : null}
            {f.sgstPaise ? <KV k="SGST" v={inr(f.sgstPaise)} /> : null}
            {f.igstPaise ? <KV k="IGST" v={inr(f.igstPaise)} /> : null}
            {f.roundingPaise ? <KV k={t('fare.rounding')} v={inr(f.roundingPaise)} /> : null}
            {r.outstandingFeePaise ? <KV k={t('fare.previousFee')} v={inr(r.outstandingFeePaise)} /> : null}
            <Divider />
            <KV k={t('fare.total')} v={inr(r.totalPaise)} bold />
            <T v="labelMd" color={colors.onSurfaceVariant}>{t('fare.driverGets', { amount: inr(f.driverSharePaise) })} · {t('fare.platformFee', { amount: inr(f.platformFeePaise) })}</T>
          </Card>
        ) : null}
        {brand.legalEntity.name ? <T v="labelSm" color={colors.onSurfaceVariant} center>{brand.legalEntity.name}{brand.legalEntity.gstin ? ` · GSTIN ${brand.legalEntity.gstin}` : ''}</T> : null}
      </View>
    </Screen>
  );
}
