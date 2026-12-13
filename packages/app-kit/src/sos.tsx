import React, { useRef, useState } from 'react';
import { Alert, Linking, Modal, Pressable, Share, View } from 'react-native';
import { useApp } from './context';
import { currentPosition } from './screens';
import { Button, errMsg, Icon, T } from './ui';
import { colors, radius, space } from '@chaloride/shared';

/**
 * SOS (3.4, 6.2): hold 2 s to raise. Then "Call 112" (opens the dialer, logged — no police integration, fix 5)
 * and "send live location" through the phone's share sheet (WhatsApp/SMS, free).
 */
export function SosButton({ rideId, bookingId }: { rideId?: string; bookingId?: string }) {
  const { t, api } = useApp();
  const [open, setOpen] = useState(false);
  const [sos, setSos] = useState<{ sosId: string; shareUrl: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const raise = async () => {
    try {
      const pos = await currentPosition().catch(() => null);
      const r = await api.post<{ sosId: string; shareUrl: string }>('/safety/sos', { rideId, bookingId, ...(pos ?? {}) });
      setSos(r);
    } catch (e) { Alert.alert(t('safety.sosTitle'), errMsg(e)); }
  };
  const startHold = () => {
    setProgress(0);
    timer.current = setInterval(() => setProgress((p) => {
      if (p >= 100) { if (timer.current) clearInterval(timer.current); void raise(); return 100; }
      return p + 5;
    }), 100);
  };
  const endHold = () => { if (timer.current) clearInterval(timer.current); if (!sos) setProgress(0); };
  const call112 = async () => {
    if (sos) await api.post(`/safety/sos/${sos.sosId}/action`, { action: 'call_112_tapped' }).catch(() => {});
    await Linking.openURL('tel:112');
  };
  const share = async () => {
    if (!sos) return;
    await Share.share({ message: t('safety.sosShareMessage', { url: sos.shareUrl }) });
    await api.post(`/safety/sos/${sos.sosId}/action`, { action: 'contacts_shared' }).catch(() => {});
  };

  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityLabel={t('ride.sos')}
        style={{ backgroundColor: colors.danger, borderRadius: radius.md, minHeight: 52, paddingHorizontal: space.lg, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}>
        <Icon name="sos" color={colors.onDanger} /><T v="labelLg" color={colors.onDanger}>{t('ride.sos')}</T>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <View style={{ backgroundColor: colors.background, padding: space.lg, gap: space.md, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg }}>
            <T v="headlineMd" color={colors.danger}>{t('safety.sosTitle')}</T>
            {!sos ? (
              <Pressable onPressIn={startHold} onPressOut={endHold} accessibilityLabel={t('safety.sosHold')}
                style={{ height: 72, borderRadius: radius.md, backgroundColor: colors.dangerContainer, overflow: 'hidden', justifyContent: 'center' }}>
                <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${progress}%`, backgroundColor: colors.danger }} />
                <T v="titleMd" center color={progress > 50 ? colors.onDanger : colors.onDangerContainer}>{t('safety.sosHold')}</T>
              </Pressable>
            ) : <T v="titleMd" color={colors.success}>{t('safety.sosRaised')}</T>}
            <Button kind="danger" icon="call" title={t('safety.call112')} onPress={call112} />
            <T v="labelMd" color={colors.onSurfaceVariant}>{t('safety.call112Body')}</T>
            {sos ? <Button kind="outline" icon="share-location" title={t('safety.sosShare')} onPress={share} /> : null}
            <Button kind="ghost" title={t('common.close')} onPress={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </>
  );
}

export async function shareTrip(api: ReturnType<typeof useApp>['api'], t: ReturnType<typeof useApp>['t'], ref: { rideId?: string; bookingId?: string }) {
  try {
    const r = await api.post<{ url: string }>('/safety/share', ref);
    await Share.share({ message: t('safety.shareMessage', { url: r.url }) });
  } catch (e) { Alert.alert(t('ride.share'), errMsg(e)); }
}
