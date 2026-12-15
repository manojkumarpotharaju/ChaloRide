import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, View } from 'react-native';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, BetaBanner, Button, Card, currentPosition, errMsg, Icon, Map, OfflineBanner, registerPush, T, useApp } from '@chaloride/app-kit';
import { colors, radius, space } from '@chaloride/shared';
import { useDriver } from '@/lib/driver';
import { startDriverLocationUpdates, stopDriverLocationUpdates } from '@/lib/driver-location-task';
import { usePartner } from '@/lib/partner';
import { inr } from '@/lib/format';

/* 8.1 partner home — online toggle, today's earnings, map */
export default function Home() {
  const router = useRouter();
  const { t, api, token } = useApp();
  const { state, refresh, error, trackingError } = useDriver();
  const { partner } = usePartner();
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { currentPosition().then(setPos).catch(() => {}); }, []);
  useEffect(() => { if (token) void registerPush(api); }, [api, token]);
  const online = !!state?.online;
  const requestBackgroundLocation = () => new Promise<boolean>((resolve) => {
    Alert.alert(t('partner.locationPermissionTitle'), t('partner.locationPermissionBody'), [
      { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(false) },
      {
        text: t('common.continue'),
        onPress: async () => {
          try {
            const permission = await Location.requestBackgroundPermissionsAsync();
            if (permission.granted) { resolve(true); return; }
            const actions = [
              { text: t('common.cancel'), style: 'cancel' as const, onPress: () => resolve(false) },
              {
                text: t('partner.openSettings'),
                onPress: () => {
                  resolve(false);
                  void Linking.openSettings().catch((settingsError) => {
                    console.error('Could not open location settings.', settingsError);
                    Alert.alert(t('partner.locationTrackingError'), t('partner.locationTrackingFailed'));
                  });
                },
              },
            ];
            Alert.alert(
              t('partner.locationPermissionRequiredTitle'),
              t('partner.locationPermissionRequiredBody'),
              permission.canAskAgain ? [{ text: t('common.done'), onPress: () => resolve(false) }] : actions,
              { cancelable: false },
            );
          } catch (permissionError) {
            console.error('Could not request background location permission.', permissionError);
            resolve(false);
            Alert.alert(t('partner.locationTrackingError'), t('partner.locationTrackingFailed'));
          }
        },
      },
    ], { cancelable: false });
  });
  const toggle = async () => {
    setBusy(true);
    try {
      if (online) {
        await stopDriverLocationUpdates();
        try {
          await api.post('/driver/offline');
        } catch (offlineError) {
          try {
            await startDriverLocationUpdates();
          } catch (restartError) {
            console.error('Could not resume location tracking after the offline request failed.', restartError);
          }
          throw offlineError;
        }
      } else {
        if (process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY !== 'true') {
          const foreground = await Location.requestForegroundPermissionsAsync();
          if (!foreground.granted) { Alert.alert(t('errors.location')); return; }
          if (!(await requestBackgroundLocation())) return;
        }
        const p = pos ?? (await currentPosition());
        if (!p) { Alert.alert(t('errors.location')); return; }
        await api.post('/driver/online', p);
        try {
          await startDriverLocationUpdates();
        } catch (trackingStartError) {
          console.error('Could not start location tracking after going online.', trackingStartError);
          try {
            await api.post('/driver/offline');
            await refresh();
          } catch (rollbackError) {
            console.error('Could not roll back online status after location tracking failed.', rollbackError);
            Alert.alert(t('partner.locationTrackingError'), t('partner.locationTrackingRollbackFailed'));
            return;
          }
          Alert.alert(t('partner.locationTrackingError'), t('partner.locationTrackingFailed'));
          return;
        }
      }
      await refresh();
    } catch (e) { Alert.alert(t('partner.cannotGoOnline'), errMsg(e)); } finally { setBusy(false); }
  };
  const blockers = state?.blockers ?? [];
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.primary }}>
        <BetaBanner />
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: space.md, gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <T v="titleLg" color={colors.onPrimary}>ChaloRide Partner</T>
            <T v="labelMd" color={colors.accent}>{t('partner.zeroFee')}</T>
          </View>
          <Pressable onPress={() => router.push('/notifications')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="notifications" color={colors.onPrimary} /></Pressable>
          <Badge tone={online ? 'success' : 'neutral'} label={online ? t('partner.online') : t('partner.offline')} />
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md, paddingBottom: space.md }}>
          <Card style={{ flex: 1, backgroundColor: colors.primaryContainer }}><T v="labelSm">{t('partner.todayEarnings')}</T><T v="headlineMd">{inr(state?.today.earnedPaise ?? 0)}</T></Card>
          <Card style={{ flex: 1, backgroundColor: colors.primaryContainer }}><T v="labelSm">{t('tabs.trips')}</T><T v="headlineMd">{t('partner.tripsToday', { n: state?.today.trips ?? 0 })}</T></Card>
        </View>
      </SafeAreaView>
      <OfflineBanner error={error} />
      {trackingError ? (
        <Card style={{ borderColor: colors.danger }}>
          <T v="labelMd" color={colors.danger}>{t('partner.locationTrackingFailed')}</T>
        </Card>
      ) : null}
      <Map style={{ flex: 1 }} center={pos ?? undefined} fit={false} zoom={15} markers={pos ? [{ id: 'me', kind: online ? 'driver' : 'me', lat: pos.lat, lng: pos.lng }] : []} />
      <View style={{ padding: space.page, gap: space.sm, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, marginTop: -16, backgroundColor: colors.background }}>
        {state?.activeRide ? (
          <Card style={{ backgroundColor: colors.accentContainer, borderColor: colors.accent, flexDirection: 'row', alignItems: 'center' }}>
            <T v="titleMd" style={{ flex: 1 }}>{t('home.activeRide')}</T>
            <Button small title={t('home.openRide')} onPress={() => router.push(`/ride/${state.activeRide!.id}`)} />
          </Card>
        ) : null}
        {partner?.foundingPartnerNumber ? <Badge tone="accent" label={t('partner.foundingPartner', { n: partner.foundingPartnerNumber })} /> : null}
        {blockers.length && !online ? (
          <Card style={{ borderColor: colors.danger }}>
            <T v="titleMd" color={colors.danger}>{blockers.includes('outstation_only') ? t('partner.outstationOnly') : t('partner.cannotGoOnline')}</T>
            {blockers.some((b) => b.startsWith('doc_')) ? <Button small kind="outline" title={t('partner.fixDocs')} onPress={() => router.push('/onboarding/status')} /> : null}
          </Card>
        ) : null}
        <T v="labelMd" color={colors.onSurfaceVariant} center>{online ? `${t('partner.waiting')} · ${t('partner.keepOpen')}` : ''}</T>
        <Button kind={online ? 'outline' : 'success'} icon={online ? 'power-settings-new' : 'radar'} title={online ? t('partner.goOffline') : t('partner.goOnline')} loading={busy} disabled={!online && blockers.length > 0} onPress={toggle} />
      </View>
    </View>
  );
}
