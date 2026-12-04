import { familyContactPayload, type FamilyContactDto } from '@matruraksha/shared';
import { Phone, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge, Banner, Button, Card, Checkbox, Empty, Field, Input, Modal, PageHeader, Select, SyncBadge } from '../../components/ui';
import { useLocalList, useMyPatientId } from '../../hooks/useLocal';
import { useT } from '../../i18n';
import { uuid } from '../../lib/ids';
import { invalidateLocal } from '../../lib/queryClient';
import { dial } from '../../lib/sos/service';
import { saveLocal } from '../../lib/store/records';
import { syncNow } from '../../lib/sync/engine';

const RELATIONS = ['HUSBAND', 'MOTHER', 'MOTHER_IN_LAW', 'FATHER', 'SIBLING', 'NEIGHBOUR', 'OTHER'];

export function ContactsManager({ patientId }: { patientId: string }) {
  const { t, tv } = useT();
  const list = useLocalList<FamilyContactDto>('familyContact', { patientId, order: 'asc' });
  const [editing, setEditing] = useState<Partial<FamilyContactDto> | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState<FamilyContactDto | null>(null);

  const save = async () => {
    const draft = { id: uuid(), patientId, isPrimary: false, notifyOnSos: true, relation: 'HUSBAND', ...editing };
    const r = familyContactPayload.safeParse(draft);
    if (!r.success) {
      setErrors(Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), tv(i.message)])));
      return;
    }
    await saveLocal('familyContact', { ...(editing as object), ...r.data });
    await invalidateLocal();
    setEditing(null);
    void syncNow();
  };

  return (
    <div className="space-y-3">
      {(list.data ?? []).length === 0 && <Banner tone="warn">{t('contacts.empty')}</Banner>}
      {(list.data ?? []).map(({ data: c, syncStatus }) => (
        <Card key={c.id} className="flex items-center gap-3">
          <button className="flex-1 text-left" onClick={() => { setErrors({}); setEditing(c); }}>
            <p className="font-bold">{c.name} {c.isPrimary && <Badge tone="brand">{t('contacts.primary')}</Badge>}</p>
            <p className="text-sm text-muted">{t(`contacts.relation.${c.relation}`)} · {c.phone}</p>
            <div className="mt-1 flex gap-2">{c.notifyOnSos && <Badge tone="red">SOS</Badge>}<SyncBadge status={syncStatus} /></div>
          </button>
          <Button size="sm" variant="secondary" onClick={() => void dial(c.phone)} aria-label={t('common.call')}><Phone className="size-4" /></Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(c)} aria-label={t('common.delete')}><Trash2 className="size-4" /></Button>
        </Card>
      ))}
      {(list.data ?? []).length === 0 && <Empty>{t('common.noData')}</Empty>}
      <Button block variant="secondary" onClick={() => { setErrors({}); setEditing({}); }}>+ {t('contacts.add')}</Button>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? t('common.edit') : t('contacts.add')}>
        {editing && (
          <div className="space-y-3">
            <Field label={t('common.name')} error={errors.name}><Input value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label={t('common.phone')} error={errors.phone}><Input inputMode="tel" value={editing.phone ?? ''} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} /></Field>
            <Field label={t('contacts.relation')}>
              <Select value={editing.relation ?? 'HUSBAND'} onChange={(e) => setEditing({ ...editing, relation: e.target.value })}>
                {RELATIONS.map((r) => <option key={r} value={r}>{t(`contacts.relation.${r}`)}</option>)}
              </Select>
            </Field>
            <Checkbox label={t('contacts.primary')} checked={editing.isPrimary ?? false} onChange={(e) => setEditing({ ...editing, isPrimary: e.target.checked })} />
            <Checkbox label={t('contacts.notifyOnSos')} checked={editing.notifyOnSos ?? true} onChange={(e) => setEditing({ ...editing, notifyOnSos: e.target.checked })} />
            <Button block onClick={() => void save()}>{t('common.save')}</Button>
          </div>
        )}
      </Modal>
      <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title={t('contacts.deleteConfirm')}>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => setConfirmDelete(null)}>{t('common.cancel')}</Button>
          <Button variant="danger" onClick={async () => { await saveLocal('familyContact', confirmDelete!, { op: 'delete' }); await invalidateLocal(); setConfirmDelete(null); void syncNow(); }}>{t('common.delete')}</Button>
        </div>
      </Modal>
    </div>
  );
}

export function MotherContacts() {
  const { t } = useT();
  const pid = useMyPatientId();
  return (
    <div>
      <PageHeader title={t('contacts.title')} back="/mother/more" />
      {pid && <ContactsManager patientId={pid} />}
    </div>
  );
}
