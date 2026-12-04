import {
  gestationalAge, REFERRAL_STATUSES, REFERRAL_URGENCY, VACCINES, VISIT_STATUSES, nextPmsmaDate,
  type AncVisitDto, type AshaVisitDto, type CheckinDto, type FamilyContactDto, type HospitalDto, type PatientDto, type PmsmaVisitDto, type PregnancyDto, type ReferralDto, type VaccinationDto,
} from '@matruraksha/shared';
import { ClipboardPlus, HeartPulse, Phone } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { MessageThread } from '../../components/MessageThread';
import { PatientTimeline } from '../../components/PatientTimeline';
import { Badge, Button, Card, Empty, Field, Input, KV, Modal, PageHeader, RiskBadge, Select, SyncBadge, Tabs, Textarea } from '../../components/ui';
import { useLocalList, useLocalRecord } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { fmtDate, fmtDateTime, todayDate } from '../../lib/format';
import { nowIso, uuid } from '../../lib/ids';
import { invalidateLocal } from '../../lib/queryClient';
import { dial } from '../../lib/sos/service';
import { saveLocal } from '../../lib/store/records';
import { syncNow } from '../../lib/sync/engine';
import { ReminderList } from '../mother/MotherReminders';
import { ContactsManager } from '../mother/MotherContacts';

type Tab = 'overview' | 'timeline' | 'checkins' | 'visits' | 'anc' | 'ifa' | 'vaccines' | 'pmsma' | 'referrals' | 'messages';
type Kind = 'anc' | 'vaccine' | 'pmsma' | 'referral';

