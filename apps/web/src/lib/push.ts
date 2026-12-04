import { PushNotifications } from '@capacitor/push-notifications';
import { api } from './api';
import { isNative } from './platform';

/** FCM registration — only when the build enables it (requires google-services.json). Optional; app works without. */
export async function registerPush(): Promise<void> {
  if (!isNative() || import.meta.env.VITE_PUSH_ENABLED !== 'true') return;
  try {
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') return;
    await PushNotifications.addListener('registration', (t) => {
      void api('/api/notifications/device-token', { method: 'POST', body: { token: t.value, platform: 'android' } }).catch(() => undefined);
    });
    await PushNotifications.register();
  } catch {
    /* push unavailable */
  }
}
