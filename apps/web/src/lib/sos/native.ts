import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { DeliveryStatus } from '@matruraksha/shared';

export interface SmsStatusEvent {
  eventId: string;
  attemptId: string;
  status: DeliveryStatus;
  attemptCount: number;
  error?: string;
}

/** Kotlin plugin: apps/mobile/android/app/src/main/java/org/matruraksha/app/sos/MatruSosPlugin.kt */
export interface MatruSosPlugin {
  getCapabilities(): Promise<{ telephony: boolean; smsPermission: 'granted' | 'denied' | 'prompt'; ignoringBatteryOptimizations: boolean; sdkInt: number }>;
  requestSmsPermission(): Promise<{ smsPermission: 'granted' | 'denied' | 'prompt' }>;
  sendSos(o: { eventId: string; message: string; recipients: Array<{ attemptId: string; phone: string }>; maxRetries?: number }): Promise<{ started: boolean }>;
  getSosStatus(o: { eventId: string }): Promise<{ attempts: SmsStatusEvent[] }>;
  stopSos(o: { eventId: string }): Promise<void>;
  dial(o: { number: string }): Promise<void>;
  openSmsComposer(o: { phones: string[]; message: string }): Promise<void>;
  openBatteryOptimizationSettings(): Promise<void>;
  addListener(event: 'smsStatus', cb: (e: SmsStatusEvent) => void): Promise<PluginListenerHandle>;
}

export const MatruSos = registerPlugin<MatruSosPlugin>('MatruSos');
