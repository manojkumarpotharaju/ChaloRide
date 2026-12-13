import { Redirect, Tabs } from 'expo-router';
import React from 'react';
import { Icon, useApp } from '@chaloride/app-kit';
import { colors } from '@chaloride/shared';
import { OfferSheet } from '@/components/OfferSheet';
import { DriverProvider } from '@/lib/driver';
import { usePartner } from '@/lib/partner';

/* Partner bottom navigation gets a Profile tab (fix 11); Outstation only for car partners. */
export default function TabsLayout() {
  const { t, token } = useApp();
  const { partner } = usePartner();
  if (!token) return <Redirect href="/login" />;
  const showOutstation = !!partner?.canPublishOutstation && partner.outstationEnabled;
  const icon = (name: React.ComponentProps<typeof Icon>['name']) => ({ color }: { color: unknown }) => <Icon name={name} color={String(color)} />;
  return (
    <DriverProvider>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.onSurfaceVariant, tabBarStyle: { height: 64, paddingBottom: 8 } }}>
        <Tabs.Screen name="index" options={{ title: t('tabs.home'), tabBarIcon: icon('home') }} />
        <Tabs.Screen name="outstation" options={{ title: t('tabs.outstation'), href: showOutstation ? undefined : null, tabBarIcon: icon('commute') }} />
        <Tabs.Screen name="earnings" options={{ title: t('tabs.earnings'), tabBarIcon: icon('bar-chart') }} />
        <Tabs.Screen name="payouts" options={{ title: t('tabs.payouts'), tabBarIcon: icon('account-balance-wallet') }} />
        <Tabs.Screen name="profile" options={{ title: t('tabs.profile'), tabBarIcon: icon('person') }} />
      </Tabs>
      <OfferSheet />
    </DriverProvider>
  );
}
