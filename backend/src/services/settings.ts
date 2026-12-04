import { DEFAULT_RULE_SET, validateRuleSet, type RuleSet } from '@matruraksha/risk-engine';
import { prisma } from '../database/prisma';
import { badRequest } from '../utils/errors';
import { parseJson } from '../utils/json';

const RULESET_KEY = 'risk.ruleset';
let cache: { value: RuleSet; at: number } | null = null;

export async function getRuleSet(): Promise<RuleSet> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  const row = await prisma.systemSetting.findUnique({ where: { key: RULESET_KEY } });
  const stored = parseJson<RuleSet | null>(row?.value, null);
  const value = stored && validateRuleSet(stored).length === 0 ? stored : DEFAULT_RULE_SET;
  cache = { value, at: Date.now() };
  return value;
}

export async function saveRuleSet(ruleSet: unknown, userId: string): Promise<RuleSet> {
  const errors = validateRuleSet(ruleSet);
  if (errors.length) throw badRequest('INVALID_RULESET', errors);
  const rs = ruleSet as RuleSet;
  await prisma.systemSetting.upsert({
    where: { key: RULESET_KEY },
    create: { key: RULESET_KEY, value: JSON.stringify(rs), updatedById: userId },
    update: { value: JSON.stringify(rs), updatedById: userId },
  });
  cache = null;
  return rs;
}

export function clearSettingsCache() {
  cache = null;
}
