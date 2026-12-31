import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Notice, Page } from '@/components/layout';
import { Copy } from '@/components/ui';
import {
  defaultNotificationPreferences,
  getNotificationPreferences,
  pushCapabilityStatus,
  requestAndRegisterPushToken,
  saveNotificationPreferences,
  unregisterPushToken,
  unregisterSavedPushToken,
  type NotificationPreferences,
} from '@/services/supabase/push';
import { useAuth } from '@/state/AuthProvider';
import { colors } from '@/theme/tokens.json';

const items: { key: keyof NotificationPreferences; label: string; description: string }[] = [
  { key: 'likes', label: 'Likes', description: 'When someone likes your activity post.' },
  { key: 'comments', label: 'Comments & replies', description: 'New comments and replies on your posts.' },
  { key: 'messages', label: 'Direct messages', description: 'Private messages from neighbours.' },
  { key: 'communities', label: 'Communities', description: 'Joins, leaves, and owner announcements.' },
  { key: 'events', label: 'Events', description: 'Community events, RSVPs, updates, and cancellations.' },
];

export default function NotificationPreferencesScreen() {
  const { access } = useAuth();
  const userId = access.stage === 'ready' ? access.id : null;
  const [prefs, setPrefs] = useState<NotificationPreferences>(defaultNotificationPreferences);
  const [loading, setLoading] = useState(!!userId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [pushMessage, setPushMessage] = useState('');
  const [registeredToken, setRegisteredToken] = useState<string | null>(null);
  const capability = pushCapabilityStatus();

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void getNotificationPreferences(userId).then(
      (loaded) => {
        if (active) {
          setPrefs(loaded);
          setLoadFailed(false);
          setLoading(false);
        }
      },
      () => {
        if (active) {
          setError('Could not load notification preferences. Try again.');
          setLoadFailed(true);
          setLoading(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [reloadKey, userId]);

  async function toggle(key: keyof NotificationPreferences, value: boolean) {
    if (!userId || saving) return;
    const prev = prefs;
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    setSaving(true);
    setError('');
    try {
      await saveNotificationPreferences(userId, next);
      if (key === 'push_enabled') {
        if (value) {
          const reg = await requestAndRegisterPushToken();
          setPushMessage(reg.message);
          if (reg.status === 'registered') setRegisteredToken(reg.token);
        } else if (registeredToken) {
          await unregisterPushToken(registeredToken);
          setRegisteredToken(null);
          setPushMessage('This device token was removed from push delivery.');
        } else if (await unregisterSavedPushToken()) {
          setPushMessage('This device token was removed from push delivery.');
        } else {
          setPushMessage('');
        }
      }
    } catch {
      setPrefs(prev);
      setError('Could not save your preference. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page title="Notification preferences" detail>
      {!userId ? (
        <Notice
          title="Sign in required"
          message="Notification preferences are available when signed in."
        />
      ) : (
        <>
          <Notice
            title={
              capability.status === 'unsupported_platform'
                ? 'Live in-app notifications active'
                : 'Push setup required for delivery'
            }
            message={pushMessage || capability.message}
          />
          {!!error && (
            <Notice
              title={loadFailed ? 'Preferences unavailable' : 'Update failed'}
              message={error}
              action={
                loadFailed
                  ? {
                      label: 'Retry',
                      onPress: () => {
                        setError('');
                        setLoading(true);
                        setReloadKey((value) => value + 1);
                      },
                    }
                  : undefined
              }
            />
          )}
          <Copy variant="small" tone="muted" className="px-1">
            Each category switch turns off future in-app notifications and mobile push delivery for that type. Existing notifications stay in your inbox, and unread message counts remain accurate even if message notifications are turned off.
          </Copy>
          <View className="rounded-card bg-white px-4">
            <View className="flex-row items-center gap-3 border-b border-line py-4">
              <View className="flex-1 gap-0.5">
                <Copy variant="label">Push notifications</Copy>
                <Copy variant="small" tone="muted">
                  Master switch for mobile push delivery (once configured on an installed device build). It does not turn off in-app notifications.
                </Copy>
              </View>
              <Switch
                accessibilityLabel="Enable push notifications"
                value={prefs.push_enabled}
                disabled={loading || saving}
                onValueChange={(value) => void toggle('push_enabled', value)}
                trackColor={{ false: colors.line, true: colors.sage }}
                thumbColor={prefs.push_enabled ? colors.forest : colors.white}
              />
            </View>
            {items.map((item, index) => (
              <View
                key={item.key}
                className="flex-row items-center gap-3 py-4"
                style={{ borderTopWidth: index ? 1 : 0, borderColor: colors.line }}
              >
                <View className="flex-1 gap-0.5">
                  <Copy variant="label">{item.label}</Copy>
                  <Copy variant="small" tone="muted">{item.description}</Copy>
                </View>
                <Switch
                  accessibilityLabel={item.label}
                  value={prefs[item.key]}
                  disabled={loading || saving}
                  onValueChange={(value) => void toggle(item.key, value)}
                  trackColor={{ false: colors.line, true: colors.sage }}
                  thumbColor={prefs[item.key] ? colors.forest : colors.white}
                />
              </View>
            ))}
          </View>
        </>
      )}
    </Page>
  );
}
