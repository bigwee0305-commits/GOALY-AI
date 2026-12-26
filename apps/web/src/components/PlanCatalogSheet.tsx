import { useEffect, useMemo, useState } from 'react';
import {
  createGoalSchema,
  type CreateGoalInput,
  type CreateGoalResponse,
  type GoalHorizon,
} from '@goaly/shared';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import {
  computeDateRangeForMonths,
  GOAL_HORIZON_LABELS,
  GOAL_HORIZON_LIST,
  PLAN_CATALOG,
  PLAN_CATEGORIES,
  UZBEK_MONTHS_SHORT,
  type PlanCategoryId,
  type PlanTemplate,
} from '../catalog/plan-catalog.js';
import { PRAYER_CITIES } from '../catalog/prayer-times.js';
import { shiftIsoDate } from '../screens/diary-model.js';
import { getLocalIsoDate } from '../screens/home-model.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { VisualThemeMiniIcon } from './GoalVisualWidget.js';
import { useTelegramBackButton, useToast } from './Toast.js';
import { Button, Field, Input, Select, StatusBanner } from './ui.js';

interface PlanCatalogSheetProps {
  initialHorizon?: GoalHorizon | 'all';
  timezone?: string;
  onClose: () => void;
  onCreated: (created: CreateGoalResponse) => Promise<void> | void;
}

const PER_DAY_TARGET_TEMPLATE_IDS = new Set(['water-2l', 'water-3l', 'steps-10k']);

