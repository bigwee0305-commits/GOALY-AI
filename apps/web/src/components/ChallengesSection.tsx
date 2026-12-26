import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ChallengeView } from '@goaly/shared';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { useToast } from './Toast.js';
import { Badge, Button, EmptyState, Input, Skeleton, StatusBanner } from './ui.js';

const CHALLENGE_PRESETS = [
  { title: '30 kun 5 vaqt Namoz', days: 30 },
  { title: '21 kun 2 litr suv ichish', days: 21 },
  { title: '30 kun soat 05:30 da uyg‘onish', days: 30 },
  { title: '21 kun 20 sahifa kitob o‘qish', days: 21 },
  { title: '30 kun 10 000 qadam yurish', days: 30 },
] as const;

export function ChallengesSection() {
  const { showToast } = useToast();
  const [items, setItems] = useState<ChallengeView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [targetDays, setTargetDays] = useState<7 | 21 | 30>(21);
  const [joinCode, setJoinCode] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.listChallenges();
      setItems(res.items);
    } catch (reason) {
      setError(getUserFacingErrorMessage(reason, 'Challenge ro‘yxatini yuklab bo‘lmadi.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || title.trim().length < 2) return;
    setSubmitting(true);
    try {
      hapticImpact('medium');
      const res = await api.createChallenge({
        title: title.trim(),
        target_days: targetDays,
        unit: 'kun',
        daily_target: 1,
      });
      setItems((prev) => [res.challenge, ...prev]);
      setTitle('');
      setCreateOpen(false);
      hapticNotification('success');
      showToast('Challenge yaratildi! Endi do‘stlaringizni taklif qiling 🤝', 'success');
    } catch (reason) {
      hapticNotification('error');
      showToast(getUserFacingErrorMessage(reason, 'Challenge yaratib bo‘lmadi.'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (submitting || clean.length < 4) return;
    setSubmitting(true);
    try {
      hapticImpact('light');
      const res = await api.joinChallenge(clean);
      setItems((prev) => [res.challenge, ...prev.filter((c) => c.id !== res.challenge.id)]);
      setJoinCode('');
      hapticNotification('success');
      showToast(`«${res.challenge.title}» challenge’iga qo‘shildingiz 🔥`, 'success');
    } catch (reason) {
      hapticNotification('error');
      showToast(getUserFacingErrorMessage(reason, 'Bunday kodli challenge topilmadi.'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckIn(challenge: ChallengeView) {
    if (busyId || challenge.my_done_today) return;
    setBusyId(challenge.id);
    try {
      hapticImpact('medium');
      const res = await api.checkInChallenge(challenge.id);
      setItems((prev) => prev.map((c) => (c.id === challenge.id ? res.challenge : c)));
      hapticNotification('success');
      showToast('Barakalla! Bugungi kun belgilandi 🔥', 'success');
    } catch (reason) {
      hapticNotification('error');
      showToast(getUserFacingErrorMessage(reason, 'Belgilab bo‘lmadi.'), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleNudge(challengeId: string, targetUserId: string) {
    if (busyId) return;
    setBusyId(`${challengeId}:${targetUserId}`);
    try {
      hapticImpact('light');
      const res = await api.nudgeChallenge(challengeId, targetUserId);
      setItems((prev) =>
        prev.map((c) =>
          c.id !== challengeId
            ? c
            : {
                ...c,
                members: c.members.map((m) =>
                  m.user_id === targetUserId ? { ...m, can_nudge: false } : m,
                ),
              },
        ),
      );
      hapticNotification('success');
      showToast(res.message, 'success');
    } catch (reason) {
      hapticNotification('error');
      showToast(getUserFacingErrorMessage(reason, 'Turtki yuborib bo‘lmadi.'), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function handleLeave(challengeId: string) {
    if (busyId) return;
    setBusyId(challengeId);
    try {
      await api.leaveChallenge(challengeId);
      setItems((prev) => prev.filter((c) => c.id !== challengeId));
      showToast('Challenge’dan chiqdingiz.', 'info');
    } catch (reason) {
      showToast(getUserFacingErrorMessage(reason, 'Chiqib bo‘lmadi.'), 'error');
    } finally {
      setBusyId(null);
    }
  }

  function shareChallenge(ch: ChallengeView) {
    hapticSelection();
    const link = ch.invite_url || 'https://goaly-ai.pages.dev';
    const text = `🤝 Men bilan «${ch.title}» (${ch.target_days} kun) challenge’ida birga qatnash! Kod: ${ch.code} 🔥`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    const tg = (window as Window & { Telegram?: { WebApp?: { openTelegramLink?: (u: string) => void } } }).Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(`${text}\n${link}`);
      showToast(`Taklif matni va kod (${ch.code}) nusxalandi!`, 'success');
    }
  }

  async function copyCode(code: string) {
    hapticSelection();
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Kod nusxalandi: ${code}`, 'success');
    } catch {
      showToast(`Challenge kodi: ${code}`, 'info');
    }
  }

  return (
    <div className="space-y-4">
      {/* Top Actions Card */}
      <section className="goaly-card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[var(--goaly-text)]">
              🤝 Do‘stlar bilan Challenge
            </h2>
            <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
              Yolg‘iz emas, do‘st bilan birga bajaring — bajarmasa 👋 turtib qo‘ying!
            </p>
          </div>
          <Button
            onClick={() => {
              hapticSelection();
              setCreateOpen((v) => !v);
            }}
            size="sm"
            variant="primary"
          >
            {createOpen ? 'Yopish' : '+ Yangi Challenge'}
          </Button>
        </div>

        {/* Create Form */}
        {createOpen && (
          <form
            className="space-y-3 rounded-3xl bg-[var(--goaly-bg-secondary)] p-4"
            onSubmit={(e) => void handleCreate(e)}
          >
            <div className="goaly-chips-row">
              {CHALLENGE_PRESETS.map((preset) => (
                <button
                  className={`goaly-chip-btn ${title === preset.title ? 'active' : ''}`}
                  key={preset.title}
                  onClick={() => {
                    hapticSelection();
                    setTitle(preset.title);
                    setTargetDays(preset.days);
                  }}
                  type="button"
                >
                  {preset.title}
                </button>
              ))}
            </div>

            <Input
              aria-label="Challenge nomi"
              maxLength={100}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Masalan: 30 kun 2 litr suv ichish"
              required
              value={title}
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="goaly-chips-row">
                {([7, 21, 30] as const).map((d) => (
                  <button
                    className={`goaly-chip-btn ${targetDays === d ? 'active' : ''}`}
                    key={d}
                    onClick={() => {
                      hapticSelection();
                      setTargetDays(d);
                    }}
                    type="button"
                  >
                    {d} kun
                  </button>
                ))}
              </div>
              <Button loading={submitting} size="sm" type="submit" variant="primary">
                Yaratish
              </Button>
            </div>
          </form>
        )}

        {/* Join by Code Row */}
        <form className="flex gap-2" onSubmit={(e) => void handleJoin(e)}>
          <Input
            aria-label="Do‘stingiz challenge kodi"
            className="flex-1 uppercase"
            maxLength={16}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="Do‘st kodi bilan qo‘shilish (masalan: SUV30K)"
            value={joinCode}
          />
          <Button disabled={joinCode.trim().length < 4} loading={submitting} size="sm" type="submit" variant="secondary">
            Qo‘shilish
          </Button>
        </form>
      </section>

      {error && <StatusBanner tone="danger">{error}</StatusBanner>}

      {loading ? (
        <Skeleton className="h-48 w-full rounded-3xl" />
      ) : items.length === 0 ? (
        <div className="goaly-card">
          <EmptyState
            action={
              <Button onClick={() => setCreateOpen(true)} size="sm" variant="primary">
                + Birinchi Challenge’ni boshlash
              </Button>
            }
            compact
            description="21 yoki 30 kunlik challenge ochib do‘stingizga yuboring — birga boshlaganlar 3 barobar ko‘proq natijaga erishadi!"
            title="Hali faol challenge yo‘q"
          />
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((ch) => {
            const myPct = Math.min(100, Math.round((ch.my_completed_days / Math.max(1, ch.target_days)) * 100));
            return (
              <article className="goaly-card space-y-4" key={ch.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="accent">{ch.target_days} kunlik</Badge>
                      <button
                        className="rounded-full bg-[var(--goaly-bg-secondary)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--goaly-violet-main)]"
                        onClick={() => void copyCode(ch.code)}
                        title="Kodni nusxalash"
                        type="button"
                      >
                        Kod: {ch.code} 📋
                      </button>
                    </div>
                    <h3 className="mt-1.5 text-base font-extrabold text-[var(--goaly-text)]">
                      {ch.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                      Sizning natijangiz: {ch.my_completed_days}/{ch.target_days} kun ({myPct}%) · 🔥{' '}
                      {ch.my_streak_days} kun seriya
                    </p>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={ch.my_done_today || busyId === ch.id}
                    loading={busyId === ch.id}
                    onClick={() => void handleCheckIn(ch)}
                    size="sm"
                    variant="primary"
                  >
                    {ch.my_done_today ? 'Bugun bajarildi ✓' : 'Bugun bajardim ✓'}
                  </Button>
                  <Button onClick={() => shareChallenge(ch)} size="sm" variant="secondary">
                    ✈️ Do‘stni chaqirish
                  </Button>
                  <Button
                    disabled={busyId === ch.id}
                    onClick={() => void handleLeave(ch.id)}
                    size="sm"
                    variant="ghost"
                  >
                    Chiqish
                  </Button>
                </div>

                {/* Members Leaderboard */}
                <div className="space-y-2 rounded-2xl bg-[var(--goaly-bg-secondary)] p-3">
                  <p className="text-[11px] font-extrabold tracking-wide text-[var(--goaly-muted)] uppercase">
                    Ishtirokchilar ({ch.members.length})
                  </p>
                  {ch.members.map((m) => (
                    <div
                      className="flex items-center justify-between gap-2 rounded-xl bg-[var(--goaly-surface)] px-3 py-2 text-xs"
                      key={m.user_id}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-extrabold text-[var(--goaly-text)]">
                          {m.display_name} {m.is_me ? '(Siz)' : ''}
                        </p>
                        <p className="text-[11px] text-[var(--goaly-muted)]">
                          {m.completed_days}/{ch.target_days} kun · 🔥 {m.streak_days} seriya
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {m.done_today ? (
                          <Badge tone="success">Bugun ✓</Badge>
                        ) : m.is_me ? (
                          <Badge tone="warning">Kutilmoqda</Badge>
                        ) : (
                          <button
                            className="rounded-full bg-[var(--goaly-apricot)] px-3 py-1 text-[11px] font-extrabold text-[var(--goaly-apricot-text)] disabled:opacity-50"
                            disabled={!m.can_nudge || busyId === `${ch.id}:${m.user_id}`}
                            onClick={() => void handleNudge(ch.id, m.user_id)}
                            type="button"
                          >
                            {m.can_nudge ? '👋 Turtib qo‘y' : 'Turtildi ✓'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
