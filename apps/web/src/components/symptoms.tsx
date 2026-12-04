import type { SymptomCode } from '@matruraksha/shared';
import { Activity, Baby, Brain, Droplet, Droplets, EyeOff, Hand, Thermometer, Wind, Zap, Frown, type LucideIcon } from 'lucide-react';

/** Picture tiles: one clear icon + short label per sign, ordered most-urgent first. */
export const SYMPTOM_TILES: Array<{ code: SymptomCode; icon: LucideIcon; tint: string }> = [
  { code: 'VAGINAL_BLEEDING', icon: Droplet, tint: 'bg-red-50 text-red-700' },
  { code: 'CONVULSIONS', icon: Zap, tint: 'bg-red-50 text-red-700' },
  { code: 'SEVERE_HEADACHE', icon: Brain, tint: 'bg-rose-50 text-rose-700' },
  { code: 'BLURRED_VISION', icon: EyeOff, tint: 'bg-rose-50 text-rose-700' },
  { code: 'DIFFICULTY_BREATHING', icon: Wind, tint: 'bg-sky-50 text-sky-700' },
  { code: 'SEVERE_ABDOMINAL_PAIN', icon: Activity, tint: 'bg-orange-50 text-orange-700' },
  { code: 'REDUCED_FETAL_MOVEMENT', icon: Baby, tint: 'bg-violet-50 text-violet-700' },
  { code: 'WATER_BREAKING', icon: Droplets, tint: 'bg-blue-50 text-blue-700' },
  { code: 'FEVER', icon: Thermometer, tint: 'bg-amber-50 text-amber-700' },
  { code: 'SWELLING_FACE_HANDS', icon: Hand, tint: 'bg-amber-50 text-amber-700' },
  { code: 'HEADACHE', icon: Frown, tint: 'bg-yellow-50 text-yellow-800' },
];

/** Questions asked in voice mode (spec examples). */
export const VOICE_QUESTIONS = [
  { key: 'HEADACHE', symptom: 'HEADACHE' as SymptomCode },
  { key: 'SWELLING_FACE_HANDS', symptom: 'SWELLING_FACE_HANDS' as SymptomCode },
  { key: 'SEVERE_ABDOMINAL_PAIN', symptom: 'SEVERE_ABDOMINAL_PAIN' as SymptomCode },
  { key: 'VAGINAL_BLEEDING', symptom: 'VAGINAL_BLEEDING' as SymptomCode },
  { key: 'REDUCED_FETAL_MOVEMENT', symptom: 'REDUCED_FETAL_MOVEMENT' as SymptomCode },
  { key: 'MEDICINES', symptom: null },
  { key: 'CHECKUP', symptom: null },
] as const;
