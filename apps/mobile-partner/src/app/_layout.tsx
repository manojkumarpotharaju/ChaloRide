import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, appFonts, useApp } from '@chaloride/app-kit';
import '../lib/driver-location-task';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function Shell({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { ready } = useApp();
  useEffect(() => { if (ready && fontsLoaded) void SplashScreen.hideAsync().catch(() => {}); }, [ready, fontsLoaded]);
  if (!ready || !fontsLoaded) return null;
  return <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }} />;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(appFonts);
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppProvider app="partner"><Shell fontsLoaded={fontsLoaded || !!fontError} /></AppProvider>
    </SafeAreaProvider>
  );
}
