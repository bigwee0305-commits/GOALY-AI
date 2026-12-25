import { useState, type FormEvent } from 'react';
import {
  updateUserSettingsSchema,
  type UserGender,
  type UserPublic,
} from '@goaly/shared';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { useToast } from './Toast.js';
import { Button, Field, Input, StatusBanner } from './ui.js';

interface OnboardingScreenProps {
  profile: UserPublic;
  onComplete: (updated: UserPublic) => void;
}

export function OnboardingScreen({ profile, onComplete }: OnboardingScreenProps) {
  const { showToast } = useToast();
  const initialName = profile.full_name?.trim() || profile.first_name?.trim() || '';

  const [fullName, setFullName] = useState(initialName);
  const [ageText, setAgeText] = useState(profile.age != null ? String(profile.age) : '');
  const [gender, setGender] = useState<UserGender | null>(profile.gender ?? null);
  const [weightText, setWeightText] = useState(
    profile.weight_kg != null ? String(profile.weight_kg) : '',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const parsedWeight = weightText.trim() ? Number(weightText.replace(',', '.')) : null;
  const recommendedWaterMl =
    parsedWeight !== null && Number.isFinite(parsedWeight) && parsedWeight >= 20 && parsedWeight <= 300
      ? Math.round((parsedWeight * 30) / 50) * 50
      : null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError('');

    const cleanName = fullName.trim();
    const ageNum = ageText.trim() ? Number(ageText.trim()) : null;
    const weightNum = weightText.trim() ? Number(weightText.trim().replace(',', '.')) : null;

    if (cleanName.length < 2) {
      setError('Iltimos, ism-familiyangizni kiriting (kamida 2 belgi).');
      hapticNotification('error');
      return;
    }
    if (ageNum === null || !Number.isInteger(ageNum) || ageNum < 5 || ageNum > 120) {
      setError('Iltimos, yoshingizni to‘g‘ri kiriting (5–120).');
      hapticNotification('error');
      return;
    }
    if (!gender) {
      setError('Iltimos, jinsingizni tanlang.');
      hapticNotification('error');
      return;
    }
    if (weightNum === null || !Number.isFinite(weightNum) || weightNum < 20 || weightNum > 300) {
      setError('Iltimos, vazningizni to‘g‘ri kiriting (20–300 kg).');
      hapticNotification('error');
      return;
    }

    const roundedWeight = Math.round(weightNum * 100) / 100;
    const parsed = updateUserSettingsSchema.safeParse({
      full_name: cleanName,
      age: ageNum,
      gender,
      weight_kg: roundedWeight,
      onboarding_completed: true,
    });

    if (!parsed.success) {
      setError(parsed.error.issues.map((i) => i.message).join(' '));
      hapticNotification('error');
      return;
    }

    setSaving(true);
    try {
      hapticImpact('medium');
      const result = await api.updateSettings(parsed.data);
      hapticNotification('success');
      showToast('Profil ma’lumotlaringiz saqlandi!', 'success');
      onComplete(result.user);
    } catch (reason) {
      const msg = getUserFacingErrorMessage(
        reason,
        'Ma’lumotlarni saqlab bo‘lmadi. Qayta urinib ko‘ring.',
      );
      setError(msg);
      hapticNotification('error');
    } finally {
      setSaving(false);
    }
  }

  async function handleSkip() {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await api.updateSettings({
        ...(fullName.trim().length >= 2 ? { full_name: fullName.trim() } : {}),
        onboarding_completed: true,
      });
      showToast('Keyinroq Profil → Sozlamalar bo‘limidan to‘ldirishingiz mumkin.', 'info');
      onComplete(result.user);
    } catch (reason) {
      setError(
        getUserFacingErrorMessage(reason, 'O‘tib ketishda xatolik yuz berdi. Qayta urinib ko‘ring.'),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="goaly-onboarding">
      <div className="goaly-onboarding-container">
        <div className="goaly-ai-mascot-banner">
          <img
            alt=""
            aria-hidden="true"
            className="size-20 shrink-0 object-contain"
            src="/illustrations/coach-mascot.png"
          />
          <div className="min-w-0">
            <span className="goaly-coach-eyebrow">GOALY AI · XUSH KELIBSIZ</span>
            <h1 className="mt-0.5 text-2xl font-extrabold leading-tight text-[var(--goaly-lilac-text)]">
              Tanishib olaylik!
            </h1>
            <p className="mt-1 text-xs font-semibold leading-relaxed text-[var(--goaly-lilac-text)] opacity-80">
              Ma’lumotlaringiz shaxsiy reja, kunlik suv normasi va aniq tahlil uchun yordam beradi.
            </p>
          </div>
        </div>

        <form className="goaly-card space-y-4" onSubmit={(e) => void handleSubmit(e)}>
          <Field
            hint="Telegramdan olindi — xohlasangiz to‘liq ism-familiyangizni yozishingiz mumkin"
            htmlFor="onb-fio"
            label="FIO (Ism va familiya)"
          >
            <Input
              autoComplete="name"
              id="onb-fio"
              maxLength={120}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Masalan: Abbos Akbaraliyev"
              required
              value={fullName}
            />
          </Field>

          <div>
            <p className="mb-2 text-sm font-medium text-[var(--goaly-text-secondary)]">Jinsi</p>
            <div className="goaly-gender-grid" role="radiogroup" aria-label="Jinsni tanlang">
              {(
                [
                  ['male', 'Erkak'],
                  ['female', 'Ayol'],
                ] as const
              ).map(([value, label]) => {
                const active = gender === value;
                return (
                  <button
                    aria-checked={active}
                    className={`goaly-gender-card ${active ? 'active' : ''}`}
                    key={value}
                    onClick={() => {
                      hapticSelection();
                      setGender(value);
                    }}
                    role="radio"
                    type="button"
                  >
                    <span className="goaly-gender-dot" aria-hidden="true">
                      {active ? '✓' : value === 'male' ? '♂' : '♀'}
                    </span>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field htmlFor="onb-age" label="Yoshi">
              <Input
                id="onb-age"
                inputMode="numeric"
                max="120"
                min="5"
                onChange={(e) => setAgeText(e.target.value)}
                placeholder="Masalan: 24"
                required
                step="1"
                type="number"
                value={ageText}
              />
            </Field>

            <Field htmlFor="onb-weight" label="Vazni (kg)">
              <Input
                id="onb-weight"
                inputMode="decimal"
                max="300"
                min="20"
                onChange={(e) => setWeightText(e.target.value)}
                placeholder="Masalan: 74"
                required
                step="any"
                type="number"
                value={weightText}
              />
            </Field>
          </div>

          {recommendedWaterMl !== null && (
            <div className="goaly-plan-preview">
              <span>
                Vazningizga mos kunlik suv normasi:{' '}
                <strong>~{recommendedWaterMl.toLocaleString('uz-UZ')} ml</strong>
              </span>
            </div>
          )}

          {error && <StatusBanner tone="danger">{error}</StatusBanner>}

          <div className="space-y-2.5 pt-1">
            <Button fullWidth loading={saving} size="lg" type="submit" variant="primary">
              {saving ? 'Saqlanmoqda…' : 'Boshlash'}
            </Button>
            <button
              className="w-full py-2 text-center text-xs font-bold text-[var(--goaly-muted)] transition-colors hover:text-[var(--goaly-text)]"
              disabled={saving}
              onClick={() => void handleSkip()}
              type="button"
            >
              Keyinroq sozlamalardan to‘ldiraman
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
