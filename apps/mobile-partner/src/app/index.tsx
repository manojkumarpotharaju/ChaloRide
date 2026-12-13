import { Redirect } from 'expo-router';
import React from 'react';
import { ErrorView, Loading, Screen, useApp } from '@chaloride/app-kit';
import { usePartner } from '@/lib/partner';

/** Gate: language → login → name → partner type → vehicle → documents → status → home. */
export default function Index() {
  const { lang, token, me } = useApp();
  const { partner, error, refresh } = usePartner();
  if (!lang) return <Redirect href="/language" />;
  if (!token) return <Redirect href="/login" />;
  if (error) return <Screen><ErrorView error={error} onRetry={refresh} /></Screen>;
  if (!partner || !me) return <Screen><Loading /></Screen>;
  if (!me.profileComplete) return <Redirect href="/onboarding/name" />;
  if (!partner.partnerType) return <Redirect href="/onboarding/type" />;
  if (partner.status === 'draft' && !partner.vehicle) return <Redirect href="/onboarding/vehicle" />;
  if (partner.status === 'draft') return <Redirect href="/onboarding/documents" />;
  if (partner.status !== 'approved') return <Redirect href="/onboarding/status" />;
  return <Redirect href="/(tabs)" />;
}
