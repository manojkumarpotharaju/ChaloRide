import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import { Alert, Modal, View } from 'react-native';
import { Badge, Button, Card, errMsg, Icon, Map, T, useApp } from '@chaloride/app-kit';
import { colors, radius, space } from '@chaloride/shared';
import { useDriver } from '@/lib/driver';
import { inr, km, mins, VEHICLE_ICON } from '@/lib/format';

/* 8.2 incoming request — shows "Pay driver directly" or "Prepaid", never both (fix 7) */
export function OfferSheet() {
  const router = useRouter();
  const { t, api } = useApp();
  const { state, refresh } = useDriver();
  const offer = state?.offer;
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!offer) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    const tick = () => setLeft(Math.max(0, Math.round((new Date(offer.expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [offer?.rideId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!offer || state?.activeRide) return null;
  const accept = async () => {
    setBusy(true);
    try { await api.post(`/driver/offers/${offer.rideId}/accept`); await refresh(); router.push(`/ride/${offer.rideId}`); }
    catch (e) { Alert.alert(t('partner.newRequest', { vehicle: '' }), errMsg(e)); await refresh(); } finally { setBusy(false); }
  };
  const decline = async () => { await api.post(`/driver/offers/${offer.rideId}/decline`).catch(() => {}); await refresh(); };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={decline}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <View style={{ backgroundColor: colors.background, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.page, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name={VEHICLE_ICON[offer.vehicleType]} size={28} />
            <T v="titleLg" style={{ flex: 1 }}>{t('partner.newRequest', { vehicle: t(`vehicles.${offer.vehicleType}`) })}</T>
            <View style={{ width: 52, height: 52, borderRadius: 26, borderWidth: 3, borderColor: left < 6 ? colors.danger : colors.accent, alignItems: 'center', justifyContent: 'center' }}><T v="titleLg">{left}</T></View>
          </View>
          <Map style={{ height: 160, borderRadius: radius.md }} markers={[{ id: 'p', kind: 'pickup', lat: offer.pickup.lat, lng: offer.pickup.lng }, { id: 'd', kind: 'drop', lat: offer.drop.lat, lng: offer.drop.lng }]} />
          <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <T v="labelMd" color={colors.onSurfaceVariant}>{t('partner.estFare')}</T>
              <T v="headlineLg">{inr(offer.totalPaise)}</T>
              <T v="labelMd" color={colors.success}>{t('partner.youGet', { amount: inr(offer.driverSharePaise) })}</T>
            </View>
            <Badge tone={offer.paymentMode === 'prepaid' ? 'success' : 'accent'} label={offer.paymentMode === 'prepaid' ? t('common.paid') : t('fare.payDirect')} />
          </Card>
          <T v="labelMd" color={colors.onSurfaceVariant}>{t('partner.pickupAway', { km: km(offer.pickupDistanceM) })} · {t('partner.tripLen', { km: km(offer.tripDistanceM) })} · {mins(offer.tripDurationS)} min</T>
          <View style={{ gap: 4 }}>
            <T v="labelSm" color={colors.success}>{t('search.pickup')}</T><T v="titleMd">{offer.pickup.address}</T>
            <T v="labelSm" color={colors.danger}>{t('search.drop')}</T><T v="titleMd">{offer.drop.address}</T>
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button style={{ flex: 1 }} kind="outline" title={t('partner.decline')} onPress={decline} />
            <Button style={{ flex: 2 }} kind="success" title={t('partner.accept')} loading={busy} onPress={accept} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
