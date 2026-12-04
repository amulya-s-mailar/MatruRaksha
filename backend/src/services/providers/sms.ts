import { config } from '../../config';

export interface SmsSendResult {
  /** Provider accepted the message. This is NOT delivery confirmation. */
  accepted: true;
  providerMessageId?: string;
}

export class ProviderNotConfiguredError extends Error {
  constructor(provider: string) {
    super(`${provider}_not_configured`);
  }
}

export interface SmsProvider {
  readonly name: string;
  readonly configured: boolean;
  /** Throws on failure. Resolves only when the provider accepted the message. */
  send(toE164: string, text: string): Promise<SmsSendResult>;
}

/**
 * Development fallback: sends NOTHING. Every attempt is recorded as FAILED with reason
 * "sms_provider_not_configured" so that no one is misled into thinking an SMS went out.
 */
export class NoSmsProvider implements SmsProvider {
  readonly name = 'none';
  readonly configured = false;
  async send(): Promise<SmsSendResult> {
    throw new ProviderNotConfiguredError('sms_provider');
  }
}

/**
 * Generic JSON-over-HTTPS SMS gateway adapter (works with most Indian DLT-registered gateways via a thin proxy).
 * Request:  POST SMS_HTTP_URL  {"to":"+91...","message":"...","sender":"..."}  Authorization: Bearer <key>
 * Response: 2xx with optional JSON {"id": "<provider message id>"}
 */
export class HttpSmsProvider implements SmsProvider {
  readonly name = 'http';
  get configured() {
    return Boolean(config.sms.httpUrl && config.sms.httpApiKey);
  }
  async send(toE164: string, text: string): Promise<SmsSendResult> {
    if (!this.configured) throw new ProviderNotConfiguredError('sms_provider');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10_000);
    try {
      const res = await fetch(config.sms.httpUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.sms.httpApiKey}` },
        body: JSON.stringify({ to: toE164, message: text, sender: config.sms.senderId || undefined }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`sms_gateway_http_${res.status}`);
      const body = (await res.json().catch(() => ({}))) as { id?: string };
      return { accepted: true, providerMessageId: body.id };
    } finally {
      clearTimeout(timer);
    }
  }
}

let provider: SmsProvider = config.sms.provider === 'http' ? new HttpSmsProvider() : new NoSmsProvider();

export const getSmsProvider = () => provider;
/** For tests and alternative adapters. */
export const setSmsProvider = (p: SmsProvider) => {
  provider = p;
};
