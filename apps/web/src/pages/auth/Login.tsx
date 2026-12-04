import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type Role } from '@matruraksha/shared';
import { Phone } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import type { z } from 'zod';
import { Banner, Button, Card, Field, Input } from '../../components/ui';
import { useT } from '../../i18n';
import { ApiError } from '../../lib/api';
import { useSession } from '../../lib/auth/session';
import { dial } from '../../lib/sos/service';
import { syncNow } from '../../lib/sync/engine';
import { LanguageToggle } from './LanguageToggle';

const HOME: Record<Role, string> = { MOTHER: '/mother', ASHA: '/asha', ADMIN: '/admin' };
type Form = z.input<typeof loginSchema>;

export function Login() {
  const { t, tv } = useT();
  const nav = useNavigate();
  const login = useSession((s) => s.login);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Form>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      const r = await login(v.phone, v.password);
      if (r.offline) setInfo(t('auth.offlineLogin'));
      else await syncNow();
      const role = useSession.getState().user!.role;
      nav(HOME[role], { replace: true });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'ERR';
      setError(
        code === 'INVALID_CREDENTIALS' ? t('auth.invalidCredentials')
        : code === 'ACCOUNT_PENDING' ? t('auth.accountPending')
        : code === 'ACCOUNT_DISABLED' ? t('auth.accountDisabled')
        : code === 'OFFLINE_LOGIN_UNAVAILABLE' ? t('auth.offlineLoginUnavailable')
        : t('common.error'),
      );
    }
  };

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col px-5 py-6">
      <div className="flex justify-end"><LanguageToggle /></div>
      <div className="mt-8 mb-6 text-center">
        <img src="/favicon.svg" alt="" className="mx-auto size-16" />
        <h1 className="mt-3 text-3xl font-bold text-brand-800">{t('app.name')}</h1>
        <p className="text-muted">{t('app.tagline')}</p>
      </div>
      <Card className="p-5">
        <h2 className="mb-4 text-xl font-bold">{t('auth.loginTitle')}</h2>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field label={t('auth.phone')} error={formState.errors.phone && tv(formState.errors.phone.message)}>
            <Input inputMode="numeric" autoComplete="tel" maxLength={14} {...register('phone')} />
          </Field>
          <Field label={t('auth.password')} error={formState.errors.password && tv(formState.errors.password.message)}>
            <Input type="password" autoComplete="current-password" {...register('password')} />
          </Field>
          {error && <Banner tone="warn">{error}</Banner>}
          {info && <Banner tone="success">{info}</Banner>}
          <Button type="submit" block size="lg" loading={formState.isSubmitting}>{t('auth.login')}</Button>
        </form>
        <Link to="/register" className="mt-4 block text-center font-semibold text-brand-700">{t('auth.noAccount')}</Link>
      </Card>
      <button onClick={() => void dial('108')} className="mt-6 flex min-h-14 items-center justify-center gap-2 rounded-xl bg-red-600 text-lg font-bold text-white">
        <Phone className="size-6" aria-hidden /> {t('sos.call108')}
      </button>
      <p className="mt-6 text-center text-xs text-muted">{t('auth.demoHint')}</p>
    </div>
  );
}
