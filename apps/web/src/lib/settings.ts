import type { Language } from '@matruraksha/shared';
import { create } from 'zustand';
import { kvGet, kvSet } from './store/kv';

export interface AppSettings {
  apiBaseUrl: string;
  language: Language;
  /** Also send SOS SMS from the phone when the internet is available (redundancy). */
  deviceSmsParallel: boolean;
}

const DEFAULTS: AppSettings = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:4000',
  language: 'kn',
  deviceSmsParallel: true,
};

interface SettingsState extends AppSettings {
  loaded: boolean;
  load: () => Promise<void>;
  update: (patch: Partial<AppSettings>) => Promise<void>;
}

export const useSettings = create<SettingsState>((set, get) => ({
  ...DEFAULTS,
  loaded: false,
  load: async () => {
    const stored = await kvGet<Partial<AppSettings>>('settings', {});
    set({ ...DEFAULTS, ...stored, loaded: true });
  },
  update: async (patch) => {
    const next: AppSettings = { apiBaseUrl: get().apiBaseUrl, language: get().language, deviceSmsParallel: get().deviceSmsParallel, ...patch };
    next.apiBaseUrl = next.apiBaseUrl.replace(/\/+$/, '');
    set(next);
    await kvSet('settings', next);
  },
}));
