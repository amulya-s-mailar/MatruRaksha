import type { Language } from '@matruraksha/shared';
import { translate, type TranslationKey, type TranslateParams } from '@matruraksha/translations';
import { prisma } from '../database/prisma';
import { logger } from '../utils/logger';
import { getPushProvider } from './providers/push';

export interface NotifyInput {
  userId: string;
  type: 'SOS_ALERT' | 'SOS_UPDATE' | 'RISK_RED' | 'RISK_YELLOW' | 'FOLLOW_UP' | 'MESSAGE' | 'ASSIGNMENT' | 'SYSTEM';
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
  params?: TranslateParams;
  data?: Record<string, string>;
  /** Also attempt a push notification (best effort; failures are logged, not thrown). */
  push?: boolean;
  channelId?: string;
}

/**
 * Creates an in-app notification (always) in the recipient's language and optionally a best-effort push.
 * The in-app record is what makes notifications work for users who sync later. SOS uses its own
 * tracked delivery attempts (see sos/service.ts) instead of this best-effort push.
 */
export async function notifyUser(input: NotifyInput): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { preferredLanguage: true, status: true } });
  if (!user || user.status !== 'ACTIVE') return null;
  const lang = (user.preferredLanguage === 'en' ? 'en' : 'kn') as Language;
  const title = translate(lang, input.titleKey, input.params);
  const body = translate(lang, input.bodyKey, input.params);
  const n = await prisma.notification.create({
    data: { userId: input.userId, type: input.type, title, body, data: JSON.stringify(input.data ?? {}) },
  });
  if (input.push) {
    const provider = getPushProvider();
    if (provider.configured) {
      const tokens = await prisma.deviceToken.findMany({ where: { userId: input.userId } });
      await Promise.allSettled(
        tokens.map((t) =>
          provider
            .send(t.token, { title, body, data: { ...(input.data ?? {}), notificationId: n.id }, channelId: input.channelId })
            .catch((e: unknown) => logger.warn('push_failed', { type: input.type, message: e instanceof Error ? e.message : String(e) })),
        ),
      );
    }
  }
  return n.id;
}

export function localizedFor(lang: string | null | undefined, key: TranslationKey, params?: TranslateParams): string {
  return translate(lang === 'en' ? 'en' : 'kn', key, params);
}
