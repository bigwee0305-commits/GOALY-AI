import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { UserPublic } from '@goaly/shared';
import type { ApiMode } from '../api/client.js';
import { api } from '../api/index.js';
import type { EndpointClientError } from '../api/errors.js';
import { DemoLabel, PageHeading, SurfaceCard } from '../components/ui.js';
import { createSubmissionGuard } from './goals-model.js';
import { settingsDraftFromProfile, validateSettingsDraft, type SettingsDraft } from './settings-model.js';

const LANGUAGES: Record<string, string> = { uz: 'O‘zbekcha', ru: 'Ruscha', en: 'Inglizcha' };
const WEEKDAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];
const inputClass = 'mt-1 min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/20';

function errorMessage(error: unknown) {
  const candidate = error as Partial<EndpointClientError>;
  if (candidate?.details?.length) return candidate.details.map((item) => item.message).join(' ');
  return candidate?.message || 'Sozlamalarni saqlab bo‘lmadi. Qayta urinib ko‘ring.';
}

function ProfileField({ label, value }: { label: string; value: string }) {
  return <div className="flex flex-col gap-1 border-b border-slate-800 py-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"><dt className="text-sm text-slate-400">{label}</dt><dd className="break-words text-sm font-medium text-slate-100">{value}</dd></div>;
}

export function ProfileScreen({
  profile,
  mode,
  onProfileUpdated,
}: {
  profile: UserPublic;
  mode: ApiMode;
  onProfileUpdated: (profile: UserPublic) => void;
}) {
  const [draft, setDraft] = useState<SettingsDraft>(() => settingsDraftFromProfile(profile));
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const runMutation = useRef(createSubmissionGuard()).current;
  const savedDraft = settingsDraftFromProfile(profile);
  const dirty = Object.keys(savedDraft).some((key) => draft[key as keyof SettingsDraft] !== savedDraft[key as keyof SettingsDraft]);

  useEffect(() => {
    setDraft(settingsDraftFromProfile(profile));
  }, [profile.updated_at]);

  function change<Key extends keyof SettingsDraft>(key: Key, value: SettingsDraft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setFeedback(null);
    setValidationErrors([]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const parsed = validateSettingsDraft(draft);
    if (!parsed.success) {
      setValidationErrors(parsed.error.issues.map((issue) => issue.message));
      return;
    }
    await runMutation(async () => {
      setSaving(true);
      try {
        const result = await api.updateSettings(parsed.data);
        onProfileUpdated(result.user);
        setDraft(settingsDraftFromProfile(result.user));
        setFeedback({ kind: 'success', text: 'Sozlamalar saqlandi.' });
      } catch (error) {
        setFeedback({ kind: 'error', text: errorMessage(error) });
      } finally {
        setSaving(false);
      }
    });
  }

  function cancel() {
    setDraft(settingsDraftFromProfile(profile));
    setFeedback(null);
    setValidationErrors([]);
  }

  return (
    <>
      <PageHeading eyebrow="Hisob" title="Profil va sozlamalar" description="Profil ma’lumotlari hamda eslatma afzalliklarini boshqaring." />
      <SurfaceCard className="max-w-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-4">
            <span aria-hidden="true" className="grid size-12 place-items-center rounded-2xl bg-emerald-400/10 text-lg font-semibold text-emerald-300">{profile.first_name.trim().charAt(0).toLocaleUpperCase('uz') || 'G'}</span>
            <div><h2 className="font-semibold text-white">{profile.first_name}</h2><p className="mt-1 text-xs text-slate-500">{mode === 'mock' ? 'Namuna profil' : 'Telegram orqali ulangan profil'}</p></div>
          </div>
          {mode === 'mock' && <DemoLabel>Demo profil</DemoLabel>}
        </div>
        <dl className="pt-2">
          <ProfileField label="Ism" value={profile.first_name} />
          <ProfileField label="Telegram username" value={profile.username ? `@${profile.username}` : 'Ko‘rsatilmagan'} />
        </dl>
      </SurfaceCard>

      <SurfaceCard className="mt-4 max-w-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-base font-semibold text-white">Afzalliklar va eslatmalar</h2><p className="mt-1 text-sm text-slate-400">Saqlangan qiymatlarni o‘zgartiring.</p></div>
          {mode === 'mock' && <DemoLabel>Demo sozlamalar</DemoLabel>}
        </div>
        <form className="mt-5 space-y-5" onSubmit={(event) => void submit(event)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-300">Til
              <select className={inputClass} onChange={(event) => change('language_code', event.target.value)} value={draft.language_code}>
                {!LANGUAGES[draft.language_code] && <option value={draft.language_code}>{draft.language_code}</option>}
                {Object.entries(LANGUAGES).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-300">Vaqt mintaqasi (IANA)
              <input autoComplete="off" className={inputClass} onChange={(event) => change('timezone', event.target.value)} placeholder="Asia/Tashkent" value={draft.timezone} />
            </label>
          </div>
          <fieldset className="space-y-4 rounded-xl border border-slate-800 p-4">
            <legend className="px-2 text-sm font-semibold text-slate-200">Eslatmalar</legend>
            <label className="flex min-h-11 items-center gap-3 text-sm text-slate-200">
              <input checked={draft.reminder_enabled} className="size-4 accent-emerald-400" onChange={(event) => change('reminder_enabled', event.target.checked)} type="checkbox" />
              Kunlik eslatmalarni yoqish
            </label>
            <label className="block max-w-xs text-sm font-medium text-slate-300">Eslatma vaqti
              <input className={inputClass} disabled={!draft.reminder_enabled} onChange={(event) => change('reminder_time_local', event.target.value)} required={draft.reminder_enabled} type="time" value={draft.reminder_time_local} />
            </label>
          </fieldset>
          <fieldset className="space-y-4 rounded-xl border border-slate-800 p-4">
            <legend className="px-2 text-sm font-semibold text-slate-200">Haftalik xulosa</legend>
            <label className="flex min-h-11 items-center gap-3 text-sm text-slate-200">
              <input checked={draft.weekly_summary_enabled} className="size-4 accent-emerald-400" onChange={(event) => change('weekly_summary_enabled', event.target.checked)} type="checkbox" />
              Haftalik xulosani yoqish
            </label>
            <label className="block max-w-xs text-sm font-medium text-slate-300">Yuboriladigan hafta kuni
              <select className={inputClass} disabled={!draft.weekly_summary_enabled} onChange={(event) => change('weekly_summary_weekday', Number(event.target.value))} value={draft.weekly_summary_weekday}>
                {WEEKDAYS.map((day, index) => <option key={day} value={index + 1}>{day}</option>)}
              </select>
            </label>
          </fieldset>
          {validationErrors.length > 0 && <ul className="list-inside list-disc space-y-1 text-sm text-rose-300" role="alert">{validationErrors.map((error, index) => <li key={`${error}-${index}`}>{error}</li>)}</ul>}
          {feedback && <p className={`text-sm ${feedback.kind === 'success' ? 'text-emerald-300' : 'text-rose-300'}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>{feedback.text}</p>}
          <div className="flex flex-wrap gap-3">
            <button className="min-h-11 rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950 disabled:cursor-wait disabled:opacity-60" disabled={saving || !dirty} type="submit">{saving ? 'Saqlanmoqda…' : 'Sozlamalarni saqlash'}</button>
            <button className="min-h-11 rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 disabled:opacity-60" disabled={saving || !dirty} onClick={cancel} type="button">Bekor qilish</button>
          </div>
        </form>
      </SurfaceCard>
    </>
  );
}
