import { translate, translateValidation, type TranslateParams, type TranslationKey } from '@matruraksha/translations';
import { useCallback } from 'react';
import { useSettings } from '../lib/settings';

export function useT() {
  const lang = useSettings((s) => s.language);
  const t = useCallback((key: TranslationKey | string, params?: TranslateParams) => translate(lang, key, params), [lang]);
  const tv = useCallback((code?: string) => translateValidation(lang, code), [lang]);
  return { t, tv, lang };
}