export function PlanCatalogSheet({
  initialHorizon = 'all',
  timezone = 'Asia/Tashkent',
  onClose,
  onCreated,
}: PlanCatalogSheetProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [horizonFilter, setHorizonFilter] = useState<GoalHorizon | 'all'>(initialHorizon);
  const [categoryFilter, setCategoryFilter] = useState<PlanCategoryId | 'all'>('all');
  const [selected, setSelected] = useState<PlanTemplate | null>(null);

  // Customization state when a user picks a plan
  const [customTitle, setCustomTitle] = useState('');
  const [customTarget, setCustomTarget] = useState('');
  const [customHorizon, setCustomHorizon] = useState<GoalHorizon>('daily');
  const [selectedMonths, setSelectedMonths] = useState<number[]>(() => [new Date().getMonth() + 1]);
  const [prayerCity, setPrayerCity] = useState('Toshkent');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useTelegramBackButton(true, () => {
    if (saving) return;
    if (selected) {
      setSelected(null);
      setError('');
    } else {
      onClose();
    }
  });

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) {
        if (selected) setSelected(null);
        else onClose();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [saving, selected, onClose]);

  const filteredPlans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PLAN_CATALOG.filter((plan) => {
      if (horizonFilter !== 'all' && plan.horizon !== horizonFilter) return false;
      if (categoryFilter !== 'all' && plan.category !== categoryFilter) return false;
      if (q) {
        const hay = `${plan.title} ${plan.subtitle} ${plan.unit} ${plan.id}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [search, horizonFilter, categoryFilter]);

  function openPlan(plan: PlanTemplate) {
    hapticSelection();
    setSelected(plan);
    setCustomTitle(plan.title);
    setCustomTarget(String(plan.targetValue));
    setCustomHorizon(plan.horizon);
    setSelectedMonths([new Date().getMonth() + 1]);
    setPrayerCity('Toshkent');
    setError('');
  }

  function toggleMonth(monthNum: number) {
    hapticSelection();
    setSelectedMonths((current) => {
      if (current.includes(monthNum)) {
        return current.length > 1 ? current.filter((m) => m !== monthNum) : current;
      }
      return [...current, monthNum].sort((a, b) => a - b);
    });
  }

  async function confirmAdd() {
    if (!selected || saving) return;
    setError('');

    const targetNum = Number(customTarget);
    const effectiveTarget = Number.isFinite(targetNum) ? targetNum : selected.targetValue;
    const horizonMeta = GOAL_HORIZON_LIST.find((h) => h.id === customHorizon);
    const localStart = getLocalIsoDate(timezone);
    const spanDays = selected.defaultDays || horizonMeta?.defaultDays || 30;
    const dateRange =
      customHorizon === 'monthly'
        ? computeDateRangeForMonths(selectedMonths)
        : {
            startDate: localStart,
            deadlineDate: shiftIsoDate(localStart, spanDays),
          };

    let dailyTarget: number | undefined;
    if (customHorizon === 'daily') {
      if (selected.metricMode === 'habit') {
        dailyTarget = 1;
      } else if (PER_DAY_TARGET_TEMPLATE_IDS.has(selected.id)) {
        dailyTarget = effectiveTarget;
      } else if (spanDays >= 7 && effectiveTarget >= spanDays) {
        dailyTarget = Math.round((effectiveTarget / spanDays) * 100) / 100;
      } else {
        dailyTarget = effectiveTarget;
      }
    }

    const payload: CreateGoalInput = {
      title: customTitle.trim() || selected.title,
      description: selected.subtitle,
      goal_type: selected.goalType,
      metric_mode: selected.metricMode,
      metric_direction: selected.direction,
      unit: selected.unit,
      start_value: selected.startValue,
      target_value: effectiveTarget,
      start_date: dateRange.startDate,
      deadline_date: dateRange.deadlineDate,
      priority: selected.priority,
      planning_mode: 'rule-based',
      auto_plan: true,
      planning_config: {
        horizon: customHorizon,
        ...(customHorizon === 'monthly' ? { selected_months: selectedMonths } : {}),
        template_id: selected.id,
        visual_theme: selected.visualTheme,
        quick_step: selected.quickStep,
        ...(dailyTarget !== undefined ? { daily_target: dailyTarget } : {}),
        ...(selected.visualTheme === 'prayer' ? { prayer_city: prayerCity } : {}),
      },
    };

    const parsed = createGoalSchema.safeParse(payload);
    if (!parsed.success) {
      hapticNotification('error');
      setError(parsed.error.issues.map((i) => i.message).join(' '));
      return;
    }

    setSaving(true);
    try {
      hapticImpact('medium');
      const created = await api.createGoal(parsed.data);
      hapticNotification('success');
      showToast(`“${created.goal.title}” rejangizga qo‘shildi!`, 'success');
      await onCreated(created);
      onClose();
    } catch (reason) {
      const msg = getUserFacingErrorMessage(reason, 'Rejani saqlab bo‘lmadi.');
      setError(msg);
      hapticNotification('error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="goaly-sheet-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      role="presentation"
    >
      <section
        aria-label="100 ta tayyor reja katalogi"
        aria-modal="true"
        className="goaly-sheet"
        role="dialog"
      >
        <div aria-hidden="true" className="goaly-sheet-handle" />
        <div className="goaly-sheet-header">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-extrabold text-[var(--goaly-text)]">
              {selected ? 'Rejani sozlash' : `Rejalar katalogi (${PLAN_CATALOG.length})`}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
              {selected
                ? 'Daraja va maqsadni tasdiqlang — 1 bosishda qo‘shiladi'
                : 'Kunlikdan oliy maqsadgacha · suv, namoz, kitob, jamg‘arma va boshqalar'}
            </p>
          </div>
          <Button
            disabled={saving}
            onClick={() => (selected ? setSelected(null) : onClose())}
            size="sm"
            variant="ghost"
          >
            {selected ? 'Ortga' : 'Yopish'}
          </Button>
        </div>

        <div className="goaly-sheet-body space-y-4">
          {selected ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3.5 rounded-3xl bg-[var(--goaly-surface)] p-4 shadow-[var(--goaly-shadow-sm)]">
                <div className="goaly-visual-icon-box">
                  <VisualThemeMiniIcon className="size-11" theme={selected.visualTheme} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="goaly-visual-pill neutral">
                    {GOAL_HORIZON_LABELS[customHorizon]}
                  </span>
                  <h3 className="mt-1 text-base font-extrabold text-[var(--goaly-text)]">
                    {selected.title}
                  </h3>
                  <p className="text-xs text-[var(--goaly-muted)]">{selected.subtitle}</p>
                </div>
              </div>

              <Field htmlFor="cat-plan-title" label="Reja nomi">
                <Input
                  id="cat-plan-title"
                  maxLength={120}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  value={customTitle}
                />
              </Field>

              <div>
                <p className="mb-2 text-sm font-bold text-[var(--goaly-text-secondary)]">
                  Reja darajasi
                </p>
                <div className="goaly-chips-row">
                  {GOAL_HORIZON_LIST.map((h) => (
                    <button
                      aria-pressed={customHorizon === h.id}
                      className={`goaly-chip-btn ${customHorizon === h.id ? 'active' : ''}`}
                      key={h.id}
                      onClick={() => {
                        hapticSelection();
                        setCustomHorizon(h.id);
                      }}
                      type="button"
                    >
                      {h.label}
                    </button>
                  ))}
                </div>
              </div>

              {customHorizon === 'monthly' && (
                <div className="rounded-3xl bg-[var(--goaly-surface)] p-4">
                  <p className="mb-2.5 text-sm font-bold text-[var(--goaly-text)]">
                    Qaysi oylar uchun? ({selectedMonths.length} ta oy tanlandi)
                  </p>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                    {UZBEK_MONTHS_SHORT.map((label, idx) => {
                      const monthNum = idx + 1;
                      const active = selectedMonths.includes(monthNum);
                      return (
                        <button
                          aria-pressed={active}
                          className={`goaly-month-pill ${active ? 'active' : ''}`}
                          key={label}
                          onClick={() => toggleMonth(monthNum)}
                          type="button"
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {selected.visualTheme === 'prayer' && (
                <Field htmlFor="cat-prayer-city" label="Namoz vaqtlari uchun shahar">
                  <Select
                    id="cat-prayer-city"
                    onChange={(e) => setPrayerCity(e.target.value)}
                    value={prayerCity}
                  >
                    {PRAYER_CITIES.map((city) => (
                      <option key={city.id} value={city.id}>
                        {city.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}

              <Field
                htmlFor="cat-plan-target"
                label={`Maqsad qiymati (${selected.unit})`}
              >
                <Input
                  id="cat-plan-target"
                  inputMode="decimal"
                  min={selected.metricMode === 'habit' ? '1' : undefined}
                  onChange={(e) => setCustomTarget(e.target.value)}
                  step={selected.metricMode === 'habit' ? '1' : 'any'}
                  type="number"
                  value={customTarget}
                />
              </Field>

              {error && <StatusBanner tone="danger">{error}</StatusBanner>}

              <div className="flex flex-wrap gap-2.5 pt-1">
                <Button fullWidth loading={saving} onClick={() => void confirmAdd()} variant="primary">
                  {saving ? 'Qo‘shilmoqda…' : 'Rejani qo‘shish'}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <Input
                aria-label="Rejalarni qidirish"
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Qidirish: suv, namoz, kitob, IELTS, uy..."
                type="search"
                value={search}
              />

              {/* 5 Horizon Filter Tabs */}
              <div aria-label="Muddat darajasi" className="goaly-pills-bar" role="group">
                <button
                  aria-pressed={horizonFilter === 'all'}
                  className={`goaly-pill-tab ${horizonFilter === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    hapticSelection();
                    setHorizonFilter('all');
                  }}
                  type="button"
                >
                  Barchasi ({PLAN_CATALOG.length})
                </button>
                {GOAL_HORIZON_LIST.map((h) => (
                  <button
                    aria-pressed={horizonFilter === h.id}
                    className={`goaly-pill-tab ${horizonFilter === h.id ? 'active' : ''}`}
                    key={h.id}
                    onClick={() => {
                      hapticSelection();
                      setHorizonFilter(h.id);
                    }}
                    type="button"
                  >
                    {h.shortLabel}
                  </button>
                ))}
              </div>

              {/* 10 Category Filter Chips */}
              <div aria-label="Kategoriya" className="goaly-chips-row">
                <button
                  aria-pressed={categoryFilter === 'all'}
                  className={`goaly-chip-btn ${categoryFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setCategoryFilter('all')}
                  type="button"
                >
                  Hammasi
                </button>
                {PLAN_CATEGORIES.map((cat) => (
                  <button
                    aria-pressed={categoryFilter === cat.id}
                    className={`goaly-chip-btn ${categoryFilter === cat.id ? 'active' : ''}`}
                    key={cat.id}
                    onClick={() => {
                      hapticSelection();
                      setCategoryFilter(cat.id);
                    }}
                    type="button"
                  >
                    {cat.shortLabel}
                  </button>
                ))}
              </div>

              {/* Filtered Catalog List */}
              {filteredPlans.length === 0 ? (
                <div className="rounded-3xl bg-[var(--goaly-surface)] p-6 text-center text-sm text-[var(--goaly-muted)]">
                  Mos reja topilmadi. Boshqa so‘z bilan qidirib ko‘ring.
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {filteredPlans.map((plan) => (
                    <button
                      className="goaly-catalog-card"
                      key={plan.id}
                      onClick={() => openPlan(plan)}
                      type="button"
                    >
                      <div className="goaly-visual-icon-box">
                        <VisualThemeMiniIcon className="size-9" theme={plan.visualTheme} />
                      </div>
                      <div className="min-w-0 flex-1 text-left">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="goaly-catalog-horizon">
                            {GOAL_HORIZON_LABELS[plan.horizon]}
                          </span>
                          <span className="text-[11px] font-bold text-[var(--goaly-muted)]">
                            {plan.targetValue} {plan.unit}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-sm font-extrabold text-[var(--goaly-text)]">
                          {plan.title}
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-[var(--goaly-muted)]">
                          {plan.subtitle}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
