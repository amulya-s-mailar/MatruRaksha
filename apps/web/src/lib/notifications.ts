import { LocalNotifications } from '@capacitor/local-notifications';
import { isNative } from './platform';
import { effectiveDue, type Reminder } from './reminders';
import { kvGet, kvSet } from './store/kv';

const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 2_000_000_000;
};

export async function setupChannels(): Promise<void> {
  if (!isNative()) return;
  try {
    await LocalNotifications.createChannel({ id: 'reminders', name: 'Reminders', importance: 4, visibility: 1, vibration: true });
    await LocalNotifications.createChannel({ id: 'sos_alerts', name: 'Emergency alerts', importance: 5, visibility: 1, vibration: true, lights: true, lightColor: '#DC2626' });
  } catch {
    /* older Android */
  }
}

export async function notificationPermission(): Promise<'granted' | 'denied' | 'prompt'> {
  if (isNative()) {
    const s = await LocalNotifications.checkPermissions();
    return s.display === 'granted' ? 'granted' : s.display === 'denied' ? 'denied' : 'prompt';
  }
  if (!('Notification' in window)) return 'denied';
  return Notification.permission === 'default' ? 'prompt' : (Notification.permission as 'granted' | 'denied');
}

export async function requestNotificationPermission(): Promise<void> {
  if (isNative()) await LocalNotifications.requestPermissions();
  else if ('Notification' in window) await Notification.requestPermission();
}

/** Shows an immediate notification (used for SOS alerts reaching the ASHA app and due reminders on web). */
export async function notifyNow(title: string, body: string, opts: { channelId?: string; id?: string } = {}): Promise<void> {
  try {
    if (isNative()) {
      await LocalNotifications.schedule({ notifications: [{ id: hash(opts.id ?? `${Date.now()}`), title, body, channelId: opts.channelId ?? 'reminders' }] });
    } else if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, tag: opts.id });
    }
  } catch {
    /* in-app banners still show */
  }
}

/**
 * Re-schedules OS notifications for all active reminders. Works with no internet: Android's alarm
 * manager fires them even when the app is closed. (Browsers can only notify while the PWA is open.)
 */
export async function scheduleReminders(reminders: Reminder[], label: (r: Reminder) => { title: string; body: string }): Promise<void> {
  if (!isNative()) return;
  try {
    if ((await notificationPermission()) !== 'granted') return;
    const previous = await kvGet<number[]>('scheduledNotificationIds', []);
    if (previous.length) await LocalNotifications.cancel({ notifications: previous.map((id) => ({ id })) });
    const ids: number[] = [];
    const notifications = [];
    for (const r of reminders.filter((x) => x.status === 'ACTIVE')) {
      const [hour, minute] = r.timeOfDay.split(':').map(Number);
      const { title, body } = label(r);
      const id = hash(r.id);
      if (r.scheduleType === 'DAILY') notifications.push({ id, title, body, channelId: 'reminders', schedule: { on: { hour, minute }, allowWhileIdle: true } });
      else if (r.scheduleType === 'WEEKLY') notifications.push({ id, title, body, channelId: 'reminders', schedule: { on: { weekday: new Date(r.nextDueAt).getDay() + 1, hour, minute }, allowWhileIdle: true } });
      else if (new Date(r.nextDueAt) > new Date()) notifications.push({ id, title, body, channelId: 'reminders', schedule: { at: new Date(r.nextDueAt), allowWhileIdle: true } });
      else continue;
      ids.push(id);
      const due = effectiveDue(r);
      if (r.snoozedUntil && due === r.snoozedUntil && new Date(due) > new Date()) {
        const sid = hash(`${r.id}:snooze`);
        notifications.push({ id: sid, title, body, channelId: 'reminders', schedule: { at: new Date(due), allowWhileIdle: true } });
        ids.push(sid);
      }
    }
    if (notifications.length) await LocalNotifications.schedule({ notifications });
    await kvSet('scheduledNotificationIds', ids);
  } catch {
    /* reminders remain visible in-app */
  }
}
