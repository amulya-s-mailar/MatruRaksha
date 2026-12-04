import { describe, expect, it } from 'vitest';
import { assessRisk, isEmergencySign } from './engine';
import { DEFAULT_RULE_SET, validateRuleSet, type RuleSet } from './ruleset';

const now = new Date('2026-12-01T10:00:00Z');

describe('assessRisk', () => {
  it('GREEN when nothing reported, but flags that this is not proof of safety', () => {
    const r = assessRisk({ symptoms: { FEVER: false, VAGINAL_BLEEDING: false } }, DEFAULT_RULE_SET, now);
    expect(r.level).toBe('GREEN');
    expect(r.noDangerSignsReported).toBe(true);
    expect(r.reasons).toEqual(['risk.reason.NONE_REPORTED']);
    expect(r.recommendedAction).toBe('risk.action.GREEN');
    expect(r.disclaimer).toBe('risk.disclaimer');
    expect(r.assessedAt).toBe(now.toISOString());
    expect(r.escalation).toBe('NONE');
  });

  it.each(['VAGINAL_BLEEDING', 'CONVULSIONS', 'DIFFICULTY_BREATHING', 'SEVERE_ABDOMINAL_PAIN', 'REDUCED_FETAL_MOVEMENT', 'BLURRED_VISION', 'SEVERE_HEADACHE'] as const)(
    '%s is a RED danger sign with emergency escalation',
    (code) => {
      const r = assessRisk({ symptoms: { [code]: true } });
      expect(r.level).toBe('RED');
      expect(r.escalation).toBe('EMERGENCY');
      expect(r.detectedSigns[0]).toMatchObject({ code, level: 'RED', source: 'SYMPTOM' });
      expect(r.recommendedAction).toBe('risk.action.RED');
    },
  );

  it('fever alone is YELLOW and notifies ASHA', () => {
    const r = assessRisk({ symptoms: { FEVER: true } });
    expect(r.level).toBe('YELLOW');
    expect(r.escalation).toBe('NOTIFY_ASHA');
  });

  it('swelling + headache combination escalates to RED', () => {
    const r = assessRisk({ symptoms: { SWELLING_FACE_HANDS: true, HEADACHE: true } });
    expect(r.level).toBe('RED');
    expect(r.detectedSigns.map((d) => d.code)).toContain('swelling_with_headache_or_vision');
  });

  it('BP 140/90 is YELLOW, 160/110 is RED, and only the most severe BP rule is reported per value', () => {
    expect(assessRisk({ symptoms: {}, observations: { bpSystolic: 142, bpDiastolic: 85 } }).level).toBe('YELLOW');
    const severe = assessRisk({ symptoms: {}, observations: { bpSystolic: 165, bpDiastolic: 112 } });
    expect(severe.level).toBe('RED');
    expect(severe.detectedSigns.map((d) => d.code).sort()).toEqual(['bp_dia_severe', 'bp_sys_severe']);
    expect(assessRisk({ symptoms: {}, observations: { bpSystolic: 120, bpDiastolic: 80 } }).level).toBe('GREEN');
  });

  it('missed medicines is a follow-up, not a risk level change', () => {
    const r = assessRisk({ symptoms: {}, medicinesTaken: false });
    expect(r.level).toBe('GREEN');
    expect(r.followUps).toContain('risk.followup.MISSED_MEDICINES');
    expect(r.escalation).toBe('NOTIFY_ASHA');
  });

  it('respects a custom (reviewed) rule set', () => {
    const custom: RuleSet = {
      ...DEFAULT_RULE_SET,
      version: 'custom-1',
      reviewStatus: 'REVIEWED',
      reviewedBy: 'Reviewer',
      symptomRules: [{ code: 'FEVER', level: 'RED', reasonKey: 'risk.reason.FEVER' }],
      combinationRules: [],
      thresholdRules: [],
    };
    const r = assessRisk({ symptoms: { FEVER: true } }, custom);
    expect(r.level).toBe('RED');
    expect(r.ruleSetVersion).toBe('custom-1');
    expect(r.ruleSetReviewed).toBe(true);
  });

  it('isEmergencySign reflects the rule set', () => {
    expect(isEmergencySign('VAGINAL_BLEEDING')).toBe(true);
    expect(isEmergencySign('FEVER')).toBe(false);
  });
});

describe('validateRuleSet', () => {
  it('accepts the default rule set', () => {
    expect(validateRuleSet(DEFAULT_RULE_SET)).toEqual([]);
  });
  it('rejects REVIEWED without reviewer and bad thresholds', () => {
    const errs = validateRuleSet({
      ...DEFAULT_RULE_SET,
      reviewStatus: 'REVIEWED',
      reviewedBy: null,
      thresholdRules: [{ id: 'x', observation: 'bpSystolic', min: Number.NaN, level: 'RED', reasonKey: 'k' }],
    });
    expect(errs).toContain('reviewer_required');
    expect(errs).toContain('threshold_x_invalid_min');
  });
});
