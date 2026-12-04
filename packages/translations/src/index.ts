import type { Language } from '@matruraksha/shared';
import { en, type TranslationKey } from './en';
import { kn } from './kn';

export type { TranslationKey };
export { en, kn };

export const dictionaries: Record<Language, Record<TranslationKey, string>> = { en, kn };

export type TranslateParams = Record<string, string | number>;

/** Interpolates {placeholders}. Falls back to English, then to the key itself (never throws). */
export function translate(lang: Language, key: TranslationKey | string, params?: TranslateParams): string {
  const dict = (dictionaries[lang] ?? en) as Record<string, string>;
  const template = dict[key] ?? (en as Record<string, string>)[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

export function isTranslationKey(key: string): key is TranslationKey {
  return key in en;
}

/** Translate a zod validation message code (e.g. 'invalid_mobile') to user text. */
export function translateValidation(lang: Language, code: string | undefined): string {
  if (!code) return translate(lang, 'validation.invalid');
  const key = `validation.${code}`;
  return isTranslationKey(key) ? translate(lang, key) : translate(lang, 'validation.invalid');
}
