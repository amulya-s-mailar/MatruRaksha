import { DEFAULT_RULE_SET, validateRuleSet, type RuleSet } from '@matruraksha/risk-engine';
import { api } from './api';
import { isOnline } from './network';
import { kvGet, kvSet } from './store/kv';

/** The server's active rule set, cached on the device so offline assessments match the server. */
export async function getRuleSet(): Promise<RuleSet> {
  if (isOnline()) {
    try {
      const { ruleSet } = await api<{ ruleSet: RuleSet }>('/api/risk/ruleset', { timeoutMs: 5000 });
      if (validateRuleSet(ruleSet).length === 0) {
        await kvSet('ruleSet', ruleSet);
        return ruleSet;
      }
    } catch {
      /* use cache */
    }
  }
  const cached = await kvGet<RuleSet | null>('ruleSet', null);
  return cached && validateRuleSet(cached).length === 0 ? cached : DEFAULT_RULE_SET;
}
