import { describe, expect, it } from 'vitest';
import { DEFAULT_RULE_SET } from '../../risk-engine/src/ruleset';
import { en, kn, translate, translateValidation } from './index';

describe('translations', () => {
  it('Kannada has exactly the English keys, none empty', () => {
    expect(Object.keys(kn).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(kn)) expect(v.trim(), k).not.toBe('');
  });
  it('placeholders match between languages', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const k of Object.keys(en) as Array<keyof typeof en>) expect(ph(kn[k]), k).toBe(ph(en[k]));
  });
  it('interpolates and falls back', () => {
    expect(translate('en', 'home.greeting', { name: 'Asha' })).toBe('Namaste, Asha');
    expect(translate('kn', 'common.week', { n: 12 })).toBe('12ನೇ ವಾರ');
    expect(translate('kn', 'no.such.key')).toBe('no.such.key');
    expect(translateValidation('en', 'invalid_mobile')).toContain('10-digit');
    expect(translateValidation('en', 'unknown_code')).toBe(en['validation.invalid']);
  });
  it('every risk rule reason key is translated', () => {
    const keys = [
      ...DEFAULT_RULE_SET.symptomRules.map((r) => r.reasonKey),
      ...DEFAULT_RULE_SET.combinationRules.map((r) => r.reasonKey),
      ...DEFAULT_RULE_SET.thresholdRules.map((r) => r.reasonKey),
    ];
    for (const k of keys) expect(k in en, k).toBe(true);
  });
});
