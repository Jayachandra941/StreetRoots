import Constants from 'expo-constants';
import * as Device from 'expo-device';
import {
  AndroidImportance,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from 'expo-notifications';
import { Platform } from 'react-native';
import { getClient } from './client';
import { sessionStorage } from './storage';

const pushTokenKey = 'streetroots-push-token';

export type NotificationPreferences = {
  likes: boolean;
  comments: boolean;
  messages: boolean;
  communities: boolean;
  events: boolean;
  push_enabled: boolean;
};

export const defaultNotificationPreferences: NotificationPreferences = {
  likes: true,
  comments: true,
  messages: true,
  communities: true,
  events: true,
  push_enabled: false,
};

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const { data, error } = await getClient()
    .from('notification_preferences')
    .select('likes,comments,messages,communities,events,push_enabled')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data ?? defaultNotificationPreferences;
}

export async function saveNotificationPreferences(
  userId: string,
  prefs: NotificationPreferences,
): Promise<NotificationPreferences> {
  const client = getClient();
  const cols = 'likes,comments,messages,communities,events,push_enabled';
  const updated = await client
    .from('notification_preferences')
    .update(prefs)
    .eq('user_id', userId)
    .select(cols)
    .maybeSingle();
  if (updated.error) throw updated.error;
  if (updated.data) return updated.data;

  const inserted = await client
    .from('notification_preferences')
    .insert({ user_id: userId, ...prefs })
    .select(cols)
    .single();
  if (!inserted.error) return inserted.data;
  if (inserted.error.code === '23505') {
    const retried = await client
      .from('notification_preferences')
      .update(prefs)
      .eq('user_id', userId)
      .select(cols)
      .single();
    if (retried.error) throw retried.error;
    return retried.data;
  }
  throw inserted.error;
}

export async function registerPushToken(token: string, deviceName?: string): Promise<void> {
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
  const trimmedToken = token.trim();
  const safeDeviceName = deviceName?.trim().slice(0, 80) || null;
  const { error } = await getClient().rpc('streetroots_register_push_token', {
    p_token: trimmedToken,
    p_platform: platform,
    p_device_name: safeDeviceName,
  });
  if (error) throw error;
  await sessionStorage.setItem(pushTokenKey, trimmedToken);
}

export async function unregisterPushToken(token: string): Promise<void> {
  const trimmedToken = token.trim();
  const { error } = await getClient().rpc('streetroots_unregister_push_token', {
    p_token: trimmedToken,
  });
  if (error) throw error;
  const saved = await sessionStorage.getItem(pushTokenKey);
  if (saved === trimmedToken) await sessionStorage.removeItem(pushTokenKey);
}

export async function unregisterSavedPushToken(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const saved = await sessionStorage.getItem(pushTokenKey);
  if (!saved) return false;
  await unregisterPushToken(saved);
  return true;
}

export type PushRegistrationStatus =
  | { status: 'unsupported_platform'; message: string }
  | { status: 'credentials_required'; message: string }
  | { status: 'permission_denied'; message: string }
  | { status: 'registered'; message: string; token: string };

function configuredEasProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const fromExtra = typeof extra?.eas?.projectId === 'string' ? extra.eas.projectId.trim() : '';
  const fromEas =
    typeof Constants.easConfig?.projectId === 'string' ? Constants.easConfig.projectId.trim() : '';
  return fromExtra || fromEas || null;
}

// Remote push requires a physical device, an EAS projectId, APNs (iOS), FCM v1 (Android),
// and deploying supabase/functions/send-push-notification with its Database Webhook.
export function pushCapabilityStatus(): Exclude<PushRegistrationStatus, { status: 'registered' | 'permission_denied' }> {
  if (Platform.OS === 'web') {
    return {
      status: 'unsupported_platform',
      message:
        'Web uses live in-app notifications. Mobile push notifications require an installed iOS or Android build.',
    };
  }
  if (!Device.isDevice) {
    return {
      status: 'unsupported_platform',
      message:
        'Remote push notifications require a physical iOS or Android device (not a simulator or emulator).',
    };
  }
  if (!configuredEasProjectId()) {
    return {
      status: 'credentials_required',
      message:
        'Native push SDK is installed, but remote delivery still requires an EAS projectId, Apple APNs key (iOS), Firebase FCM v1 credentials (Android), and deploying supabase/functions/send-push-notification.',
    };
  }
  return {
    status: 'credentials_required',
    message:
      'EAS projectId detected. Device delivery remains unverified until APNs/FCM v1 credentials, the Edge Function webhook, and a physical device test succeed.',
  };
}

export async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await setNotificationChannelAsync('streetroots-default', {
    name: 'StreetRoots updates',
    importance: AndroidImportance.DEFAULT,
    vibrationPattern: [0, 200, 150, 200],
    lightColor: '#174D38',
  });
}

export async function requestAndRegisterPushToken(): Promise<PushRegistrationStatus> {
  if (Platform.OS === 'web' || !Device.isDevice) {
    return pushCapabilityStatus();
  }
  const projectId = configuredEasProjectId();
  if (!projectId) {
    return pushCapabilityStatus();
  }
  await ensureAndroidNotificationChannel();
  const existing = await getPermissionsAsync();
  let status = existing.status;
  if (status !== 'granted') {
    const requested = await requestPermissionsAsync();
    status = requested.status;
  }
  if (status !== 'granted') {
    return {
      status: 'permission_denied',
      message: 'Notification permission was denied in system settings.',
    };
  }
  const tokenResult = await getExpoPushTokenAsync({ projectId });
  await registerPushToken(tokenResult.data, Device.modelName ?? undefined);
  return {
    status: 'registered',
    token: tokenResult.data,
    message:
      'Device token registered. End-to-end delivery requires deploying supabase/functions/send-push-notification with APNs/FCM credentials.',
  };
}

export async function refreshPushTokenIfEnabled(userId: string): Promise<void> {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  const projectId = configuredEasProjectId();
  if (!projectId) return;
  const prefs = await getNotificationPreferences(userId);
  if (!prefs.push_enabled) return;
  const permission = await getPermissionsAsync();
  if (permission.status !== 'granted') return;
  await ensureAndroidNotificationChannel();
  const tokenResult = await getExpoPushTokenAsync({ projectId });
  await registerPushToken(tokenResult.data, Device.modelName ?? undefined);
}