export function AshaPatientDetail() {
  const { t, lang } = useT();
  const { id = '' } = useParams();
  const [tab, setTab] = useState<Tab>('overview');
  const [modal, setModal] = useState<{ kind: Kind; data: Record<string, unknown> } | null>(null);
  const patient = useLocalRecord<PatientDto>('patient', id);
  const o = { patientId: id };
  const pregs = useLocalList<PregnancyDto>('pregnancy', o);
  const checkins = useLocalList<CheckinDto>('checkin', o);
  const visits = useLocalList<AshaVisitDto>('ashaVisit', o);
  const anc = useLocalList<AncVisitDto>('ancVisit', { ...o, order: 'asc' });
  const vacc = useLocalList<VaccinationDto>('vaccination', { ...o, order: 'asc' });
  const pmsma = useLocalList<PmsmaVisitDto>('pmsmaVisit', o);
  const refs = useLocalList<ReferralDto>('referral', o);
  const contacts = useLocalList<FamilyContactDto>('familyContact', o);
  const hospitals = useLocalList<HospitalDto>('hospital', { order: 'asc' });
  if (!patient.data) return <Empty>{t('patients.empty')}</Empty>;
  const p = patient.data.data;
  const preg = pregs.data?.find((x) => x.data.status === 'ACTIVE')?.data;
  const ga = preg ? gestationalAge({ edd: preg.eddDate, lmp: preg.lmpDate }) : null;
  const hospName = (hid?: string | null) => hospitals.data?.find((h) => h.id === hid)?.data.name ?? '—';

  const tabs: Array<{ id: Tab; label: string }> = (['overview', 'timeline', 'checkins', 'visits', 'anc', 'ifa', 'vaccines', 'pmsma', 'referrals', 'messages'] as Tab[]).map((x) => ({ id: x, label: t(`patients.${x}`) }));
  const open = (kind: Kind, data: object = {}) => setModal({ kind, data: { ...data } as Record<string, unknown> });

  const RowCard = ({ title, sub, badge, sync, onClick }: { title: string; sub?: string; badge?: React.ReactNode; sync: 'pending' | 'synced' | 'conflict' | 'rejected'; onClick?: () => void }) => (
    <Card className="flex items-center gap-3" onClick={onClick} role={onClick ? 'button' : undefined}>
      <div className="flex-1"><p className="font-semibold">{title}</p>{sub && <p className="text-sm text-muted">{sub}</p>}<SyncBadge status={sync} /></div>
      {badge}
    </Card>
  );

  return (
    <div className="space-y-4">
      <PageHeader title={p.name} back="/asha/patients" />
      <Card className={p.latestRiskLevel === 'RED' ? 'border-2 border-red-600' : ''}>
        <div className="flex items-start justify-between">
          <div>
            <p className="font-mono text-sm text-muted">{p.patientCode}</p>
            <p className="text-sm">{p.village}, {p.district}{p.age ? ` · ${p.age}` : ''}</p>
            {ga && <p className="mt-1 font-semibold">{t('home.pregnancyWeek', { weeks: ga.weeks })} · {t('patients.edd', { date: fmtDate(preg?.eddDate, lang) })}</p>}
          </div>
          <RiskBadge level={p.latestRiskLevel} />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Button size="sm" variant="secondary" onClick={() => void dial(p.phone)}><Phone className="size-4" aria-hidden />{t('common.call')}</Button>
          <Link to={`/asha/patients/${id}/visit`}><Button size="sm" block><ClipboardPlus className="size-4" aria-hidden />{t('patients.newVisit')}</Button></Link>
          <Link to={`/asha/patients/${id}/checkin`}><Button size="sm" block variant="outline"><HeartPulse className="size-4" aria-hidden />{t('nav.checkin')}</Button></Link>
        </div>
      </Card>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="space-y-3">
          <Card>
            <KV k={t('common.phone')} v={p.phone} />
            <KV k={t('profile.bloodGroup')} v={p.bloodGroup ?? '—'} />
            <KV k={t('profile.lmp')} v={fmtDate(preg?.lmpDate, lang)} />
            <KV k={t('profile.edd')} v={fmtDate(preg?.eddDate, lang)} />
            <KV k={t('profile.gravida')} v={preg?.gravida ?? '—'} />
            <KV k={t('profile.rchId')} v={preg?.rchId ?? '—'} />
            <KV k={t('patients.highRiskFactors')} v={preg?.highRiskFactors?.join(', ') || '—'} />
          </Card>
          <h2 className="font-bold">{t('patients.familyContacts')}</h2>
          <ContactsManager patientId={id} />
          {(contacts.data ?? []).length === 0 && null}
        </div>
      )}
      {tab === 'timeline' && <PatientTimeline patientId={id} linkBase="/asha" />}
      {tab === 'checkins' && ((checkins.data ?? []).length === 0 ? <Empty>{t('home.noCheckin')}</Empty> : checkins.data!.map((c) => (
        <Link key={c.id} to={`/asha/checkin/${c.id}`} className="mb-2 block"><RowCard title={fmtDateTime(c.data.recordedAt, lang)} sub={c.data.symptoms.filter((s) => s.present).map((s) => t(`symptom.${s.code}`)).join(', ') || t('checkin.selectedNone')} badge={<RiskBadge level={c.data.risk?.level} />} sync={c.syncStatus} /></Link>
      )))}
      {tab === 'visits' && (
        <div className="space-y-2">
          <Link to={`/asha/patients/${id}/visit`}><Button block variant="secondary">+ {t('patients.newVisit')}</Button></Link>
          {(visits.data ?? []).map((v) => <RowCard key={v.id} title={`${fmtDateTime(v.data.visitDate, lang)} · ${t(`visit.type.${v.data.visitType}`)}`} sub={[v.data.observations, v.data.nextVisitDate && `${t('visit.nextVisit')}: ${fmtDate(v.data.nextVisitDate, lang)}`].filter(Boolean).join(' · ')} badge={v.data.riskLevel ? <RiskBadge level={v.data.riskLevel} /> : undefined} sync={v.syncStatus} />)}
        </div>
      )}
      {tab === 'anc' && (
        <div className="space-y-2">
          <Button block variant="secondary" onClick={() => open('anc', { visitNumber: (anc.data?.length ?? 0) + 1, status: 'SCHEDULED' })}>+ {t('patients.addAnc')}</Button>
          {(anc.data ?? []).map((a) => <RowCard key={a.id} onClick={() => open('anc', a.data)} title={t('timeline.event.anc', { n: a.data.visitNumber })} sub={`${fmtDate(a.data.completedDate ?? a.data.scheduledDate, lang)} · ${a.data.facility ?? ''}`} badge={<Badge tone={a.data.status === 'COMPLETED' ? 'green' : a.data.status === 'MISSED' ? 'yellow' : 'neutral'}>{t(`status.${a.data.status}`)}</Badge>} sync={a.syncStatus} />)}
        </div>
      )}
      {tab === 'ifa' && (
        <div className="space-y-3">
          <Card>{(visits.data ?? []).filter((v) => v.data.ifaAdherence !== 'UNKNOWN').slice(0, 1).map((v) => <KV key={v.id} k={t('visit.ifaAdherence')} v={`${t(`visit.ifa.${v.data.ifaAdherence}`)} (${fmtDate(v.data.visitDate, lang)})`} />)}
            <KV k={t('visit.ifaGiven')} v={(visits.data ?? []).reduce((s, v) => s + (v.data.ifaTabletsGiven ?? 0), 0)} />
          </Card>
          <ReminderList patientId={id} />
        </div>
      )}
      {tab === 'vaccines' && (
        <div className="space-y-2">
          <Button block variant="secondary" onClick={() => open('vaccine', { vaccine: 'TD1', status: 'SCHEDULED' })}>+ {t('patients.addVaccine')}</Button>
          {(vacc.data ?? []).map((v) => <RowCard key={v.id} onClick={() => open('vaccine', v.data)} title={t(`vaccine.${v.data.vaccine}`)} sub={`${t('vaccine.due')}: ${fmtDate(v.data.dueDate, lang)} · ${t('vaccine.given')}: ${fmtDate(v.data.givenDate, lang)}`} badge={<Badge tone={v.data.status === 'COMPLETED' ? 'green' : 'neutral'}>{t(`status.${v.data.status}`)}</Badge>} sync={v.syncStatus} />)}
        </div>
      )}
      {tab === 'pmsma' && (
        <div className="space-y-2">
          <Button block variant="secondary" onClick={() => open('pmsma', { scheduledDate: nextPmsmaDate(), status: 'SCHEDULED' })}>+ {t('patients.addPmsma')}</Button>
          {(pmsma.data ?? []).map((v) => <RowCard key={v.id} onClick={() => open('pmsma', v.data)} title={fmtDate(v.data.scheduledDate, lang)} sub={[v.data.facility, v.data.findings].filter(Boolean).join(' · ')} badge={<Badge tone={v.data.status === 'COMPLETED' ? 'green' : 'neutral'}>{t(`status.${v.data.status}`)}</Badge>} sync={v.syncStatus} />)}
        </div>
      )}
      {tab === 'referrals' && (
        <div className="space-y-2">
          <Button block variant="secondary" onClick={() => open('referral', { urgency: 'URGENT', status: 'CREATED', referredAt: nowIso() })}>+ {t('patients.newReferral')}</Button>
          {(refs.data ?? []).map((r) => <RowCard key={r.id} onClick={() => open('referral', r.data)} title={`${hospName(r.data.hospitalId)} · ${t(`referral.urgency.${r.data.urgency}`)}`} sub={`${fmtDateTime(r.data.referredAt, lang)} · ${r.data.reason}`} badge={<Badge tone={r.data.urgency === 'EMERGENCY' ? 'red' : 'neutral'}>{t(`referral.status.${r.data.status}`)}</Badge>} sync={r.syncStatus} />)}
        </div>
      )}
      {tab === 'messages' && <MessageThread patientId={id} />}

      {modal && <RecordModal kind={modal.kind} initial={modal.data} patientId={id} hospitals={(hospitals.data ?? []).map((h) => h.data)} onClose={() => setModal(null)} />}
    </div>
  );
}

