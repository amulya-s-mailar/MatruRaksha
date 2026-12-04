import type { RuleSet } from '@matruraksha/risk-engine';
import { useEffect, useState } from 'react';
import { Badge, Banner, Button, Card, Textarea } from '../../components/ui';
import { useT } from '../../i18n';
import { api, ApiError } from '../../lib/api';
import { SettingsPage } from '../common/Settings';
import { useRemote } from './common';

/** Provider status + risk rule-set editor (changes are validated and audited server-side). */
export function AdminSettings() {
  const { t } = useT();
  const providers = useRemote<{ sms: { name: string; configured: boolean }; push: { name: string; configured: boolean } }>(['providers'], '/api/admin/settings/providers');
  const rules = useRemote<{ ruleSet: RuleSet }>(['ruleset'], '/api/admin/settings/ruleset');
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ tone: 'success' | 'warn'; text: string } | null>(null);
  useEffect(() => { if (rules.data) setText(JSON.stringify(rules.data.ruleSet, null, 2)); }, [rules.data]);
  const save = async () => {
    setMsg(null);
    try {
      const ruleSet = JSON.parse(text) as unknown;
      await api('/api/admin/settings/ruleset', { method: 'PUT', body: { ruleSet } });
      setMsg({ tone: 'success', text: t('admin.saved') });
      await rules.refetch();
    } catch (e) {
      setMsg({ tone: 'warn', text: e instanceof ApiError ? `${e.code} ${JSON.stringify(e.details ?? '')}` : String(e) });
    }
  };
  const P = ({ label, p }: { label: string; p?: { name: string; configured: boolean } }) => (
    <div className="flex items-center justify-between border-b border-line py-2 last:border-0">
      <span>{label}</span>
      {p && (p.configured ? <Badge tone="green">{t('admin.settings.configured')} ({p.name})</Badge> : <Badge tone="yellow">{t('admin.settings.notConfigured')}</Badge>)}
    </div>
  );
  return (
    <div className="space-y-4">
      <SettingsPage admin />
      <Card>
        <h2 className="mb-2 font-bold">{t('admin.settings.providers')}</h2>
        <P label={t('admin.settings.smsProvider')} p={providers.data?.sms} />
        <P label={t('admin.settings.pushProvider')} p={providers.data?.push} />
      </Card>
      <Card className="space-y-3">
        <h2 className="font-bold">{t('admin.settings.ruleset')}</h2>
        <Banner tone="warn">{t('admin.settings.rulesetHint')}</Banner>
        {rules.data && rules.data.ruleSet.reviewStatus !== 'REVIEWED' && <Banner tone="info">{t('risk.pendingReview')}</Banner>}
        <Textarea className="min-h-96 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        {msg && <Banner tone={msg.tone}>{msg.text}</Banner>}
        <Button onClick={() => void save()}>{t('common.save')}</Button>
      </Card>
    </div>
  );
}
