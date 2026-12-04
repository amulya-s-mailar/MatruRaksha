import type { RiskLevel } from '@matruraksha/shared';
import { AlertTriangle, CheckCircle2, CloudOff, Loader2, X } from 'lucide-react';
import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, forwardRef, useEffect } from 'react';
import { Link } from 'react-router';
import { useT } from '../i18n';
import type { SyncStatus } from '../lib/store/records';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');
export { cx };

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 active:bg-brand-900 disabled:bg-brand-700/50',
  secondary: 'bg-brand-50 text-brand-800 hover:bg-brand-100 border border-brand-100',
  outline: 'bg-white text-ink border border-line hover:bg-canvas',
  ghost: 'text-brand-800 hover:bg-brand-50',
  danger: 'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 disabled:bg-red-600/50',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'md' | 'lg' | 'sm'; loading?: boolean; block?: boolean }>(
  function Button({ variant = 'primary', size = 'md', loading, block, className, children, disabled, ...rest }, ref) {
    const sizes = { sm: 'min-h-10 px-3 text-sm', md: 'min-h-12 px-5 text-base', lg: 'min-h-14 px-6 text-lg' };
    return (
      <button
        ref={ref}
        className={cx('inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed', variants[variant], sizes[size], block && 'w-full', className)}
        disabled={disabled || loading}
        {...rest}
      >
        {loading && <Loader2 className="size-5 animate-spin" aria-hidden />}
        {children}
      </button>
    );
  },
);

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('rounded-2xl border border-line bg-white p-4 shadow-[0_1px_2px_rgba(16,35,31,0.04)]', className)} {...rest}>
      {children}
    </div>
  );
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-semibold text-ink">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-sm text-muted">{hint}</span>}
      {error && (
        <span role="alert" className="mt-1 block text-sm font-medium text-red-700">
          {error}
        </span>
      )}
    </label>
  );
}

const inputCls = 'block w-full min-h-12 rounded-xl border border-line bg-white px-4 text-base text-ink placeholder:text-muted/70 focus:border-brand-500';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(inputCls, className)} {...rest} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cx(inputCls, 'appearance-none bg-[length:1.2rem] pr-10', className)} {...rest}>
      {children}
    </select>
  );
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx(inputCls, 'min-h-24 py-3', className)} {...rest} />;
});

export function Checkbox({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-white p-3">
      <input type="checkbox" className="mt-1 size-6 shrink-0 accent-brand-700" {...rest} />
      <span className="text-[15px] leading-relaxed">{label}</span>
    </label>
  );
}

export function Badge({ tone = 'neutral', children, className }: { tone?: 'neutral' | 'green' | 'yellow' | 'red' | 'brand'; children: ReactNode; className?: string }) {
  const tones = {
    neutral: 'bg-slate-100 text-slate-700',
    green: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
    yellow: 'bg-amber-50 text-amber-900 ring-1 ring-amber-300',
    red: 'bg-red-600 text-white',
    brand: 'bg-brand-50 text-brand-800',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold', tones[tone], className)}>{children}</span>;
}

export function RiskBadge({ level }: { level: RiskLevel | null | undefined }) {
  const { t } = useT();
  if (!level) return <Badge>{t('ashaDash.unassessed')}</Badge>;
  return <Badge tone={level === 'RED' ? 'red' : level === 'YELLOW' ? 'yellow' : 'green'}>{t(`risk.${level}`)}</Badge>;
}

export function SyncBadge({ status }: { status: SyncStatus }) {
  const { t } = useT();
  if (status === 'synced')
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="size-3.5" aria-hidden /> {t('sync.synced')}
      </span>
    );
  if (status === 'pending')
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
        <CloudOff className="size-3.5" aria-hidden /> {t('sync.local')}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
      <AlertTriangle className="size-3.5" aria-hidden /> {t(status === 'conflict' ? 'sync.conflict' : 'sync.error')}
    </span>
  );
}

export function PageHeader({ title, back, action }: { title: string; back?: string; action?: ReactNode }) {
  const { t } = useT();
  return (
    <div className="mb-4 flex items-center gap-3">
      {back && (
        <Link to={back} className="-ml-2 rounded-xl px-2 py-2 text-brand-800" aria-label={t('common.back')}>
          ←
        </Link>
      )}
      <h1 className="flex-1 text-2xl font-bold tracking-tight">{title}</h1>
      {action}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-line bg-white/60 p-6 text-center text-muted">{children}</div>;
}

export function Banner({ tone = 'info', children, action }: { tone?: 'info' | 'warn' | 'danger' | 'success'; children: ReactNode; action?: ReactNode }) {
  const tones = {
    info: 'bg-brand-50 text-brand-900 border-brand-100',
    warn: 'bg-amber-50 text-amber-900 border-amber-200',
    danger: 'bg-red-600 text-white border-red-700',
    success: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex items-center gap-3 rounded-xl border px-4 py-3 text-[15px]', tones[tone])}>
      <div className="flex-1">{children}</div>
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-start gap-3">
          <h2 className="flex-1 text-xl font-bold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-canvas" aria-label="Close">
            <X className="size-6" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: Array<{ id: T; label: string }>; value: T; onChange: (v: T) => void }) {
  return (
    <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={cx('min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold', value === tab.id ? 'bg-brand-700 text-white' : 'bg-white text-ink ring-1 ring-line')}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function Spinner() {
  return <Loader2 className="mx-auto my-8 size-8 animate-spin text-brand-700" aria-label="Loading" />;
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'red' | 'yellow' | 'green' }) {
  const toneCls = tone === 'red' ? 'text-red-700' : tone === 'yellow' ? 'text-amber-700' : tone === 'green' ? 'text-emerald-700' : 'text-ink';
  return (
    <Card className="p-4">
      <div className={cx('text-3xl font-bold tabular-nums', toneCls)}>{value}</div>
      <div className="mt-1 text-sm text-muted">{label}</div>
    </Card>
  );
}

export function KV({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-2 last:border-0">
      <span className="text-muted">{k}</span>
      <span className="text-right font-medium">{v}</span>
    </div>
  );
}
