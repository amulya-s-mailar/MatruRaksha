import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { config } from '../../config';
import { logger } from '../../utils/logger';
import { ProviderNotConfiguredError } from './sms';

export interface PushMessage {
  title: string;
  body: string;
  data?: Record<string, string>;
  /** Android notification channel id (sos_alerts is created high-importance by the app) */
  channelId?: string;
}

export interface PushProvider {
  readonly name: string;
  readonly configured: boolean;
  /** Resolves with the provider message name when FCM accepted it (not a delivery confirmation). */
  send(token: string, msg: PushMessage): Promise<{ providerMessageId?: string }>;
}

export class NoPushProvider implements PushProvider {
  readonly name = 'none';
  readonly configured = false;
  async send(): Promise<{ providerMessageId?: string }> {
    throw new ProviderNotConfiguredError('push_provider');
  }
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

/** Firebase Cloud Messaging HTTP v1 using a service-account JWT (no firebase-admin dependency). */
export class FcmPushProvider implements PushProvider {
  readonly name = 'fcm';
  private sa: ServiceAccount | null = null;
  private token: { value: string; exp: number } | null = null;

  constructor(file: string) {
    try {
      this.sa = JSON.parse(readFileSync(file, 'utf8')) as ServiceAccount;
    } catch (e) {
      logger.warn('fcm_service_account_unreadable', { message: e instanceof Error ? e.message : String(e) });
    }
  }

  get configured() {
    return !!this.sa;
  }

  private async accessToken(): Promise<string> {
    if (!this.sa) throw new ProviderNotConfiguredError('push_provider');
    if (this.token && this.token.exp - 60 > Date.now() / 1000) return this.token.value;
    const now = Math.floor(Date.now() / 1000);
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
      iss: this.sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(this.sa.private_key, 'base64url');
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
    });
    if (!res.ok) throw new Error(`fcm_oauth_http_${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: body.access_token, exp: now + body.expires_in };
    return body.access_token;
  }

  async send(token: string, msg: PushMessage) {
    const access = await this.accessToken();
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${this.sa!.project_id}/messages:send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${access}` },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: msg.title, body: msg.body },
          data: msg.data ?? {},
          android: { priority: 'high', notification: { channel_id: msg.channelId ?? 'default', sound: 'default' } },
        },
      }),
    });
    if (!res.ok) throw new Error(`fcm_http_${res.status}`);
    const body = (await res.json()) as { name?: string };
    return { providerMessageId: body.name };
  }
}

let provider: PushProvider = config.fcmServiceAccountFile ? new FcmPushProvider(config.fcmServiceAccountFile) : new NoPushProvider();

export const getPushProvider = () => provider;
export const setPushProvider = (p: PushProvider) => {
  provider = p;
};
