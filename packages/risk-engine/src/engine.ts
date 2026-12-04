import type { RiskLevel, SymptomCode } from '@matruraksha/shared';
import { DEFAULT_RULE_SET, type RuleSet } from './ruleset';

export interface RiskInput {
  /** Symptoms the person reported as present (true) or absent (false). Missing = not asked/answered. */
  symptoms: Partial<Record<SymptomCode, boolean>>;
  observations?: {
    bpSystolic?: number | null;
    bpDiastolic?: number | null;
    temperatureC?: number | null;
  };
  medicinesTaken?: boolean | null;
  checkupAttended?: boolean | null;
}

export interface DetectedSign {
  code: string;
  level: Exclude<RiskLevel, 'GREEN'>;
  source: 'SYMPTOM' | 'COMBINATION' | 'OBSERVATION';
  value?: number;
}

export type Escalation = 'NONE' | 'NOTIFY_ASHA' | 'EMERGENCY';

export interface RiskResult {
  level: RiskLevel;
  detectedSigns: DetectedSign[];
  /** translation keys */
  reasons: string[];
  /** translation key */
  recommendedAction: string;
  /** non-risk follow-ups such as missed medicines (translation keys) */
  followUps: string[];
  escalation: Escalation;
  assessedAt: string;
  ruleSetVersion: string;
  ruleSetReviewed: boolean;
  /** true when nothing was reported — must NOT be read as "pregnancy is safe" */
  noDangerSignsReported: boolean;
  /** translation key, always shown with the result */
  disclaimer: string;
}

const ORDER: Record<RiskLevel, number> = { GREEN: 0, YELLOW: 1, RED: 2 };
const maxLevel = (a: RiskLevel, b: RiskLevel): RiskLevel => (ORDER[b] > ORDER[a] ? b : a);

/**
 * Screening / referral-support classification. NOT a diagnosis.
 * Pure and synchronous so the client can run it instantly offline — it must never delay emergency care.
 */
export function assessRisk(input: RiskInput, ruleSet: RuleSet = DEFAULT_RULE_SET, now: Date = new Date()): RiskResult {
  const present = new Set(
    (Object.entries(input.symptoms) as Array<[SymptomCode, boolean | undefined]>).filter(([, v]) => v === true).map(([k]) => k),
  );

  const detected: DetectedSign[] = [];
  const reasons: string[] = [];
  let level: RiskLevel = 'GREEN';

  for (const rule of ruleSet.symptomRules) {
    if (present.has(rule.code)) {
      detected.push({ code: rule.code, level: rule.level, source: 'SYMPTOM' });
      if (!reasons.includes(rule.reasonKey)) reasons.push(rule.reasonKey);
      level = maxLevel(level, rule.level);
    }
  }

  for (const rule of ruleSet.combinationRules) {
    const allOk = rule.allOf.every((c) => present.has(c));
    const anyOk = !rule.anyOf || rule.anyOf.length === 0 || rule.anyOf.some((c) => present.has(c));
    if (allOk && anyOk) {
      detected.push({ code: rule.id, level: rule.level, source: 'COMBINATION' });
      if (!reasons.includes(rule.reasonKey)) reasons.push(rule.reasonKey);
      level = maxLevel(level, rule.level);
    }
  }

  const obs = input.observations ?? {};
  // Evaluate most severe threshold first so only the highest matching rule per observation is reported.
  const thresholds = [...ruleSet.thresholdRules].sort((a, b) => ORDER[b.level] - ORDER[a.level] || b.min - a.min);
  const seenObservation = new Set<string>();
  for (const rule of thresholds) {
    const value = obs[rule.observation];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    if (seenObservation.has(rule.observation)) continue;
    if (value >= rule.min) {
      seenObservation.add(rule.observation);
      detected.push({ code: rule.id, level: rule.level, source: 'OBSERVATION', value });
      if (!reasons.includes(rule.reasonKey)) reasons.push(rule.reasonKey);
      level = maxLevel(level, rule.level);
    }
  }

  const followUps: string[] = [];
  if (input.medicinesTaken === false) followUps.push('risk.followup.MISSED_MEDICINES');
  if (input.checkupAttended === false) followUps.push('risk.followup.MISSED_CHECKUP');

  const noDangerSignsReported = detected.length === 0;
  if (noDangerSignsReported) reasons.push('risk.reason.NONE_REPORTED');

  const recommendedAction =
    level === 'RED' ? 'risk.action.RED' : level === 'YELLOW' ? 'risk.action.YELLOW' : 'risk.action.GREEN';
  const escalation: Escalation = level === 'RED' ? 'EMERGENCY' : level === 'YELLOW' || followUps.length > 0 ? 'NOTIFY_ASHA' : 'NONE';

  return {
    level,
    detectedSigns: detected,
    reasons,
    recommendedAction,
    followUps,
    escalation,
    assessedAt: now.toISOString(),
    ruleSetVersion: ruleSet.version,
    ruleSetReviewed: ruleSet.reviewStatus === 'REVIEWED',
    noDangerSignsReported,
    disclaimer: 'risk.disclaimer',
  };
}

/** Immediate per-symptom check used by the UI while the person is still answering, so an emergency sign is acted on at once. */
export function isEmergencySign(code: SymptomCode, ruleSet: RuleSet = DEFAULT_RULE_SET): boolean {
  return ruleSet.symptomRules.some((r) => r.code === code && r.level === 'RED');
}
