import type { Language } from '@matruraksha/shared';

const locale = (l: Language) => (l === 'kn' ? 'kn-IN' : 'en-IN');

export function fmtDateTime(iso: string | null | undefined, lang: Language): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(locale(lang), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function fmtDate(iso: string | null | undefined, lang: Language): string {
  if (!iso) return '—';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso);
  return d.toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fmtTime(iso: string | null | undefined, lang: Language): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString(locale(lang), { hour: '2-digit', minute: '2-digit' });
}

export const todayDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
