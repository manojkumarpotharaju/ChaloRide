import { API_URL, getStoredAuthToken, getStoredLanguage } from '@chaloride/app-kit';
import { colors, createApi, translate } from '@chaloride/shared';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

export const DRIVER_LOCATION_TASK = 'chaloride-partner-location';

const api = createApi({ baseUrl: API_URL, getToken: getStoredAuthToken, timeoutMs: 4000 });

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(DRIVER_LOCATION_TASK, async ({ data, error }) => {
  if (process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY === 'true') return;
  if (error) {
    console.error('Background driver location task failed.', error);
    return;
  }
  const locations = data?.locations;
  const position = locations?.[locations.length - 1];
  if (!position) return;

  try {
    await api.post('/driver/location', {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      heading: position.coords.heading != null && position.coords.heading >= 0 ? position.coords.heading : undefined,
      speedKmh: position.coords.speed != null && position.coords.speed >= 0 ? Math.round(position.coords.speed * 3.6) : undefined,
    });
  } catch (updateError) {
    console.error('Could not send background driver location update.', updateError);
  }
});

export async function startDriverLocationUpdates() {
  if (process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY === 'true') return;
  if (Platform.OS === 'web' || !(await TaskManager.isAvailableAsync())) {
    throw new Error('Background location requires a development build.');
  }

  const foreground = await Location.getForegroundPermissionsAsync();
  const background = await Location.getBackgroundPermissionsAsync();
  if (!foreground.granted || !background.granted) {
    throw new Error('Background location permission is required.');
  }

  if (await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK)) return;

  const lang = await getStoredLanguage();
  await Location.startLocationUpdatesAsync(DRIVER_LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 5000,
    distanceInterval: 10,
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    ...(Platform.OS === 'android'
      ? {
          foregroundService: {
            notificationTitle: translate(lang, 'partner.locationServiceTitle'),
            notificationBody: translate(lang, 'partner.locationServiceBody'),
            notificationColor: colors.primary,
          },
        }
      : {}),
  });
}

export async function stopDriverLocationUpdates() {
  if (Platform.OS === 'web' || !(await TaskManager.isAvailableAsync())) return;
  if (await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(DRIVER_LOCATION_TASK);
  }
}
