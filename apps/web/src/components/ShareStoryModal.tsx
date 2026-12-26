import { useEffect, useRef, useState } from 'react';
import type { GoalSummary, StatsOverviewResponse } from '@goaly/shared';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { useTelegramBackButton, useToast } from './Toast.js';
import { Button } from './ui.js';

export type StoryCardTheme = 'playful' | 'midnight' | 'rose';

interface ShareStoryModalProps {
  displayName: string;
  disciplineScore: number;
  scoreLabel: string;
  stats: StatsOverviewResponse;
  goals: readonly GoalSummary[];
  inviteUrl?: string | null;
  botUsername?: string | null;
  onClose: () => void;
}

const STORY_THEMES: ReadonlyArray<{
  id: StoryCardTheme;
  label: string;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  cardBg: string;
  ink: string;
  muted: string;
  accent: string;
  accentSoft: string;
  barTrack: string;
}> = [
  {
    id: 'playful',
    label: 'Yorqin',
    bgTop: '#e4f1fd',
    bgMid: '#dcd2ff',
    bgBottom: '#ffcb8a',
    cardBg: 'rgba(255, 255, 255, 0.92)',
    ink: '#1f2147',
    muted: '#5d6487',
    accent: '#5b3fe0',
    accentSoft: '#ede8ff',
    barTrack: '#e6ebf7',
  },
  {
    id: 'midnight',
    label: 'Tungi PRO',
    bgTop: '#0f1629',
    bgMid: '#1d2747',
    bgBottom: '#2d1c48',
    cardBg: 'rgba(255, 255, 255, 0.08)',
    ink: '#f8fafc',
    muted: '#b2bdd8',
    accent: '#f5b74d',
    accentSoft: 'rgba(245, 183, 77, 0.18)',
    barTrack: 'rgba(255, 255, 255, 0.14)',
  },
  {
    id: 'rose',
    label: 'Iliq pushti',
    bgTop: '#ffe5f0',
    bgMid: '#f6d8ff',
    bgBottom: '#ffe3c4',
    cardBg: 'rgba(255, 255, 255, 0.9)',
    ink: '#481a34',
    muted: '#875771',
    accent: '#d84b82',
    accentSoft: '#fde3ee',
    barTrack: '#f6dce7',
  },
];

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function renderStoryCanvas(
  canvas: HTMLCanvasElement,
  params: {
    themeId: StoryCardTheme;
    displayName: string;
    disciplineScore: number;
    scoreLabel: string;
    stats: StatsOverviewResponse;
    goals: readonly GoalSummary[];
    botUsername?: string | null;
  },
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = 1080;
  const H = 1920;
  canvas.width = W;
  canvas.height = H;

  const palette = STORY_THEMES.find((t) => t.id === params.themeId) ?? STORY_THEMES[0]!;

  // 1. Background gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(0.55, palette.bgMid);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Decorative soft glows
  ctx.save();
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.arc(920, 260, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(160, 1650, 290, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Top Brand Pill
  drawRoundedRect(ctx, 84, 110, 320, 74, 37);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.fillStyle = palette.accent;
  ctx.font = '900 32px Nunito, system-ui, sans-serif';
  ctx.fillText('GOALY AI', 124, 158);
  ctx.fillStyle = palette.muted;
  ctx.font = '700 22px Nunito, system-ui, sans-serif';
  ctx.fillText('INTIZOM KARTASI', 124, 232);

  // 3. Greeting & Name
  ctx.fillStyle = palette.ink;
  ctx.font = '900 66px Nunito, system-ui, sans-serif';
  const safeName = (params.displayName || 'GOALY Foydalanuvchi').slice(0, 22);
  ctx.fillText(safeName, 84, 320);

  // 4. Big Discipline Score Hero Card
  drawRoundedRect(ctx, 84, 375, W - 168, 410, 56);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();

  // Circular gauge
  const cx = 290;
  const cy = 580;
  const radius = 128;
  ctx.lineWidth = 26;
  ctx.strokeStyle = palette.barTrack;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  const scorePct = Math.max(0, Math.min(100, params.disciplineScore)) / 100;
  ctx.strokeStyle = palette.accent;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * scorePct);
  ctx.stroke();

  ctx.fillStyle = palette.ink;
  ctx.textAlign = 'center';
  ctx.font = '900 78px Nunito, system-ui, sans-serif';
  ctx.fillText(`${Math.round(params.disciplineScore)}`, cx, cy + 20);
  ctx.fillStyle = palette.muted;
  ctx.font = '800 26px Nunito, system-ui, sans-serif';
  ctx.fillText('/ 100 ball', cx, cy + 58);

  // Right side of Score Card
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.accent;
  ctx.font = '800 28px Nunito, system-ui, sans-serif';
  ctx.fillText('INTIZOM DARAJASI', 475, 495);

  ctx.fillStyle = palette.ink;
  ctx.font = '900 54px Nunito, system-ui, sans-serif';
  ctx.fillText(params.scoreLabel.slice(0, 18), 475, 562);

  // Streak pill inside card
  drawRoundedRect(ctx, 475, 602, 460, 108, 28);
  ctx.fillStyle = palette.accentSoft;
  ctx.fill();
  ctx.fillStyle = palette.ink;
  ctx.font = '900 42px Nunito, system-ui, sans-serif';
  ctx.fillText(`🔥 ${params.stats.streak.current_days} kun seriya`, 510, 668);

  // 5. Three Mini KPI Tiles
  const kpis = [
    { label: 'Eng uzun seriya', value: `${params.stats.streak.longest_days} kun` },
    { label: 'Faol rejalar', value: `${params.stats.active_goals_count} ta` },
    { label: 'Bajarilgan kun', value: `${params.stats.streak.done_days} kun` },
  ];
  const kpiGap = 24;
  const kpiW = (W - 168 - kpiGap * 2) / 3;
  kpis.forEach((kpi, idx) => {
    const x = 84 + idx * (kpiW + kpiGap);
    drawRoundedRect(ctx, x, 825, kpiW, 188, 38);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.accent;
    ctx.font = '900 48px Nunito, system-ui, sans-serif';
    ctx.fillText(kpi.value, x + kpiW / 2, 912);
    ctx.fillStyle = palette.muted;
    ctx.font = '700 24px Nunito, system-ui, sans-serif';
    ctx.fillText(kpi.label, x + kpiW / 2, 962);
  });

  // 6. Top Active Goals Card
  drawRoundedRect(ctx, 84, 1055, W - 168, 520, 48);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink;
  ctx.font = '900 38px Nunito, system-ui, sans-serif';
  ctx.fillText('Asosiy maqsadlarim', 132, 1132);

  const topGoals = params.goals.filter((g) => g.status === 'active').slice(0, 3);
  if (topGoals.length === 0) {
    ctx.fillStyle = palette.muted;
    ctx.font = '700 30px Nunito, system-ui, sans-serif';
    ctx.fillText('Har kuni 1% yaxshiroq bo‘lish yo‘lida 🚀', 132, 1280);
  } else {
    topGoals.forEach((g, idx) => {
      const y = 1190 + idx * 124;
      const pct = Math.min(100, Math.max(0, Math.round(g.progress_percent)));
      ctx.fillStyle = palette.ink;
      ctx.font = '800 30px Nunito, system-ui, sans-serif';
      const title = g.title.length > 28 ? `${g.title.slice(0, 27)}…` : g.title;
      ctx.fillText(title, 132, y + 26);

      ctx.textAlign = 'right';
      ctx.fillStyle = palette.accent;
      ctx.font = '900 30px Nunito, system-ui, sans-serif';
      ctx.fillText(`${pct}%`, W - 132, y + 26);
      ctx.textAlign = 'left';

      // Progress track
      const trackW = W - 264;
      drawRoundedRect(ctx, 132, y + 48, trackW, 26, 13);
      ctx.fillStyle = palette.barTrack;
      ctx.fill();

      const fillW = Math.max(26, Math.round((pct / 100) * trackW));
      drawRoundedRect(ctx, 132, y + 48, fillW, 26, 13);
      ctx.fillStyle = palette.accent;
      ctx.fill();
    });
  }

  // 7. Bottom Viral CTA Footer
  drawRoundedRect(ctx, 84, 1620, W - 168, 190, 44);
  ctx.fillStyle = palette.accent;
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 40px Nunito, system-ui, sans-serif';
  ctx.fillText('Sen ham maqsadingni boshla 🚀', W / 2, 1696);
  ctx.font = '700 30px Nunito, system-ui, sans-serif';
  const handle = params.botUsername ? `@${params.botUsername}` : 'GOALY AI · Telegram Bot';
  ctx.fillText(`${handle} · Bepul Telegram Mini App`, W / 2, 1756);
}

export function ShareStoryModal({
  displayName,
  disciplineScore,
  scoreLabel,
  stats,
  goals,
  inviteUrl,
  botUsername,
  onClose,
}: ShareStoryModalProps) {
  const { showToast } = useToast();
  const [themeId, setThemeId] = useState<StoryCardTheme>('playful');
  const [sharing, setSharing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useTelegramBackButton(true, onClose);

  useEffect(() => {
    if (!canvasRef.current) return;
    renderStoryCanvas(canvasRef.current, {
      themeId,
      displayName,
      disciplineScore,
      scoreLabel,
      stats,
      goals,
      botUsername,
    });
  }, [themeId, displayName, disciplineScore, scoreLabel, stats, goals, botUsername]);

  function getPngBlob(): Promise<Blob | null> {
    return new Promise((resolve) => {
      if (!canvasRef.current) return resolve(null);
      canvasRef.current.toBlob((blob) => resolve(blob), 'image/png', 1);
    });
  }

  async function handleDownload() {
    hapticImpact('light');
    const blob = await getPngBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'goaly-ai-stories.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    hapticNotification('success');
    showToast('Stories rasmi yuklab olindi! Endi Instagram / Telegramga joylang 📸', 'success');
  }

  async function handleNativeShare() {
    if (sharing) return;
    setSharing(true);
    try {
      const blob = await getPngBlob();
      if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], 'goaly-ai-stories.png', { type: 'image/png' });
        const canShareFiles =
          typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
        if (canShareFiles) {
          await navigator.share({
            files: [file],
            title: 'GOALY AI — Mening intizom natijam',
            text: `🔥 Mening GOALY AI intizom ballim: ${Math.round(disciplineScore)}/100 · ${stats.streak.current_days} kun seriya!`,
          });
          hapticNotification('success');
          return;
        }
      }
      await handleDownload();
    } catch {
      // User cancelled native share sheet
    } finally {
      setSharing(false);
    }
  }

  function handleTelegramShare() {
    hapticSelection();
    const link = inviteUrl || (botUsername ? `https://t.me/${botUsername}` : 'https://goaly-ai.pages.dev');
    const text = `🔥 Mening GOALY AI intizom ballim: ${Math.round(disciplineScore)}/100 (${stats.streak.current_days} kun seriya)! Sen ham qo‘shil — birga o‘saylik 🚀`;
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
    const tg = (window as Window & { Telegram?: { WebApp?: { openTelegramLink?: (u: string) => void } } }).Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(shareUrl);
    } else {
      window.open(shareUrl, '_blank', 'noopener,noreferrer');
    }
  }

  return (
    <div
      className="goaly-sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <section aria-label="Stories natija kartasi" aria-modal="true" className="goaly-sheet" role="dialog">
        <div aria-hidden="true" className="goaly-sheet-handle" />
        <div className="goaly-sheet-header">
          <div>
            <h2 className="text-lg font-extrabold text-[var(--goaly-text)]">
              Stories natija kartasi
            </h2>
            <p className="text-xs text-[var(--goaly-muted)]">
              Instagram Stories yoki Telegram Status uchun 9:16 rasm
            </p>
          </div>
          <Button onClick={onClose} size="sm" variant="ghost">
            Yopish
          </Button>
        </div>

        <div className="goaly-sheet-body space-y-4">
          <div className="goaly-chips-row justify-center">
            {STORY_THEMES.map((t) => (
              <button
                aria-pressed={themeId === t.id}
                className={`goaly-chip-btn ${themeId === t.id ? 'active' : ''}`}
                key={t.id}
                onClick={() => {
                  hapticSelection();
                  setThemeId(t.id);
                }}
                type="button"
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="mx-auto w-full max-w-[260px] overflow-hidden rounded-3xl border border-[var(--goaly-border-default)] shadow-[var(--goaly-shadow-md)]">
            <canvas className="block h-auto w-full" ref={canvasRef} />
          </div>

          <div className="space-y-2">
            <Button fullWidth loading={sharing} onClick={() => void handleNativeShare()} variant="primary">
              📤 Ulashish / Saqlash (PNG)
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => void handleDownload()} size="sm" variant="secondary">
                ⬇️ Yuklab olish
              </Button>
              <Button onClick={handleTelegramShare} size="sm" variant="secondary">
                ✈️ Telegramda ulash
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
