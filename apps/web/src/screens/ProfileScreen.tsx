import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { UserPublic } from '@goaly/shared';
import { isDemoMode, type ApiMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import { BellIcon, PaletteIcon } from '../components/icons.js';
import { ThemeModeSelector } from '../components/ThemeToggle.js';
import { Badge, Button, DemoLabel, Field, Input, Select, StatusBanner } from '../components/ui.js';
import { createSubmissionGuard } from './goals-model.js';
import { settingsDraftFromProfile, validateSettingsDraft, type SettingsDraft } from './settings-model.js';

const LANGUAGES: Record<string, string> = {
  uz: 'O‘zbekcha',
  ru: 'Ruscha',
  en: 'Inglizcha',
};

const WEEKDAYS = [
  'Dushanba',
  'Seshanba',
  'Chorshanba',
  'Payshanba',
  'Juma',
  'Shanba',
  'Yakshanba',
];

function errorMessage(error: unknown) {
  return getUserFacingErrorMessage(error, 'Sozlamalarni saqlab bo‘lmadi. Qayta urinib ko‘ring.');
}

function ToggleSwitch({
  checked,
  label,
  description,
  onChange,
}: {
  checked: boolean;
  label: string;
  description: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="goaly-switch-row">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[var(--goaly-text)]">{label}</p>
        <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">{description}</p>
      </div>
      <button
        aria-checked={checked}
        aria-label={label}
        className="goaly-switch"
        onClick={() => onChange(!checked)}
        role="switch"
        type="button"
      >
        <span aria-hidden="true" className="goaly-switch-thumb" />
      </button>
    </div>
  );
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
  const dirty = Object.keys(savedDraft).some(
    (key) => draft[key as keyof SettingsDraft] !== savedDraft[key as keyof SettingsDraft],
  );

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
        setFeedback({ kind: 'success', text: 'Sozlamalar muvaffaqiyatli saqlandi.' });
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

  const initial = profile.first_name.trim().charAt(0).toLocaleUpperCase('uz') || 'G';

  return (
    <div className="space-y-5">
      <section className="goaly-page-banner">
        <div className="flex items-center gap-4">
          <span
            aria-hidden="true"
            className="goaly-logo"
          >
            {initial}
          </span>
          <div>
            <p className="goaly-page-banner-eyebrow">Shaxsiy kabinet</p>
            <h1>{profile.first_name}</h1>
            <p>
              {profile.username ? `@${profile.username} · ` : ''}
              {isDemoMode(mode) ? 'Demo profil' : 'Telegram orqali ulangan'} · {profile.timezone}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isDemoMode(mode) ? (
            <DemoLabel>Demo profil</DemoLabel>
          ) : (
            <Badge tone="success">Telegram ulangan</Badge>
          )}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* Appearance & Account Summary */}
        <div className="space-y-5 lg:col-span-5">
          <section className="goaly-card">
            <div className="mb-4 flex items-center gap-3">
              <span aria-hidden="true" className="goaly-stat-icon purple">
                <PaletteIcon />
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--goaly-text)]">Mavzu va ko‘rinish</h2>
                <p className="text-xs text-[var(--goaly-muted)]">
                  Tungi, yorug‘ yoki qurilma tizimi bo‘yicha tanlang
                </p>
              </div>
            </div>
            <ThemeModeSelector className="w-full" />
          </section>

          <section className="goaly-card">
            <h2 className="goaly-card-title">Profil ma’lumotlari</h2>
            <dl className="divide-y divide-[var(--goaly-border)] text-sm">
              <div className="flex items-center justify-between gap-4 py-3 first:pt-0">
                <dt className="text-[var(--goaly-muted)]">Ism</dt>
                <dd className="font-semibold text-[var(--goaly-text)]">{profile.first_name}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[var(--goaly-muted)]">Username</dt>
                <dd className="font-semibold text-[var(--goaly-text)]">
                  {profile.username ? `@${profile.username}` : 'Ko‘rsatilmagan'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[var(--goaly-muted)]">Til</dt>
                <dd className="font-semibold text-[var(--goaly-text)]">
                  {LANGUAGES[profile.language_code] ?? profile.language_code}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3 last:pb-0">
                <dt className="text-[var(--goaly-muted)]">Vaqt mintaqasi</dt>
                <dd className="font-semibold text-[var(--goaly-text)]">{profile.timezone}</dd>
              </div>
            </dl>
          </section>
        </div>

        {/* Preferences & Reminders Form */}
        <section className="goaly-card lg:col-span-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="goaly-stat-icon orange">
                <BellIcon />
              </span>
              <div>
                <h2 className="text-lg font-bold text-[var(--goaly-text)]">
                  Afzalliklar va eslatmalar
                </h2>
                <p className="text-xs text-[var(--goaly-muted)]">
                  Til, vaqt mintaqasi va Telegram bildirishnoma jadvalini boshqaring
                </p>
              </div>
            </div>
            {dirty && <Badge tone="warning">Saqlanmagan o‘zgarishlar</Badge>}
          </div>

          <form className="space-y-5" onSubmit={(event) => void submit(event)}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field htmlFor="settings-lang" label="Til">
                <Select
                  id="settings-lang"
                  onChange={(event) => change('language_code', event.target.value)}
                  value={draft.language_code}
                >
                  {!LANGUAGES[draft.language_code] && (
                    <option value={draft.language_code}>{draft.language_code}</option>
                  )}
                  {Object.entries(LANGUAGES).map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field htmlFor="settings-tz" label="Vaqt mintaqasi (IANA)">
                <Input
                  autoComplete="off"
                  id="settings-tz"
                  onChange={(event) => change('timezone', event.target.value)}
                  placeholder="Asia/Tashkent"
                  value={draft.timezone}
                />
              </Field>
            </div>

            <div className="space-y-3">
              <ToggleSwitch
                checked={draft.reminder_enabled}
                description="Har kuni belgilangan vaqtda vazifalar eslatmasini oling"
                label="Kunlik eslatmalar"
                onChange={(next) => change('reminder_enabled', next)}
              />

              <div className="max-w-xs pl-1">
                <Field htmlFor="settings-reminder-time" label="Eslatma vaqti">
                  <Input
                    disabled={!draft.reminder_enabled}
                    id="settings-reminder-time"
                    onChange={(event) => change('reminder_time_local', event.target.value)}
                    required={draft.reminder_enabled}
                    type="time"
                    value={draft.reminder_time_local}
                  />
                </Field>
              </div>
            </div>

            <div className="space-y-3">
              <ToggleSwitch
                checked={draft.weekly_summary_enabled}
                description="Hafta yakunida natijalar va seriya bo‘yicha hisobot oling"
                label="Haftalik xulosa"
                onChange={(next) => change('weekly_summary_enabled', next)}
              />

              <div className="max-w-xs pl-1">
                <Field htmlFor="settings-weekly-day" label="Yuboriladigan hafta kuni">
                  <Select
                    disabled={!draft.weekly_summary_enabled}
                    id="settings-weekly-day"
                    onChange={(event) => change('weekly_summary_weekday', Number(event.target.value))}
                    value={draft.weekly_summary_weekday}
                  >
                    {WEEKDAYS.map((day, index) => (
                      <option key={day} value={index + 1}>
                        {day}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </div>

            {validationErrors.length > 0 && (
              <StatusBanner title="Tekshiruv xatolari" tone="danger">
                <ul className="list-inside list-disc space-y-1">
                  {validationErrors.map((error, index) => (
                    <li key={`${error}-${index}`}>{error}</li>
                  ))}
                </ul>
              </StatusBanner>
            )}

            {feedback && (
              <StatusBanner tone={feedback.kind === 'success' ? 'success' : 'danger'}>
                {feedback.text}
              </StatusBanner>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <Button disabled={!dirty} loading={saving} type="submit" variant="primary">
                {saving ? 'Saqlanmoqda…' : 'Sozlamalarni saqlash'}
              </Button>
              <Button disabled={saving || !dirty} onClick={cancel} variant="secondary">
                Bekor qilish
              </Button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
