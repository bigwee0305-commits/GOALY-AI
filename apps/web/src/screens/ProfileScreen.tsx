import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { UserGender, UserPublic } from '@goaly/shared';
import { isDemoMode, type ApiMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import { BellIcon, PaletteIcon } from '../components/icons.js';
import { ReferralProCard } from '../components/ReferralProCard.js';
import { ThemeModeSelector } from '../components/ThemeToggle.js';
import { useToast } from '../components/Toast.js';
import { Badge, Button, DemoLabel, Field, Input, Select, StatusBanner } from '../components/ui.js';
import { hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { createSubmissionGuard } from './goals-model.js';
import { settingsDraftFromProfile, validateSettingsDraft, type SettingsDraft } from './settings-model.js';

const LANGUAGES: Record<string, string> = {
  uz: 'O‘zbekcha',
  ru: 'Ruscha',
  en: 'Inglizcha',
};

const POPULAR_TIMEZONES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'Asia/Tashkent', label: 'Toshkent (UTC+5)' },
  { value: 'Asia/Samarkand', label: 'Samarqand (UTC+5)' },
  { value: 'Asia/Almaty', label: 'Olmaota (UTC+5)' },
  { value: 'Asia/Dubai', label: 'Dubay (UTC+4)' },
  { value: 'Europe/Moscow', label: 'Moskva (UTC+3)' },
  { value: 'Europe/Istanbul', label: 'Istanbul (UTC+3)' },
  { value: 'Europe/London', label: 'London (UTC+0/+1)' },
  { value: 'America/New_York', label: 'Nyu-York (UTC-5/-4)' },
  { value: 'UTC', label: 'UTC' },
];

const REMINDER_TIME_PRESETS = ['07:30', '09:00', '13:00', '20:00', '21:30'] as const;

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

