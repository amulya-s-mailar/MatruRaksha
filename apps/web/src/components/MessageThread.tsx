import type { MessageDto } from '@matruraksha/shared';
import { Send } from 'lucide-react';
import { useState } from 'react';
import { useLocalList } from '../hooks/useLocal';
import { useT } from '../i18n';
import { useSession } from '../lib/auth/session';
import { fmtDateTime } from '../lib/format';
import { nowIso, uuid } from '../lib/ids';
import { invalidateLocal } from '../lib/queryClient';
import { saveLocal } from '../lib/store/records';
import { syncNow } from '../lib/sync/engine';
import { Button, Empty, Input, cx } from './ui';

/** Mother ↔ ASHA messages. Written offline, delivered on next sync. */
export function MessageThread({ patientId }: { patientId: string }) {
  const { t, lang } = useT();
  const user = useSession((s) => s.user);
  const list = useLocalList<MessageDto>('message', { patientId, order: 'asc' });
  const [text, setText] = useState('');
  const send = async () => {
    const body = text.trim();
    if (!body || !user) return;
    setText('');
    await saveLocal('message', { id: uuid(), patientId, body, sentAt: nowIso(), senderId: user.id, senderRole: user.role, senderName: user.name });
    await invalidateLocal();
    void syncNow();
  };
  return (
    <div className="space-y-3">
      {(list.data ?? []).length === 0 && <Empty>{t('asha.noMessages')}</Empty>}
      <ul className="space-y-2">
        {(list.data ?? []).map(({ data: m, syncStatus }) => {
          const mine = m.senderId === user?.id;
          return (
            <li key={m.id} className={cx('flex', mine ? 'justify-end' : 'justify-start')}>
              <div className={cx('max-w-[85%] rounded-2xl px-4 py-2', mine ? 'bg-brand-700 text-white' : 'bg-white ring-1 ring-line')}>
                {!mine && <p className="text-xs font-semibold text-brand-800">{m.senderName}</p>}
                <p className="whitespace-pre-wrap">{m.body}</p>
                <p className={cx('mt-1 text-[11px]', mine ? 'text-white/80' : 'text-muted')}>{fmtDateTime(m.sentAt, lang)}{syncStatus === 'pending' ? ` · ${t('asha.pendingSend')}` : ''}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('asha.typeMessage')} maxLength={1000} />
        <Button type="submit" aria-label={t('common.send')}><Send className="size-5" aria-hidden /></Button>
      </form>
    </div>
  );
}
