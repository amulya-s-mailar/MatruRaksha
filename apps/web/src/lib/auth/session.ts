import { normalizePhone, type AuthResponse, type AuthUser } from '@matruraksha/shared';
import { create } from 'zustand';
import { api, ApiError, configureApi } from '../api';
import { kvDelete, kvGet, kvSet } from '../store/kv';
import { wipeLocalData } from '../store/records';
import { checkVerifier, createVerifier, type Verifier } from './crypto';

/** How long the app may be used offline after the last successful contact with the server. */
export const OFFLINE_SESSION_DAYS = 30;

interface StoredSession {
  token: string | null;
  expiresAt: string | null;
  user: AuthUser;
  lastValidatedAt: string;
}

interface OfflineCredential {
  phone: string;
  verifier: Verifier;
  user: AuthUser;
}

type Status = 'loading' | 'anonymous' | 'authenticated';

interface SessionState {
  status: Status;
  user: AuthUser | null;
  token: string | null;
  /** Logged in with on-device credentials; server sync needs an online login. */
  offlineOnly: boolean;
  /** The server rejected the token (expired / revoked). Local data stays usable. */
  needsReauth: boolean;
  bootstrap: () => Promise<void>;
  login: (phone: string, password: string) => Promise<{ offline: boolean }>;
  logout: () => Promise<void>;
  markNeedsReauth: () => void;
  refreshUser: () => Promise<void>;
}

const daysSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 86400_000;

export const useSession = create<SessionState>((set, get) => ({
  status: 'loading',
  user: null,
  token: null,
  offlineOnly: false,
  needsReauth: false,

  bootstrap: async () => {
    const s = await kvGet<StoredSession | null>('session', null);
    if (!s || daysSince(s.lastValidatedAt) > OFFLINE_SESSION_DAYS) {
      set({ status: 'anonymous', user: null, token: null });
      return;
    }
    const tokenExpired = !s.expiresAt || new Date(s.expiresAt) < new Date();
    set({ status: 'authenticated', user: s.user, token: tokenExpired ? null : s.token, offlineOnly: !s.token || tokenExpired, needsReauth: tokenExpired && !!s.token });
  },

  login: async (phoneInput, password) => {
    const phone = normalizePhone(phoneInput);
    try {
      const res = await api<AuthResponse>('/api/auth/login', { method: 'POST', body: { phone, password }, auth: false, timeoutMs: 20_000 });
      const previous = await kvGet<OfflineCredential | null>('offlineCredential', null);
      // A different person logging in on a shared phone must never see the previous user's records.
      if (previous && previous.user.id !== res.user.id) await wipeLocalData();
      await kvSet<StoredSession>('session', { token: res.token, expiresAt: res.expiresAt, user: res.user, lastValidatedAt: new Date().toISOString() });
      await kvSet<OfflineCredential>('offlineCredential', { phone, verifier: await createVerifier(password), user: res.user });
      set({ status: 'authenticated', user: res.user, token: res.token, offlineOnly: false, needsReauth: false });
      return { offline: false };
    } catch (e) {
      if (!(e instanceof ApiError) || !e.isNetwork) throw e;
      // No connection: fall back to the verifier saved at the last successful online login.
      const cred = await kvGet<OfflineCredential | null>('offlineCredential', null);
      if (!cred || cred.phone !== phone) throw new ApiError(0, 'OFFLINE_LOGIN_UNAVAILABLE');
      if (!(await checkVerifier(password, cred.verifier))) throw new ApiError(401, 'INVALID_CREDENTIALS');
      const prev = await kvGet<StoredSession | null>('session', null);
      await kvSet<StoredSession>('session', { token: null, expiresAt: null, user: cred.user, lastValidatedAt: prev?.lastValidatedAt ?? new Date().toISOString() });
      set({ status: 'authenticated', user: cred.user, token: null, offlineOnly: true, needsReauth: false });
      return { offline: true };
    }
  },

  logout: async () => {
    if (get().token) {
      try {
        await api('/api/auth/logout', { method: 'POST', timeoutMs: 5000 });
      } catch {
        /* offline: the server session simply expires */
      }
    }
    // Local records and the offline verifier stay so the same person can sign back in without internet.
    await kvDelete('session');
    set({ status: 'anonymous', user: null, token: null, offlineOnly: false, needsReauth: false });
  },

  markNeedsReauth: () => set({ needsReauth: true, token: null }),

  refreshUser: async () => {
    if (!get().token) return;
    const { user } = await api<{ user: AuthUser }>('/api/auth/me');
    const s = await kvGet<StoredSession | null>('session', null);
    if (s) await kvSet<StoredSession>('session', { ...s, user, lastValidatedAt: new Date().toISOString() });
    set({ user });
  },
}));

configureApi({
  token: () => useSession.getState().token,
  onUnauthorized: (code) => {
    if (['SESSION_EXPIRED', 'INVALID_TOKEN', 'MISSING_TOKEN', 'ACCOUNT_DISABLED'].includes(code)) useSession.getState().markNeedsReauth();
  },
});

/** Touch lastValidatedAt after any successful sync. */
export async function markValidated(): Promise<void> {
  const s = await kvGet<StoredSession | null>('session', null);
  if (s) await kvSet<StoredSession>('session', { ...s, lastValidatedAt: new Date().toISOString() });
}
