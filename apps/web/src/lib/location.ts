import { Geolocation } from '@capacitor/geolocation';
import { isNative } from './platform';
import { kvGet, kvSet } from './store/kv';

export interface Fix {
  latitude: number;
  longitude: number;
  accuracy: number;
  at: string;
}

/** Best-effort location with a hard timeout. Falls back to the last fix (≤ 30 min old). Never throws. */
export async function getLocation(timeoutMs = 10_000): Promise<Fix | null> {
  const attempt = async (): Promise<Fix> => {
    if (isNative()) {
      const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 5 * 60_000 });
      return { latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, at: new Date(p.timestamp).toISOString() };
    }
    return new Promise<Fix>((resolve, reject) => {
      if (!('geolocation' in navigator)) return reject(new Error('unsupported'));
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, at: new Date(p.timestamp).toISOString() }),
        reject,
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 5 * 60_000 },
      );
    });
  };
  try {
    const fix = await Promise.race([attempt(), new Promise<never>((_, r) => setTimeout(() => r(new Error('timeout')), timeoutMs + 500))]);
    await kvSet('lastFix', fix);
    return fix;
  } catch {
    const last = await kvGet<Fix | null>('lastFix', null);
    if (last && Date.now() - new Date(last.at).getTime() < 30 * 60_000) return last;
    return null;
  }
}

export async function locationPermission(): Promise<'granted' | 'denied' | 'prompt'> {
  try {
    if (isNative()) {
      const s = await Geolocation.checkPermissions();
      return s.location === 'granted' ? 'granted' : s.location === 'denied' ? 'denied' : 'prompt';
    }
    const s = await navigator.permissions.query({ name: 'geolocation' });
    return s.state;
  } catch {
    return 'prompt';
  }
}

export async function requestLocationPermission(): Promise<void> {
  if (isNative()) await Geolocation.requestPermissions();
  else await getLocation(8000);
}
