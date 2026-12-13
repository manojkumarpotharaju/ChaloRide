import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Pressable } from 'react-native';
import { AppBar, Button, Card, Icon, Screen, T, useApp } from '@chaloride/app-kit';
import { colors } from '@chaloride/shared';

/* 6.4 help & FAQs — no fixed refund-time promises */
export default function Help() {
  const router = useRouter();
  const { t, config } = useApp();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Screen footer={<><Button icon="support-agent" title={t('help.contact')} onPress={() => router.push('/support/new')} /><Button kind="ghost" title={t('help.myTickets')} onPress={() => router.push('/support')} /></>}>
      <AppBar title={t('help.title')} onBack={() => router.back()} />
      <T v="titleLg">{t('help.faq')}</T>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => setOpen(open === n ? null : n)}>
          <Card>
            <T v="titleMd">{t(`help.q${n}`)}</T>
            {open === n ? <T color={colors.onSurfaceVariant}>{t(`help.a${n}`)}</T> : null}
          </Card>
        </Pressable>
      ))}
      {config?.support.phone ? <Button kind="outline" icon="call" title={config.support.phone} onPress={() => Linking.openURL(`tel:${config.support.phone}`)} /> : null}
      {config?.support.email ? <Button kind="outline" icon="email" title={config.support.email} onPress={() => Linking.openURL(`mailto:${config.support.email}`)} /> : null}
      <Icon name="info-outline" color={colors.onSurfaceVariant} />
    </Screen>
  );
}