function RecordModal({ kind, initial, patientId, hospitals, onClose }: { kind: Kind; initial: Record<string, unknown>; patientId: string; hospitals: HospitalDto[]; onClose: () => void }) {
  const { t } = useT();
  const [d, setD] = useState<Record<string, unknown>>({ id: uuid(), patientId, ...initial });
  const set = (k: string, v: unknown) => setD((x) => ({ ...x, [k]: v === '' ? null : v }));
  const s = (k: string) => (d[k] as string | null | undefined) ?? '';
  const entity = { anc: 'ancVisit', vaccine: 'vaccination', pmsma: 'pmsmaVisit', referral: 'referral' } as const;
  const save = async () => {
    await saveLocal(entity[kind], d as { id: string });
    await invalidateLocal();
    void syncNow();
    onClose();
  };
  const StatusSel = () => <Field label={t('common.status')}><Select value={s('status')} onChange={(e) => set('status', e.target.value)}>{VISIT_STATUSES.map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}</Select></Field>;
  const title = { anc: t('patients.addAnc'), vaccine: t('patients.addVaccine'), pmsma: t('patients.addPmsma'), referral: t('referral.title') }[kind];
  return (
    <Modal open onClose={onClose} title={title}>
      <div className="space-y-3">
        {kind === 'anc' && (<>
          <Field label={t('anc.visitNumber')}><Input inputMode="numeric" value={String(d.visitNumber ?? '')} onChange={(e) => set('visitNumber', Number(e.target.value) || 1)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('anc.scheduled')}><Input type="date" value={s('scheduledDate')} onChange={(e) => set('scheduledDate', e.target.value)} /></Field>
            <Field label={t('anc.completed')}><Input type="date" value={s('completedDate')} onChange={(e) => set('completedDate', e.target.value)} /></Field>
          </div>
          <Field label={t('anc.facility')}><Input value={s('facility')} onChange={(e) => set('facility', e.target.value)} /></Field>
          <StatusSel />
          <Field label={t('common.notes')}><Textarea value={s('notes')} onChange={(e) => set('notes', e.target.value)} /></Field>
        </>)}
        {kind === 'vaccine' && (<>
          <Field label={t('patients.vaccines')}><Select value={s('vaccine')} onChange={(e) => set('vaccine', e.target.value)}>{VACCINES.map((v) => <option key={v} value={v}>{t(`vaccine.${v}`)}</option>)}</Select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('vaccine.due')}><Input type="date" value={s('dueDate')} onChange={(e) => set('dueDate', e.target.value)} /></Field>
            <Field label={t('vaccine.given')}><Input type="date" value={s('givenDate')} onChange={(e) => set('givenDate', e.target.value)} /></Field>
          </div>
          <StatusSel />
        </>)}
        {kind === 'pmsma' && (<>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('pmsma.scheduled')}><Input type="date" value={s('scheduledDate')} onChange={(e) => set('scheduledDate', e.target.value)} /></Field>
            <Field label={t('pmsma.attended')}><Input type="date" value={s('attendedDate')} onChange={(e) => set('attendedDate', e.target.value)} /></Field>
          </div>
          <Field label={t('anc.facility')}><Input value={s('facility')} onChange={(e) => set('facility', e.target.value)} /></Field>
          <StatusSel />
          <Field label={t('pmsma.findings')}><Textarea value={s('findings')} onChange={(e) => set('findings', e.target.value)} /></Field>
        </>)}
        {kind === 'referral' && (<>
          <Field label={t('referral.hospital')}><Select value={s('hospitalId')} onChange={(e) => set('hospitalId', e.target.value)}><option value="">—</option>{hospitals.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></Field>
          <Field label={t('referral.reason')}><Textarea value={s('reason')} onChange={(e) => set('reason', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('referral.urgency')}><Select value={s('urgency')} onChange={(e) => set('urgency', e.target.value)}>{REFERRAL_URGENCY.map((x) => <option key={x} value={x}>{t(`referral.urgency.${x}`)}</option>)}</Select></Field>
            <Field label={t('common.status')}><Select value={s('status')} onChange={(e) => set('status', e.target.value)}>{REFERRAL_STATUSES.map((x) => <option key={x} value={x}>{t(`referral.status.${x}`)}</option>)}</Select></Field>
          </div>
          <Field label={t('referral.outcome')}><Textarea value={s('outcome')} onChange={(e) => set('outcome', e.target.value)} /></Field>
        </>)}
        <Button block onClick={() => void save()} disabled={kind === 'referral' && s('reason').trim().length < 2}>{t('common.save')}</Button>
        <p className="text-xs text-muted">{todayDate()}</p>
      </div>
    </Modal>
  );
}
