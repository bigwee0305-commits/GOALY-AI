import { useEffect, useState, type FormEvent } from 'react';
import type { GrowthSummaryResponse, UserPublic } from '@goaly/shared';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { ProUpgradeSheet } from './ProUpgradeSheet.js';
import { useToast } from './Toast.js';
import { Badge, Button, Input, Skeleton } from './ui.js';

export function ReferralProCard({
  profile,
  onProfileUpdated,
}: {
  profile: UserPublic;
  onProfileUpdated?: (updated: UserPublic) => void;
}) {
  const { showToast } = useToast();
  const [summary, setSummary] = useState<GrowthSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [claiming, setClaiming] = useState(false);

  useEffect(() => {
    let active = true;
    void api
      .getGrowthSummary()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => {
        // Non-blocking in profile
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function shareInvite() {
    if (!summary) return;
    hapticImpact('light');
    const link = summary.invite_url || 'https://goaly-ai.pages.dev';
    const text = `🚀 Men GOALY AI’da kunlik rejalarim, namoz vaqtlarim va shaxsiy kundaligimni yurityapman! Mening havolam orqali kirsangiz, sizga +3 kun GOALY PRO bepul beriladi 🎁`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    const tg = (window as Window & { Telegram?: { WebApp?: { openTelegramLink?: (u: string) => void } } }).Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
    } else {
      window.open(shareUrl, '_blank', 'noopener,noreferrer');
    }
  }

  async function copyInvite() {
    if (!summary) return;
    hapticSelection();
    const toCopy = summary.invite_url || summary.referral_code;
    try {
      await navigator.clipboard.writeText(toCopy);
      showToast('Shaxsiy taklif havolangiz nusxalandi 📋', 'success');
    } catch {
      showToast(`Taklif kodingiz: ${summary.referral_code}`, 'info');
    }
  }

  async function handleClaim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (claiming || clean.length < 4) return;
    setClaiming(true);
    try {
      const res = await api.claimReferral(clean);
      setSummary(res.summary);
      setCodeInput('');
      setClaimOpen(false);
      hapticNotification(res.claimed ? 'success' : 'warning');
      showToast(res.message, res.claimed ? 'success' : 'info');
    } catch (reason) {
      hapticNotification('error');
      showToast(getUserFacingErrorMessage(reason, 'Kod topilmadi yoki yaroqsiz.'), 'error');
    } finally {
      setClaiming(false);
    }
  }

  if (loading) {
    return <Skeleton className="h-44 w-full rounded-3xl" />;
  }
  if (!summary) return null;

  const progressTowardsMonth = Math.min(summary.referral_count, summary.friends_for_pro_month);

  return (
    <section className="goaly-pro-card space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="goaly-pro-eyebrow">👑 GOALY PRO · DO‘STLAR DASTURI</span>
          <h2 className="mt-1 text-lg font-extrabold text-[var(--goaly-text)]">
            {summary.is_pro
              ? `GOALY PRO faol (${summary.pro_days_left} kun)`
              : '3 do‘stni taklif qil = 30 kun PRO bepul!'}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
            Har 1 do‘stingiz uchun +{summary.pro_days_per_friend} kun PRO sizga, +3 kun PRO do‘stingizga sovg‘a qilinadi.
          </p>
        </div>
        <Badge tone={summary.is_pro ? 'success' : 'accent'}>
          {summary.is_pro ? 'PRO Faol' : 'Bepul tarif'}
        </Badge>
      </div>

      {/* 3-slot visual friend tracker */}
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((slot) => {
          const filled = progressTowardsMonth >= slot;
          return (
            <div className={`goaly-pro-slot ${filled ? 'filled' : ''}`} key={slot}>
              <span className="text-base" aria-hidden="true">
                {filled ? '✓' : '🎁'}
              </span>
              <strong>{slot}-do‘st</strong>
              <span>+{summary.pro_days_per_friend} kun</span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--goaly-surface)] px-3.5 py-2.5 text-xs">
        <span className="text-[var(--goaly-muted)]">Sizning taklif kodingiz:</span>
        <strong className="font-mono text-sm tracking-wider text-[var(--goaly-violet-main)]">
          {summary.referral_code}
        </strong>
      </div>

      <div className="space-y-2">
        <Button
          fullWidth
          onClick={() => {
            hapticImpact('light');
            setUpgradeOpen(true);
          }}
          size="sm"
          variant="primary"
        >
          {summary.is_pro ? '👑 GOALY PRO muddatini uzaytirish' : '👑 GOALY PRO sotib olish (Stars / Karta)'}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={shareInvite} size="sm" variant="secondary">
            ✈️ Do‘stga yuborish
          </Button>
          <Button onClick={() => void copyInvite()} size="sm" variant="secondary">
            📋 Havola nusxalash
          </Button>
        </div>
      </div>

      {upgradeOpen && (
        <ProUpgradeSheet
          onClose={() => setUpgradeOpen(false)}
          onProActivated={(updated) => {
            onProfileUpdated?.(updated);
            void api.getGrowthSummary().then(setSummary).catch(() => {});
          }}
          profile={profile}
        />
      )}

      <div>
        <button
          className="text-xs font-bold text-[var(--goaly-violet-main)] hover:underline"
          onClick={() => {
            hapticSelection();
            setClaimOpen((v) => !v);
          }}
          type="button"
        >
          {claimOpen ? 'Yopish' : 'Do‘stingiz taklif kodi bormi? (+3 kun PRO sovg‘a)'}
        </button>

        {claimOpen && (
          <form className="mt-2.5 flex gap-2" onSubmit={(e) => void handleClaim(e)}>
            <Input
              aria-label="Taklif kodi"
              className="flex-1 uppercase"
              maxLength={16}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Masalan: GOA7K2M9"
              value={codeInput}
            />
            <Button disabled={codeInput.trim().length < 4} loading={claiming} size="sm" type="submit" variant="primary">
              Olish
            </Button>
          </form>
        )}
      </div>
    </section>
  );
}