function isPopularTimezone(tz: string): boolean {
  return POPULAR_TIMEZONES.some((item) => item.value === tz);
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
        onClick={() => {
          hapticSelection();
          onChange(!checked);
        }}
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
  const { showToast } = useToast();
  const [draft, setDraft] = useState<SettingsDraft>(() => settingsDraftFromProfile(profile));
  const [customTimezone, setCustomTimezone] = useState(() => !isPopularTimezone(profile.timezone));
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
    setCustomTimezone(!isPopularTimezone(profile.timezone));
  }, [profile.updated_at]);

  function change<Key extends keyof SettingsDraft>(key: Key, value: SettingsDraft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setFeedback(null);
    setValidationErrors([]);
  }

  function detectDeviceTimezone() {
    hapticSelection();
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) {
        setCustomTimezone(!isPopularTimezone(detected));
        change('timezone', detected);
        showToast(`Qurilma vaqt mintaqasi aniqlandi: ${detected}`, 'info');
      }
    } catch {
      showToast('Qurilma vaqt mintaqasini aniqlab bo‘lmadi.', 'error');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    const parsed = validateSettingsDraft(draft);
    if (!parsed.success) {
      hapticNotification('error');
      setValidationErrors(parsed.error.issues.map((issue) => issue.message));
      return;
    }
    await runMutation(async () => {
      setSaving(true);
      try {
        const result = await api.updateSettings(parsed.data);
        onProfileUpdated(result.user);
        setDraft(settingsDraftFromProfile(result.user));
        setCustomTimezone(!isPopularTimezone(result.user.timezone));
        setFeedback({ kind: 'success', text: 'Sozlamalar muvaffaqiyatli saqlandi.' });
        hapticNotification('success');
        showToast('Sozlamalar muvaffaqiyatli saqlandi.', 'success');
      } catch (error) {
        const msg = errorMessage(error);
        setFeedback({ kind: 'error', text: msg });
        hapticNotification('error');
        showToast(msg, 'error');
      } finally {
        setSaving(false);
      }
    });
  }

  function cancel() {
    setDraft(settingsDraftFromProfile(profile));
    setCustomTimezone(!isPopularTimezone(profile.timezone));
    setFeedback(null);
    setValidationErrors([]);
  }

  const initial = (profile.full_name || profile.first_name).trim().charAt(0).toLocaleUpperCase('uz') || 'G';
  const genderLabel =
    profile.gender === 'male' ? 'Erkak' : profile.gender === 'female' ? 'Ayol' : 'Ko‘rsatilmagan';
  const recommendedWaterMl =
    draft.weight_kg !== null && draft.weight_kg >= 20 && draft.weight_kg <= 300
      ? Math.round((draft.weight_kg * 30) / 50) * 50
      : null;

  return (
    <div className="space-y-5">
      <section className="goaly-page-banner">
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="goaly-logo">
            {initial}
          </span>
          <div>
            <p className="goaly-page-banner-eyebrow">Shaxsiy kabinet</p>
            <h1>{profile.full_name || profile.first_name}</h1>
            <p>
              {profile.username ? `@${profile.username} · ` : ''}
              {profile.age ? `${profile.age} yosh · ` : ''}
              {profile.gender ? `${genderLabel} · ` : ''}
              {profile.weight_kg ? `${profile.weight_kg} kg · ` : ''}
              {profile.timezone}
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
          <ReferralProCard onProfileUpdated={onProfileUpdated} profile={profile} />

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
                <dt className="text-[var(--goaly-muted)]">FIO</dt>
                <dd className="font-semibold text-[var(--goaly-text)]">
                  {profile.full_name || profile.first_name}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[var(--goaly-muted)]">Yoshi</dt>
                <dd className="font-semibold text-[var(--goaly-text)]">
                  {profile.age != null ? `${profile.age} yosh` : 'Ko‘rsatilmagan'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[var(--goaly-muted)]">Jinsi</dt>
                <dd className="font-semibold text-[var(--goaly-text)]">{genderLabel}</dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[var(--goaly-muted)]">Vazni</dt>
                <dd className="font-semibold text-[var(--goaly-text)]">
                  {profile.weight_kg != null ? `${profile.weight_kg} kg` : 'Ko‘rsatilmagan'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-[var(--goaly-muted)]">Username</dt>
                <dd className="font-semibold text-[var(--goaly-text)]">
                  {profile.username ? `@${profile.username}` : 'Ko‘rsatilmagan'}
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
            {/* Personal Profile Editable Section */}
            <div className="space-y-4 rounded-3xl bg-[var(--goaly-bg-secondary)] p-4">
              <p className="text-xs font-extrabold tracking-wide text-[var(--goaly-violet-main)] uppercase">
                Shaxsiy ma’lumotlar
              </p>

              <Field htmlFor="settings-fio" label="FIO (Ism va familiya)">
                <Input
                  autoComplete="name"
                  id="settings-fio"
                  maxLength={120}
                  onChange={(event) => change('full_name', event.target.value)}
                  placeholder={profile.first_name}
                  value={draft.full_name ?? ''}
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-3">
                <Field htmlFor="settings-age" label="Yoshi">
                  <Input
                    id="settings-age"
                    inputMode="numeric"
                    max="120"
                    min="5"
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      change('age', raw === '' ? null : Number(raw));
                    }}
                    placeholder="24"
                    step="1"
                    type="number"
                    value={draft.age ?? ''}
                  />
                </Field>

                <Field htmlFor="settings-gender" label="Jinsi">
                  <Select
                    id="settings-gender"
                    onChange={(event) => {
                      const val = event.target.value;
                      change('gender', val === '' ? null : (val as UserGender));
                    }}
                    value={draft.gender ?? ''}
                  >
                    <option value="">Tanlanmagan</option>
                    <option value="male">Erkak</option>
                    <option value="female">Ayol</option>
                  </Select>
                </Field>

                <Field htmlFor="settings-weight" label="Vazni (kg)">
                  <Input
                    id="settings-weight"
                    inputMode="decimal"
                    max="300"
                    min="20"
                    onChange={(event) => {
                      const raw = event.target.value.trim();
                      change('weight_kg', raw === '' ? null : Number(raw));
                    }}
                    placeholder="74"
                    step="any"
                    type="number"
                    value={draft.weight_kg ?? ''}
                  />
                </Field>
              </div>

              {recommendedWaterMl !== null && (
                <p className="text-xs font-semibold text-[var(--goaly-muted)]">
                  Vazningizga mos kunlik suv tavsiyasi:{' '}
                  <strong className="text-[var(--goaly-text)]">
                    ~{recommendedWaterMl.toLocaleString('uz-UZ')} ml
                  </strong>
                </p>
              )}
            </div>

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

              <div className="space-y-2">
                <Field htmlFor="settings-tz-select" label="Vaqt mintaqasi">
                  <Select
                    id="settings-tz-select"
                    onChange={(event) => {
                      const next = event.target.value;
                      if (next === '__custom__') {
                        setCustomTimezone(true);
                      } else {
                        setCustomTimezone(false);
                        change('timezone', next);
                      }
                    }}
                    value={customTimezone ? '__custom__' : draft.timezone}
                  >
                    {POPULAR_TIMEZONES.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                    <option value="__custom__">Boshqa (IANA kodini kiritish)</option>
                  </Select>
                </Field>

                {customTimezone && (
                  <Input
                    aria-label="IANA vaqt mintaqasi"
                    autoComplete="off"
                    id="settings-tz"
                    onChange={(event) => change('timezone', event.target.value)}
                    placeholder="Masalan: Asia/Tashkent"
                    value={draft.timezone}
                  />
                )}

                <button
                  className="goaly-chip-btn"
                  onClick={detectDeviceTimezone}
                  type="button"
                >
                  Qurilma vaqtini aniqlash
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <ToggleSwitch
                checked={draft.reminder_enabled}
                description="Har kuni belgilangan vaqtda vazifalar eslatmasini oling"
                label="Kunlik eslatmalar"
                onChange={(next) => change('reminder_enabled', next)}
              />

              <div className="space-y-2.5 pl-1">
                <div className="max-w-xs">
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

                {draft.reminder_enabled && (
                  <div aria-label="Tezkor vaqt tanlash" className="goaly-chips-row">
                    {REMINDER_TIME_PRESETS.map((preset) => (
                      <button
                        aria-pressed={draft.reminder_time_local === preset}
                        className={`goaly-chip-btn ${draft.reminder_time_local === preset ? 'active' : ''}`}
                        key={preset}
                        onClick={() => {
                          hapticSelection();
                          change('reminder_time_local', preset);
                        }}
                        type="button"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                )}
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
