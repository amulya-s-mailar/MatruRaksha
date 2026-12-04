import { Bell, Building2, ChevronRight, ClipboardList, Contact, History, Settings, ShieldCheck, UserRound } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '../../components/ui';
import { useT } from '../../i18n';

const items = [
  ['/mother/health', 'nav.timeline', ClipboardList],
  ['/mother/contacts', 'nav.contacts', Contact],
  ['/mother/asha', 'nav.asha', ShieldCheck],
  ['/mother/hospitals', 'nav.hospitals', Building2],
  ['/mother/notifications', 'nav.notifications', Bell],
  ['/mother/emergencies', 'nav.emergencyHistory', History],
  ['/mother/profile', 'nav.profile', UserRound],
  ['/mother/settings', 'nav.settings', Settings],
] as const;

export function MotherMore() {
  const { t } = useT();
  return (
    <div className="space-y-2">
      <h1 className="mb-4 text-2xl font-bold">{t('nav.more')}</h1>
      {items.map(([to, key, Icon]) => (
        <Link key={to} to={to} className="block">
          <Card className="flex min-h-16 items-center gap-4">
            <Icon className="size-6 text-brand-700" aria-hidden />
            <span className="flex-1 text-lg font-semibold">{t(key)}</span>
            <ChevronRight className="size-5 text-muted" aria-hidden />
          </Card>
        </Link>
      ))}
    </div>
  );
}
