import { useEffect, useState } from 'react';
import type { BillingPlansResponse, ProPlanId, UserPublic } from '@goaly/shared';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { useTelegramBackButton, useToast } from './Toast.js';
import { Badge, Button, Skeleton, StatusBanner } from './ui.js';

interface ProUpgradeSheetProps {
  profile: UserPublic;
  onClose: () => void;
  onProActivated?: (updated: UserPublic) => void;
}

const PRO_PERKS = [
  'Cheksiz faol rejalar va 100 ta katalogning barcha vizuallari',
  'Cheksiz Gemini AI Murabbiy va AI bilan maqsad tuzish',
  'Haftalik chuqur AI xato diagnostikasi va shaxsiy tavsiyalar',
  '👑 Profil va Stories natija kartasida GOALY PRO maqomi',
] as const;

export function ProUpgradeSheet({
  profile,
  onClose,
  onProActivated,
}: ProUpgradeSheetProps) {
  const { showToast } = useToast();
  const [billing, setBilling] = useState<BillingPlansResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPlan, setSelectedPlan] = useState<ProPlanId>('pro_monthly');
  const [paying, setPaying] = useState(false);
  const [showCardHelp, setShowCardHelp] = useState(false);
  const [error, setError] = useState('');

  useTelegramBackButton(true, () => {
    if (!paying) onClose();
  });

  useEffect(() => {
    let active = true;
    void api
      .getBillingPlans()
      .then((res) => {
        if (active) setBilling(res);
      })
      .catch((reason) => {
        if (active) setError(getUserFacingErrorMessage(reason, 'Tariflarni yuklab bo‘lmadi.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function refreshAfterPayment() {
    try {
      const prof = await api.getProfile();
      onProActivated?.(prof.user);
      const nextBilling = await api.getBillingPlans();
      setBilling(nextBilling);
    } catch {
      // Non-fatal
    }
  }

  async function handleStarsPayment() {
    if (paying) return;
    setPaying(true);
    setError('');
    try {
      hapticImpact('medium');
      const invoice = await api.createStarsInvoice({ plan_id: selectedPlan });

      const tgWebApp = (
        window as Window & {
          Telegram?: {
            WebApp?: {
              openInvoice?: (url: string, cb?: (status: string) => void) => void;
            };
          };
        }
      ).Telegram?.WebApp;

      if (tgWebApp?.openInvoice && !invoice.invoice_url.includes('$demo_')) {
        tgWebApp.openInvoice(invoice.invoice_url, (status) => {
          if (status === 'paid') {
            hapticNotification('success');
            showToast('👑 Tabriklaymiz! GOALY PRO muvaffaqiyatli faollashtirildi!', 'success');
            void refreshAfterPayment().then(onClose);
          } else if (status === 'failed') {
            hapticNotification('error');
            setError('To‘lov amalga oshmadi. Qayta urinib ko‘ring.');
          }
          setPaying(false);
        });
        return;
      }

      // Demo mode or non-Telegram browser fallback
      if (invoice.invoice_url.includes('$demo_')) {
        hapticNotification('success');
        showToast('👑 Demo rejimida GOALY PRO faollashtirildi!', 'success');
        await refreshAfterPayment();
        onClose();
        return;
      }

      window.open(invoice.invoice_url, '_blank', 'noopener,noreferrer');
      showToast('Telegram Stars to‘lov oynasi ochildi.', 'info');
    } catch (reason) {
      const msg = getUserFacingErrorMessage(
        reason,
        'Telegram Stars to‘lovini boshlab bo‘lmadi. Karta/Click orqali davom eting.',
      );
      setError(msg);
      hapticNotification('error');
    } finally {
      setPaying(false);
    }
  }

  async function copyTelegramId() {
    hapticSelection();
    const idText = String(profile.telegram_id);
    try {
      await navigator.clipboard.writeText(idText);
      showToast(`Telegram ID nusxalandi: ${idText}`, 'success');
    } catch {
      showToast(`Sizning Telegram ID: ${idText}`, 'info');
    }
  }

  function openSupportAdmin() {
    hapticSelection();
    const support = billing?.support_username;
    const planObj = billing?.plans.find((p) => p.id === selectedPlan);
    const msg = `Assalomu alaykum! GOALY PRO (${planObj?.title ?? selectedPlan}) olmoqchiman. Mening Telegram ID: ${profile.telegram_id}`;
    if (!support) {
      void copyTelegramId();
      return;
    }
    const url = `https://t.me/${support}?text=${encodeURIComponent(msg)}`;
    const tg = (window as Window & { Telegram?: { WebApp?: { openTelegramLink?: (u: string) => void } } }).Telegram?.WebApp;
    if (tg?.openTelegramLink) tg.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  }

  const chosen = billing?.plans.find((p) => p.id === selectedPlan);

  return (
    <div
      className="goaly-sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !paying) onClose();
      }}
      role="presentation"
    >
      <section aria-label="GOALY PRO tariflari" aria-modal="true" className="goaly-sheet" role="dialog">
        <div aria-hidden="true" className="goaly-sheet-handle" />
        <div className="goaly-sheet-header">
          <div>
            <h2 className="text-lg font-extrabold text-[var(--goaly-text)]">👑 GOALY PRO</h2>
            <p className="text-xs text-[var(--goaly-muted)]">
              Cheksiz rejalar, cheksiz Gemini AI va to‘liq intizom nazorati
            </p>
          </div>
          <Button disabled={paying} onClick={onClose} size="sm" variant="ghost">
            Yopish
          </Button>
        </div>

        <div className="goaly-sheet-body space-y-4">
          {loading ? (
            <Skeleton className="h-44 w-full rounded-3xl" />
          ) : billing ? (
            <>
              {/* Current Usage Snapshot */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-[var(--goaly-surface)] p-3 text-center">
                  <p className="text-[11px] font-bold text-[var(--goaly-muted)]">Faol rejalar</p>
                  <p className="mt-0.5 text-base font-extrabold text-[var(--goaly-text)]">
                    {billing.usage.active_goals_count} /{' '}
                    {billing.is_pro ? '∞' : billing.free_limits.max_active_goals}
                  </p>
                </div>
                <div className="rounded-2xl bg-[var(--goaly-surface)] p-3 text-center">
                  <p className="text-[11px] font-bold text-[var(--goaly-muted)]">Bugungi AI</p>
                  <p className="mt-0.5 text-base font-extrabold text-[var(--goaly-text)]">
                    {billing.usage.today_ai_requests} /{' '}
                    {billing.is_pro ? '∞' : billing.free_limits.max_daily_ai_requests}
                  </p>
                </div>
              </div>

              {/* PRO Perks */}
              <ul className="space-y-2 rounded-3xl bg-[var(--goaly-surface)] p-4 text-xs font-semibold text-[var(--goaly-text)]">
                {PRO_PERKS.map((perk) => (
                  <li className="flex items-start gap-2" key={perk}>
                    <span className="text-[var(--goaly-violet-main)]" aria-hidden="true">
                      ✓
                    </span>
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>

              {/* Plan Picker */}
              <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="PRO muddati">
                {billing.plans.map((plan) => {
                  const active = selectedPlan === plan.id;
                  return (
                    <button
                      aria-checked={active}
                      className={`goaly-plan-option ${active ? 'active' : ''}`}
                      key={plan.id}
                      onClick={() => {
                        hapticSelection();
                        setSelectedPlan(plan.id);
                      }}
                      role="radio"
                      type="button"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-extrabold">
                          {plan.duration_days >= 300 ? '1 yil' : '1 oy'}
                        </span>
                        {plan.badge && <Badge tone={active ? 'success' : 'accent'}>{plan.badge}</Badge>}
                      </div>
                      <p className="mt-2 text-lg font-black">⭐ {plan.stars_price}</p>
                      <p className="text-[11px] opacity-75">yoki {plan.uzs_price_label}</p>
                    </button>
                  );
                })}
              </div>

              {error && <StatusBanner tone="danger">{error}</StatusBanner>}

              {/* Payment Buttons */}
              <div className="space-y-2.5">
                {billing.stars_enabled && (
                  <Button
                    fullWidth
                    loading={paying}
                    onClick={() => void handleStarsPayment()}
                    size="lg"
                    variant="primary"
                  >
                    ⭐ Telegram Stars ({chosen?.stars_price ?? 150} ⭐) bilan olish
                  </Button>
                )}

                <Button
                  fullWidth
                  onClick={() => {
                    hapticSelection();
                    setShowCardHelp((v) => !v);
                  }}
                  variant="secondary"
                >
                  💳 Karta / Click ({chosen?.uzs_price_label ?? '29 000 so‘m'}) orqali olish
                </Button>

                {showCardHelp && (
                  <div className="space-y-2.5 rounded-2xl border border-[var(--goaly-border-default)] bg-[var(--goaly-surface)] p-3.5 text-xs">
                    <p className="font-semibold text-[var(--goaly-text)]">
                      Click / Payme / Uzcard orqali PRO yoqish uchun Telegram ID raqamingizni adminga yuboring — 2 daqiqada faollashtiriladi:
                    </p>
                    <div className="flex items-center justify-between rounded-xl bg-[var(--goaly-bg-secondary)] px-3 py-2">
                      <span className="text-[var(--goaly-muted)]">Sizning ID:</span>
                      <strong className="font-mono text-sm text-[var(--goaly-violet-main)]">
                        {profile.telegram_id}
                      </strong>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Button onClick={() => void copyTelegramId()} size="sm" variant="secondary">
                        📋 ID nusxalash
                      </Button>
                      <Button onClick={openSupportAdmin} size="sm" variant="primary">
                        {billing.support_username ? '✈️ Adminga yozish' : '🆔 ID saqlandi'}
                      </Button>
                    </div>
                  </div>
                )}

                <p className="pt-1 text-center text-[11.5px] font-semibold text-[var(--goaly-muted)]">
                  🎁 Pul to‘lamasdan ham 3 ta do‘st taklif qilib 30 kun PRO bepul olishingiz mumkin!
                </p>
              </div>
            </>
          ) : (
            <StatusBanner tone="danger">{error || 'Ma’lumotlarni yuklab bo‘lmadi.'}</StatusBanner>
          )}
        </div>
      </section>
    </div>
  );
}
