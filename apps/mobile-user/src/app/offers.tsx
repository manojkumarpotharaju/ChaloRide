import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { AppBar, Button, Card, errMsg, Icon, Input, Loading, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, radius, space } from '@chaloride/shared';

interface Offer { code: string; title: string; description: string; scope: string; valid_to: string | null }

/* 6.5 offers & referrals — no wallet: rewards are coupons funded by a capped offer budget */
export default function Offers() {
  const router = useRouter();
  const { t, api } = useApp();
  const q = usePoll(() => api.get<{ coupons: Offer[]; referralCode: string; friendsInvited: number; friendsRode: number; wasReferred: boolean }>('/me/offers'), 0);
  const [code, setCode] = useState('');
  if (!q.data) return <Screen><AppBar title={t('offers.title')} onBack={() => router.back()} /><Loading /></Screen>;
  const d = q.data;
  return (
    <Screen>
      <AppBar title={t('offers.title')} onBack={() => router.back()} />
      <Card style={{ backgroundColor: colors.primary }}>
        <T v="titleLg" color={colors.onPrimary}>{t('offers.referTitle')}</T>
        <T color={colors.primaryContainer}>{t('offers.referBody')}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.background, borderRadius: radius.md, padding: space.sm }}>
          <T v="headlineMd" style={{ flex: 1, letterSpacing: 2 }}>{d.referralCode}</T>
          <Button small kind="ghost" icon="content-copy" title="" onPress={() => Clipboard.setStringAsync(d.referralCode)} />
        </View>
        <Button kind="accent" icon="share" title={t('offers.shareCode')} onPress={() => Share.share({ message: t('offers.shareText', { code: d.referralCode }) })} />
        <T v="labelMd" color={colors.primaryContainer}>{t('offers.invited', { n: d.friendsInvited, r: d.friendsRode })}</T>
      </Card>
      {!d.wasReferred ? (
        <Card>
          <T v="titleMd">{t('offers.enterCode')}</T>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}><Input value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" maxLength={16} /></View>
            <Button small title={t('offers.apply')} disabled={code.length < 4} onPress={async () => { try { await api.post('/me/referral', { code }); void q.refresh(); } catch (e) { Alert.alert(t('offers.title'), errMsg(e)); } }} />
          </View>
        </Card>
      ) : null}
      <T v="titleLg">{t('offers.perks')}</T>
      {(['perk1', 'perk2', 'perk3'] as const).map((k) => <View key={k} style={{ flexDirection: 'row', gap: space.sm }}><Icon name="celebration" color={colors.accent} /><T style={{ flex: 1 }}>{t(`offers.${k}`)}</T></View>)}
      <T v="titleLg">{t('offers.available')}</T>
      {d.coupons.length === 0 ? <T color={colors.onSurfaceVariant}>{t('offers.none')}</T> : d.coupons.map((c) => (
        <Card key={c.code} style={{ borderStyle: 'dashed', borderColor: colors.accent }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="titleMd" style={{ letterSpacing: 1 }}>{c.code}</T>
            <Button small kind="outline" icon="content-copy" title="" onPress={() => Clipboard.setStringAsync(c.code)} />
          </View>
          <T v="titleMd">{c.title}</T>
          <T color={colors.onSurfaceVariant}>{c.description}</T>
        </Card>
      ))}
    </Screen>
  );
}
