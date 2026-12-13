import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback } from 'react';
import { Linking, View } from 'react-native';
import { AppBar, Badge, Button, Card, Divider, Empty, Icon, Row, Screen, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, space } from '@chaloride/shared';

interface Contact { id: string; name: string; phone: string; relation: string | null; mode: 'auto_share' | 'sos_only' }

/* 6.2 safety centre — "Call 112" opens the dialer. There is no police integration (fix 5). */
export default function Safety() {
  const router = useRouter();
  const { t, api } = useApp();
  const q = usePoll(() => api.get<{ items: Contact[] }>('/me/contacts'), 0);
  useFocusEffect(useCallback(() => { void q.refresh(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const items = q.data?.items ?? [];
  return (
    <Screen>
      <AppBar title={t('safety.title')} onBack={() => router.back()} />
      <Card style={{ backgroundColor: colors.dangerContainer, borderColor: colors.danger }}>
        <T v="titleMd" color={colors.onDangerContainer}>{t('safety.call112Body')}</T>
        <Button kind="danger" icon="call" title={t('safety.call112')} onPress={() => Linking.openURL('tel:112')} />
      </Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T v="titleLg">{t('safety.contacts')}</T>
        {items.length < 5 ? <Button small kind="outline" icon="add" title={t('safety.addContact')} onPress={() => router.push('/contact')} /> : null}
      </View>
      {items.length === 0 ? <Empty icon="group-add" title={t('safety.noContacts')} /> : (
        <Card style={{ paddingVertical: 0 }}>
          {items.map((c, i) => (
            <View key={c.id}>
              {i > 0 ? <Divider /> : null}
              <Row icon="person" title={`${c.name}${c.relation ? ` (${c.relation})` : ''}`} subtitle={c.phone}
                right={<Badge tone={c.mode === 'auto_share' ? 'success' : 'neutral'} label={c.mode === 'auto_share' ? t('safety.autoShare') : t('safety.sosOnly')} />}
                onPress={() => router.push({ pathname: '/contact', params: { id: c.id, name: c.name, phone: c.phone.slice(3), relation: c.relation ?? '', mode: c.mode } })} />
            </View>
          ))}
        </Card>
      )}
      <T v="labelMd" color={colors.onSurfaceVariant}>{t('safety.maxContacts')}</T>
      <T v="titleLg">{t('safety.tips')}</T>
      {(['tip1', 'tip2', 'tip3'] as const).map((k) => (
        <View key={k} style={{ flexDirection: 'row', gap: space.sm }}><Icon name="verified-user" color={colors.success} /><T style={{ flex: 1 }}>{t(`safety.${k}`)}</T></View>
      ))}
    </Screen>
  );
}
