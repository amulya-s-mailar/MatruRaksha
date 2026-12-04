import { zodResolver } from '@hookform/resolvers/zod';
import { eddFromLmp, registerSchema } from '@matruraksha/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import type { z } from 'zod';
import { Banner, Button, Card, Checkbox, Field, Input } from '../../components/ui';
import { useT } from '../../i18n';
import { api, ApiError } from '../../lib/api';
import { useSettings } from '../../lib/settings';
import { LanguageToggle } from './LanguageToggle';

type Form = z.input<typeof registerSchema>;

export function Register() {
  const { t, tv } = useT();
  const nav = useNavigate();
  const lang = useSettings((s) => s.language);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const { register, handleSubmit, watch, setValue, formState } = useForm<Form>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'MOTHER', preferredLanguage: lang, consentSms: true },
  });
  const role = watch('role');
  const lmp = watch('lmpDate');
  const err = (k: keyof Form) => {
    const e = formState.errors[k];
    return e ? tv(e.message as string) : undefined;
  };

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      const body = { ...v, age: v.age ? Number(v.age) : undefined, lmpDate: v.lmpDate || undefined, eddDate: v.eddDate || undefined, ashaCode: v.ashaCode || undefined };
      const res = await api<{ status: string }>('/api/auth/register', { method: 'POST', body, auth: false });
      setDone(res.status === 'PENDING' ? t('auth.ashaPending') : t('auth.registered'));
      if (res.status !== 'PENDING') setTimeout(() => nav('/login'), 1500);
    } catch (e) {
      setError(e instanceof ApiError && e.isNetwork ? t('common.onlineOnly') : e instanceof ApiError && e.code === 'PHONE_ALREADY_REGISTERED' ? t('auth.haveAccount') : t('common.error'));
    }
  };

  return (
    <div className="mx-auto max-w-md px-5 py-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('auth.register')}</h1>
        <LanguageToggle />
      </div>
      {done ? (
        <Card><Banner tone="success">{done}</Banner><Link to="/login" className="mt-4 block text-center font-semibold text-brand-700">{t('auth.login')}</Link></Card>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div>
            <span className="mb-1.5 block font-semibold">{t('auth.iAm')}</span>
            <div className="grid grid-cols-2 gap-2">
              {(['MOTHER', 'ASHA'] as const).map((r) => (
                <button type="button" key={r} onClick={() => setValue('role', r)} aria-pressed={role === r}
                  className={`min-h-14 rounded-xl border text-base font-semibold ${role === r ? 'border-brand-700 bg-brand-50 text-brand-800' : 'border-line bg-white'}`}>
                  {t(r === 'MOTHER' ? 'auth.roleMother' : 'auth.roleAsha')}
                </button>
              ))}
            </div>
          </div>
          <Field label={t('common.name')} error={err('name')}><Input autoComplete="name" {...register('name')} /></Field>
          <Field label={t('auth.phone')} error={err('phone')}><Input inputMode="numeric" autoComplete="tel" {...register('phone')} /></Field>
          <Field label={t('auth.password')} error={err('password')}><Input type="password" autoComplete="new-password" {...register('password')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('common.village')} error={err('village')}><Input {...register('village')} /></Field>
            <Field label={t('common.district')} error={err('district')}><Input {...register('district')} /></Field>
          </div>
          {role === 'MOTHER' ? (
            <>
              <Field label={t('auth.age')} error={err('age')}><Input inputMode="numeric" {...register('age')} /></Field>
              <Field label={t('auth.lmpDate')} hint={lmp ? t('profile.eddCalculated', { date: eddFromLmp(lmp) }) : undefined}><Input type="date" {...register('lmpDate')} /></Field>
              <Field label={t('auth.eddDate')}><Input type="date" {...register('eddDate')} /></Field>
              <div className="space-y-2">
                <span className="block font-semibold">{t('auth.consentTitle')}</span>
                <Checkbox label={t('auth.consentData')} {...register('consentDataProcessing')} />
                {err('consentDataProcessing') && <p className="text-sm font-medium text-red-700">{err('consentDataProcessing')}</p>}
                <Checkbox label={t('auth.consentSms')} {...register('consentSms')} />
              </div>
            </>
          ) : (
            <Field label={t('auth.ashaCode')}><Input {...register('ashaCode')} /></Field>
          )}
          {error && <Banner tone="warn">{error}</Banner>}
          <Button type="submit" block size="lg" loading={formState.isSubmitting}>{t('auth.register')}</Button>
          <Link to="/login" className="block text-center font-semibold text-brand-700">{t('auth.haveAccount')}</Link>
        </form>
      )}
    </div>
  );
}
