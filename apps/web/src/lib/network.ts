import { Network } from '@capacitor/network';
import { create } from 'zustand';
import { isNative } from './platform';

interface NetState {
  online: boolean;
  setOnline: (v: boolean) => void;
}

export const useNetwork = create<NetState>((set) => ({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  setOnline: (online) => set({ online }),
}));

const listeners = new Set<() => void>();
/** Called whenever connectivity comes back (used to trigger sync). */
export function onReconnect(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let started = false;
export async function startNetworkMonitor(): Promise<void> {
  if (started) return;
  started = true;
  const apply = (online: boolean) => {
    const was = useNetwork.getState().online;
    useNetwork.getState().setOnline(online);
    if (online && !was) listeners.forEach((l) => l());
  };
  if (isNative()) {
    try {
      apply((await Network.getStatus()).connected);
      await Network.addListener('networkStatusChange', (s) => apply(s.connected));
      return;
    } catch {
      /* fall back to browser events */
    }
  }
  window.addEventListener('online', () => apply(true));
  window.addEventListener('offline', () => apply(false));
}

export const isOnline = () => useNetwork.getState().online;
