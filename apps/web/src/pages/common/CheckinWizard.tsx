import { assessRisk, isEmergencySign } from '@matruraksha/risk-engine';
import { gestationalAge, type CheckinSource, type PregnancyDto, type SymptomCode } from '@matruraksha/shared';
import { Check, Image as ImageIcon, Mic, Phone, Siren } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { SYMPTOM_TILES, VOICE_QUESTIONS } from '../../components/symptoms';
import { Banner, Button, Card, Field, Input, Modal, PageHeader, Textarea, cx } from '../../components/ui';
import { useLocalList, useMyPatientId } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { db } from '../../lib/db';
import { nowIso, uuid } from '../../lib/ids';
import { isOnline } from '../../lib/network';
import { invalidateLocal } from '../../lib/queryClient';
import { getRuleSet } from '../../lib/risk';
import { callEmergency } from '../../lib/sos/service';
import { saveLocal } from '../../lib/store/records';
import { syncNow } from '../../lib/sync/engine';
import { VoiceCheckin, type VoiceAnswer } from './VoiceCheckin';

type Tri = boolean | null;

export function CheckinWizard({ mode }: { mode: CheckinSource }) {
  const { t, lang } = useT();
  const nav = useNavigate();
  const params = useParams();
  const myPatient = useMyPatientId();
  const patientId = mode === 'MOTHER_APP' ? myPatient : (params.id ?? null);
  const pregnancies = useLocalList<PregnancyDto>('pregnancy', { patientId: patientId ?? '__none__' });
  const [draftId] = useState(uuid);
  const [step, setStep] = useState(0);
  const [inputMode, setInputMode] = useState<'PICTURE' | 'VOICE'>('PICTURE');
  const [selected, setSelected] = useState<Set<SymptomCode>>(new Set());
  const [voice, setVoice] = useState<Record<string, VoiceAnswer>>({});
  const [medicines, setMedicines] = useState<Tri>(null);
  const [checkup, setCheckup] = useState<Tri>(null);
  const [vitals, setVitals] = useState({ bpSystolic: '', bpDiastolic: '', temperatureC: '', weightKg: '', hbGdl: '' });
  const [notes, setNotes] = useState('');
  const [emergency, setEmergency] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);

  const toggle = (code: SymptomCode) => {
    const next = new Set(selected);
    if (next.has(code)) next.delete(code);
    else {
      next.add(code);
      // Never let the questionnaire delay care: act on an emergency sign immediately.
      if (isEmergencySign(code)) setEmergency(true);
    }
    setSelected(next);
  };

  const onVoice = (key: string, a: VoiceAnswer) => {
    setVoice((v) => ({ ...v, [key]: a }));
    const q = VOICE_QUESTIONS.find((x) => x.key === key);
    if (q?.symptom && a.answer !== null) {
      setSelected((s) => {
        const n = new Set(s);
        if (a.answer) n.add(q.symptom!);
        else n.delete(q.symptom!);
        return n;
      });
      if (a.answer && isEmergencySign(q.symptom)) setEmergency(true);
    }
    if (key === 'MEDICINES' && a.answer !== null) setMedicines(a.answer);
    if (key === 'CHECKUP' && a.answer !== null) setCheckup(a.answer);
  };

  const transcript = useMemo(
    () => VOICE_QUESTIONS.filter((q) => voice[q.key]?.transcript).map((q) => `${t(`voice.q.${q.key}`)} → ${voice[q.key]!.transcript}`).join('\n'),
    [voice, t],
  );

  const num = (s: string) => (s.trim() === '' ? null : Number(s));
  const submit = async () => {
    if (!patientId) return;
    setSaving(true);
    const preg = pregnancies.data?.find((p) => p.data.status === 'ACTIVE')?.data;
    const ga = preg ? gestationalAge({ edd: preg.eddDate, lmp: preg.lmpDate }) : null;
    const voiceCodes = new Set(VOICE_QUESTIONS.filter((q) => q.symptom && voice[q.key]?.answer !== undefined && voice[q.key]?.answer !== null).map((q) => q.symptom));
    const method = mode === 'ASHA_VISIT' ? 'ASHA' : 'PICTURE';
    const symptoms = SYMPTOM_TILES.map(({ code }) => ({
      code,
      present: selected.has(code),
      inputMethod: voiceCodes.has(code) ? ('VOICE' as const) : (method as 'ASHA' | 'PICTURE'),
    }));
    const observations = { bpSystolic: num(vitals.bpSystolic), bpDiastolic: num(vitals.bpDiastolic), temperatureC: num(vitals.temperatureC), weightKg: num(vitals.weightKg), hbGdl: num(vitals.hbGdl) };
    const ruleSet = await getRuleSet();
    const result = assessRisk({ symptoms: Object.fromEntries(symptoms.map((s) => [s.code, s.present])), observations, medicinesTaken: medicines, checkupAttended: checkup }, ruleSet);
    const id = uuid();
    await saveLocal('checkin', {
      id,
      patientId,
      pregnancyId: preg?.id ?? null,
      source: mode,
      language: lang,
      pregnancyWeek: ga?.weeks ?? null,
      symptoms,
      medicinesTaken: medicines,
      checkupAttended: checkup,
      observations,
      voiceTranscript: transcript || null,
      transcriptConfirmed: transcript ? confirmed : false,
      notes: notes.trim() || null,
      recordedAt: nowIso(),
      // Local (device) assessment for immediate display; the server re-assesses and its result replaces this on sync.
      risk: {
        id: `local-${id}`,
        level: result.level,
        detectedSigns: result.detectedSigns,
        reasons: result.reasons,
        recommendedAction: result.recommendedAction,
        ruleSetVersion: result.ruleSetVersion,
        escalationStatus: result.escalation === 'NONE' ? 'NOT_REQUIRED' : 'PENDING',
        assessedAt: result.assessedAt,
        followUps: result.followUps,
        ruleSetReviewed: result.ruleSetReviewed,
      },
    });
    await db().flush();
    await invalidateLocal();
    if (isOnline()) await syncNow();
    nav(mode === 'MOTHER_APP' ? `/mother/checkin/${id}` : `/asha/checkin/${id}`, { replace: true });
  };

  const TriButtons = ({ value, onChange }: { value: Tri; onChange: (v: Tri) => void }) => (
    <div className="grid grid-cols-3 gap-2">
      {([[true, 'common.yes'], [false, 'common.no'], [null, 'common.notSure']] as const).map(([v, k]) => (
        <button key={k} onClick={() => onChange(v)} aria-pressed={value === v}
          className={cx('min-h-12 rounded-xl font-semibold ring-1', value === v ? 'bg-brand-700 text-white ring-brand-700' : 'bg-white ring-line')}>
          {t(k)}
        </button>
      ))}
    </div>
  );

  const steps = [t('checkin.stepSymptoms'), t('checkin.stepQuestions'), t('checkin.stepVitals'), t('checkin.stepReview')];
  return (
    <div className="space-y-4">
      <PageHeader title={t('checkin.title')} back={mode === 'ASHA_VISIT' ? `/asha/patients/${patientId}` : undefined} />
      <div className="flex gap-1" aria-hidden>
        {steps.map((_, i) => <div key={i} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-brand-600' : 'bg-line')} />)}
      </div>
      <h2 className="text-lg font-bold">{steps[step]}</h2>

      {step === 0 && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Button variant={inputMode === 'PICTURE' ? 'primary' : 'outline'} onClick={() => setInputMode('PICTURE')}><ImageIcon className="size-5" aria-hidden />{t('checkin.modePicture')}</Button>
            <Button variant={inputMode === 'VOICE' ? 'primary' : 'outline'} onClick={() => setInputMode('VOICE')}><Mic className="size-5" aria-hidden />{t('checkin.modeVoice')}</Button>
          </div>
          {inputMode === 'PICTURE' ? (
            <>
              <p className="text-muted">{t('checkin.stepSymptomsHint')}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {SYMPTOM_TILES.map(({ code, icon: Icon, tint }) => {
                  const on = selected.has(code);
                  return (
                    <button key={code} onClick={() => toggle(code)} aria-pressed={on}
                      className={cx('relative flex min-h-32 flex-col items-center justify-center gap-2 rounded-2xl border-2 p-3 text-center transition-colors', on ? 'border-brand-700 bg-brand-50' : 'border-transparent bg-white ring-1 ring-line')}>
                      {on && <Check className="absolute right-2 top-2 size-6 rounded-full bg-brand-700 p-1 text-white" aria-hidden />}
                      <span className={cx('flex size-14 items-center justify-center rounded-2xl', tint)}><Icon className="size-8" aria-hidden /></span>
                      <span className="text-[15px] font-semibold leading-tight">{t(`symptom.${code}`)}</span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            patientId && <VoiceCheckin ownerId={draftId} answers={voice} onChange={onVoice} />
          )}
        </>
      )}

      {step === 1 && (
        <Card className="space-y-5">
          <div><p className="mb-2 font-semibold">{t('checkin.medicinesTaken')}</p><TriButtons value={medicines} onChange={setMedicines} /></div>
          <div><p className="mb-2 font-semibold">{t('checkin.checkupAttended')}</p><TriButtons value={checkup} onChange={setCheckup} /></div>
          <Field label={t('checkin.notes')}><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} /></Field>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-4">
          <p className="text-sm text-muted">{t('common.optional')}</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('checkin.bpSys')}><Input inputMode="numeric" value={vitals.bpSystolic} onChange={(e) => setVitals({ ...vitals, bpSystolic: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label={t('checkin.bpDia')}><Input inputMode="numeric" value={vitals.bpDiastolic} onChange={(e) => setVitals({ ...vitals, bpDiastolic: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label={t('checkin.temperature')}><Input inputMode="decimal" value={vitals.temperatureC} onChange={(e) => setVitals({ ...vitals, temperatureC: e.target.value })} /></Field>
            <Field label={t('checkin.weight')}><Input inputMode="decimal" value={vitals.weightKg} onChange={(e) => setVitals({ ...vitals, weightKg: e.target.value })} /></Field>
            <Field label={t('checkin.hb')}><Input inputMode="decimal" value={vitals.hbGdl} onChange={(e) => setVitals({ ...vitals, hbGdl: e.target.value })} /></Field>
          </div>
        </Card>
      )}

      {step === 3 && (
        <Card className="space-y-3">
          <p className="font-semibold">{selected.size ? t('checkin.selected') : t('checkin.selectedNone')}</p>
          <ul className="flex flex-wrap gap-2">{[...selected].map((c) => <li key={c} className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-800">{t(`symptom.${c}`)}</li>)}</ul>
          {transcript && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">{t('checkin.voiceTranscriptLabel')}</p>
              <pre className="whitespace-pre-wrap rounded-xl bg-canvas p-3 font-sans text-sm">{transcript}</pre>
              <label className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-brand-700" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{t('checkin.confirmTranscript')}</label>
            </div>
          )}
          <p className="text-xs text-muted">{t('app.screeningNotice')}</p>
        </Card>
      )}

      <div className="flex gap-2">
        {step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)}>{t('common.back')}</Button>}
        {step < 3 ? (
          <Button className="flex-1" onClick={() => setStep(step + 1)}>{t('common.next')}</Button>
        ) : (
          <Button className="flex-1" size="lg" loading={saving} onClick={() => void submit()}>{t('checkin.submit')}</Button>
        )}
      </div>

      <Modal open={emergency} onClose={() => setEmergency(false)} title={t('checkin.emergencyNowTitle')}>
        <Banner tone="danger">{t('checkin.emergencyNowBody')}</Banner>
        <div className="mt-4 space-y-2">
          <Button block size="lg" variant="danger" onClick={() => void callEmergency()}><Phone className="size-5" aria-hidden />{t('sos.call108')}</Button>
          {mode === 'MOTHER_APP' && <Button block size="lg" variant="outline" onClick={() => nav('/mother/sos')}><Siren className="size-5" aria-hidden />{t('sos.title')}</Button>}
          <Button block variant="ghost" onClick={() => setEmergency(false)}>{t('checkin.continueAnyway')}</Button>
        </div>
      </Modal>
    </div>
  );
}
