import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { Icon, useApp } from '@chaloride/app-kit';
import { colors } from '@chaloride/shared';

export default function TabsLayout() {
  const { t, token, config } = useApp();
  if (!token) return <Redirect href="/login" />;
  const outstation = config?.flags.outstation !== false;
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.onSurfaceVariant, tabBarStyle: { height: 64, paddingBottom: 8 } }}>
      <Tabs.Screen name="index" options={{ title: t('tabs.home'), tabBarIcon: ({ color }) => <Icon name="home" color={String(color)} /> }} />
      <Tabs.Screen name="outstation" options={{ title: t('tabs.outstation'), href: outstation ? undefined : null, tabBarIcon: ({ color }) => <Icon name="commute" color={String(color)} /> }} />
      <Tabs.Screen name="rides" options={{ title: t('tabs.rides'), tabBarIcon: ({ color }) => <Icon name="receipt-long" color={String(color)} /> }} />
      <Tabs.Screen name="profile" options={{ title: t('tabs.profile'), tabBarIcon: ({ color }) => <Icon name="person" color={String(color)} /> }} />
    </Tabs>
  );
}
