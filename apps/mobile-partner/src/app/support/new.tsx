import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { SupportNewScreen } from '@chaloride/app-kit';

/* 4.5 lost item & support / beta feedback */
export default function SupportNew() {
  const { rideId, bookingId, category } = useLocalSearchParams<{ rideId?: string; bookingId?: string; category?: string }>();
  const router = useRouter();
  return <SupportNewScreen onBack={() => router.back()} onSent={() => router.replace('/support')} rideId={rideId} bookingId={bookingId} initialCategory={category as never} />;
}
