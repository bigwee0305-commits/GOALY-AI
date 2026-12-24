import type { UserPublic } from '@goaly/shared';
import type { ApiMode } from '../api/client.js';
import { DemoLabel, PageHeading, SurfaceCard } from '../components/ui.js';

const LANGUAGE_NAMES: Record<string, string> = {
  uz: 'O‘zbekcha',
  ru: 'Ruscha',
  en: 'Inglizcha',
};

function ProfileField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 border-b border-slate-800 py-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <dt className="text-sm text-slate-400">{label}</dt>
      <dd className="break-words text-sm font-medium text-slate-100">{value}</dd>
    </div>
  );
}

export function ProfileScreen({ profile, mode }: { profile: UserPublic; mode: ApiMode }) {
  return (
    <>
      <PageHeading
        eyebrow="Hisob"
        title="Profil"
        description="Profil ma’lumotlaringiz va ilova sozlamalari holati."
      />
      <SurfaceCard className="max-w-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-5">
          <div className="flex items-center gap-4">
            <span aria-hidden="true" className="grid size-12 place-items-center rounded-2xl bg-emerald-400/10 text-lg font-semibold text-emerald-300">
              {profile.first_name.trim().charAt(0).toLocaleUpperCase('uz') || 'G'}
            </span>
            <div>
              <h2 className="font-semibold text-white">{profile.first_name}</h2>
              <p className="mt-1 text-xs text-slate-500">{mode === 'mock' ? 'Namuna profil' : 'Telegram orqali ulangan profil'}</p>
            </div>
          </div>
          {mode === 'mock' && <DemoLabel>Demo profil</DemoLabel>}
        </div>

        <dl className="pt-2">
          <ProfileField label="Ism" value={profile.first_name} />
          <ProfileField label="Telegram username" value={profile.username ? `@${profile.username}` : 'Ko‘rsatilmagan'} />
          <ProfileField label="Til" value={LANGUAGE_NAMES[profile.language_code] ?? profile.language_code} />
          <ProfileField label="Vaqt mintaqasi" value={profile.timezone} />
        </dl>
      </SurfaceCard>

      <SurfaceCard className="mt-4 max-w-2xl">
        <h2 className="text-sm font-semibold text-white">Sozlamalar</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Eslatmalar va boshqa profil sozlamalarini boshqarish keyingi bosqichda qo‘shiladi.
        </p>
      </SurfaceCard>
    </>
  );
}
