import type { RiskLevel, SymptomCode } from '@matruraksha/shared';

/**
 * A rule set is DATA, not code, so that qualified maternal-health professionals can review and
 * change it (admin → System settings) without a software release.
 *
 * IMPORTANT: The default rule set below maps the danger signs listed on the Government of India
 * Mother and Child Protection (MCP) Card and the WHO pregnancy danger signs to RED/YELLOW, and uses
 * the commonly published blood-pressure definitions for hypertension in pregnancy
 * (>=140/90 mmHg; severe range >=160/110 mmHg). These are NOT invented thresholds, but the mapping
 * has NOT been clinically reviewed for this deployment. `reviewStatus` stays
 * 'PENDING_CLINICAL_REVIEW' until a qualified reviewer signs it off, and the UI shows a notice.
 */
export interface SymptomRule {
  code: SymptomCode;
  level: Exclude<RiskLevel, 'GREEN'>;
  /** translation key explaining why this sign matters */
  reasonKey: string;
}

export interface CombinationRule {
  id: string;
  /** all of these must be present */
  allOf: SymptomCode[];
  /** and at least one of these (optional) */
  anyOf?: SymptomCode[];
  level: Exclude<RiskLevel, 'GREEN'>;
  reasonKey: string;
}

export interface ThresholdRule {
  id: string;
  /** observation to test */
  observation: 'bpSystolic' | 'bpDiastolic' | 'temperatureC';
  /** inclusive lower bound that triggers the rule */
  min: number;
  level: Exclude<RiskLevel, 'GREEN'>;
  reasonKey: string;
}

export interface RuleSet {
  version: string;
  reviewStatus: 'PENDING_CLINICAL_REVIEW' | 'REVIEWED';
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  sources: string[];
  symptomRules: SymptomRule[];
  combinationRules: CombinationRule[];
  thresholdRules: ThresholdRule[];
}

export const DEFAULT_RULE_SET: RuleSet = {
  version: 'mcp-who-2026.12-draft',
  reviewStatus: 'PENDING_CLINICAL_REVIEW',
  reviewedBy: null,
  reviewedAt: null,
  sources: [
    'MoHFW, Government of India — Mother and Child Protection Card: danger signs during pregnancy',
    'WHO — Pregnancy, Childbirth, Postpartum and Newborn Care (danger signs)',
    'Hypertension in pregnancy definition: SBP >= 140 or DBP >= 90 mmHg; severe range SBP >= 160 or DBP >= 110 mmHg',
  ],
  symptomRules: [
    { code: 'VAGINAL_BLEEDING', level: 'RED', reasonKey: 'risk.reason.VAGINAL_BLEEDING' },
    { code: 'CONVULSIONS', level: 'RED', reasonKey: 'risk.reason.CONVULSIONS' },
    { code: 'SEVERE_HEADACHE', level: 'RED', reasonKey: 'risk.reason.SEVERE_HEADACHE' },
    { code: 'BLURRED_VISION', level: 'RED', reasonKey: 'risk.reason.BLURRED_VISION' },
    { code: 'DIFFICULTY_BREATHING', level: 'RED', reasonKey: 'risk.reason.DIFFICULTY_BREATHING' },
    { code: 'SEVERE_ABDOMINAL_PAIN', level: 'RED', reasonKey: 'risk.reason.SEVERE_ABDOMINAL_PAIN' },
    { code: 'REDUCED_FETAL_MOVEMENT', level: 'RED', reasonKey: 'risk.reason.REDUCED_FETAL_MOVEMENT' },
    { code: 'WATER_BREAKING', level: 'RED', reasonKey: 'risk.reason.WATER_BREAKING' },
    { code: 'FEVER', level: 'YELLOW', reasonKey: 'risk.reason.FEVER' },
    { code: 'SWELLING_FACE_HANDS', level: 'YELLOW', reasonKey: 'risk.reason.SWELLING_FACE_HANDS' },
    { code: 'HEADACHE', level: 'YELLOW', reasonKey: 'risk.reason.HEADACHE' },
  ],
  combinationRules: [
    {
      id: 'swelling_with_headache_or_vision',
      allOf: ['SWELLING_FACE_HANDS'],
      anyOf: ['HEADACHE', 'SEVERE_HEADACHE', 'BLURRED_VISION'],
      level: 'RED',
      reasonKey: 'risk.reason.SWELLING_WITH_HEADACHE',
    },
  ],
  thresholdRules: [
    { id: 'bp_sys_high', observation: 'bpSystolic', min: 140, level: 'YELLOW', reasonKey: 'risk.reason.BP_HIGH' },
    { id: 'bp_dia_high', observation: 'bpDiastolic', min: 90, level: 'YELLOW', reasonKey: 'risk.reason.BP_HIGH' },
    { id: 'bp_sys_severe', observation: 'bpSystolic', min: 160, level: 'RED', reasonKey: 'risk.reason.BP_SEVERE' },
    { id: 'bp_dia_severe', observation: 'bpDiastolic', min: 110, level: 'RED', reasonKey: 'risk.reason.BP_SEVERE' },
    { id: 'temp_fever', observation: 'temperatureC', min: 38.0, level: 'YELLOW', reasonKey: 'risk.reason.FEVER_MEASURED' },
  ],
};

/** Validates a rule set loaded from admin settings. Returns a list of problems (empty = valid). */
export function validateRuleSet(r: unknown): string[] {
  const errors: string[] = [];
  const rs = r as Partial<RuleSet> | null;
  if (!rs || typeof rs !== 'object') return ['not_an_object'];
  if (typeof rs.version !== 'string' || !rs.version) errors.push('version_required');
  if (rs.reviewStatus !== 'PENDING_CLINICAL_REVIEW' && rs.reviewStatus !== 'REVIEWED') errors.push('invalid_review_status');
  if (rs.reviewStatus === 'REVIEWED' && !rs.reviewedBy) errors.push('reviewer_required');
  for (const key of ['symptomRules', 'combinationRules', 'thresholdRules'] as const) {
    if (!Array.isArray(rs[key])) errors.push(`${key}_must_be_array`);
  }
  for (const t of rs.thresholdRules ?? []) {
    if (typeof t.min !== 'number' || !Number.isFinite(t.min)) errors.push(`threshold_${t.id}_invalid_min`);
    if (t.level !== 'RED' && t.level !== 'YELLOW') errors.push(`threshold_${t.id}_invalid_level`);
  }
  for (const s of rs.symptomRules ?? []) {
    if (s.level !== 'RED' && s.level !== 'YELLOW') errors.push(`symptom_${s.code}_invalid_level`);
  }
  return errors;
}
