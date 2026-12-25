import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  upsertDiaryEntrySchema,
  type DiaryEntry,
  type DiaryMood,
  type DiaryPaperStyle,
  type DiaryStatsSummary,
  type UserPublic,
} from '@goaly/shared';
import type { ApiMode } from '../api/client.js';
import { isDemoMode } from '../api/client.js';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import type { AppScreen } from '../app-model.js';
import { useToast } from '../components/Toast.js';
import { Button, DemoLabel, StatusBanner } from '../components/ui.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import {
  buildDateStrip,
  countWords,
  draftFromEntry,
  formatDiaryFullDate,
  formatDiaryOwnerTitle,
  getLocalIsoDate,
  getMoodMeta,
  getTimeOfDayBadge,
  PAPER_STYLE_OPTIONS,
  resolveDiaryTheme,
  shiftIsoDate,
  type DiaryDraft,
  type DiaryThemeVariant,
} from './diary-model.js';

interface DiaryScreenProps {
  profile: UserPublic;
  mode: ApiMode;
  onNavigate: (screen: AppScreen) => void;
}

function DiaryCoverOrnament({ variant }: { variant: DiaryThemeVariant }) {
  if (variant === 'female') {
    return (
      <svg
        aria-hidden="true"
        className="goaly-diary-ornament"
        fill="none"
        viewBox="0 0 180 120"
      >
        <path
          d="M168 14c-24 6-42 24-48 48-6 20-2 38 6 50"
          stroke="currentColor"
          strokeLinecap="round"
          strokeOpacity="0.28"
          strokeWidth="1.6"
        />
        <path
          d="M142 36c-14-12-30-10-36 0 8 10 24 12 36 0Z"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeOpacity="0.32"
          strokeWidth="1.3"
        />
        <path
          d="M126 62c-16-8-30-2-32 10 12 8 26 2 32-10Z"
          fill="currentColor"
          fillOpacity="0.12"
          stroke="currentColor"
          strokeOpacity="0.28"
          strokeWidth="1.3"
        />
        <circle cx="152" cy="22" fill="currentColor" fillOpacity="0.35" r="3" />
        <path
          d="M96 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z"
          fill="currentColor"
          fillOpacity="0.34"
        />
        <path
          d="M160 72l1.5 3.5 3.5 1.5-3.5 1.5-1.5 3.5-1.5-3.5-3.5-1.5 3.5-1.5 1.5-3.5Z"
          fill="currentColor"
          fillOpacity="0.28"
        />
      </svg>
    );
  }
  if (variant === 'male') {
    return (
      <svg
        aria-hidden="true"
        className="goaly-diary-ornament"
        fill="none"
        viewBox="0 0 180 120"
      >
        <circle
          cx="142"
          cy="56"
          r="40"
          stroke="currentColor"
          strokeDasharray="3 5"
          strokeOpacity="0.25"
          strokeWidth="1.4"
        />
        <circle cx="142" cy="56" r="24" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.2" />
        <path
          d="M142 20v72M106 56h72"
          stroke="currentColor"
          strokeOpacity="0.18"
          strokeWidth="1.2"
        />
        <path
          d="M142 36l6 20-6 20-6-20 6-20Z"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeOpacity="0.35"
          strokeWidth="1.2"
        />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" className="goaly-diary-ornament" fill="none" viewBox="0 0 180 120">
      <circle cx="145" cy="40" fill="currentColor" fillOpacity="0.14" r="34" />
      <circle cx="112" cy="78" fill="currentColor" fillOpacity="0.1" r="20" />
      <path
        d="M138 22l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5 2.5-6Z"
        fill="currentColor"
        fillOpacity="0.32"
      />
    </svg>
  );
}

export function DiaryScreen({ profile, mode, onNavigate }: DiaryScreenProps) {
  const { showToast } = useToast();
  const theme = useMemo(() => resolveDiaryTheme(profile.gender), [profile.gender]);
  const todayDate = useMemo(() => getLocalIsoDate(profile.timezone), [profile.timezone]);
  const timeBadge = useMemo(() => getTimeOfDayBadge(profile.timezone), [profile.timezone]);
  const ownerTitle = useMemo(
    () => formatDiaryOwnerTitle(profile.full_name || profile.first_name),
    [profile.full_name, profile.first_name],
  );
  const monogram = (profile.full_name || profile.first_name).trim().charAt(0).toLocaleUpperCase('uz') || 'K';

  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [stats, setStats] = useState<DiaryStatsSummary>({
    total_entries: 0,
    current_streak_days: 0,
    favorite_count: 0,
    top_mood: null,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [viewMode, setViewMode] = useState<'write' | 'archive'>('write');
  const [selectedDate, setSelectedDate] = useState(todayDate);
  const [pageKey, setPageKey] = useState(0);
  const [draft, setDraft] = useState<DiaryDraft>(() => draftFromEntry(undefined));
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Archive filters
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveOnlyFav, setArchiveOnlyFav] = useState(false);
  const [archiveMoodFilter, setArchiveMoodFilter] = useState<DiaryMood | 'all'>('all');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const entryByDate = useMemo(() => {
    const map = new Map<string, DiaryEntry>();
    for (const item of entries) {
      map.set(item.entry_date, item);
    }
    return map;
  }, [entries]);

  const currentEntry = entryByDate.get(selectedDate);

  const loadDiary = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.listDiaryEntries({ limit: 120 });
      setEntries(res.items);
      setStats(res.stats);
    } catch (reason) {
      setLoadError(
        getUserFacingErrorMessage(reason, 'Kundalik sahifalarini yuklab bo‘lmadi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDiary();
  }, [loadDiary]);

  // Sync draft when switching selectedDate or once initial entries load
  useEffect(() => {
    const found = entryByDate.get(selectedDate);
    setDraft(draftFromEntry(found, found?.paper_style ?? draft.paper_style));
    setSaveError('');
    setConfirmDelete(false);
    setLastSavedAt(found ? found.updated_at : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, currentEntry?.id, currentEntry?.updated_at]);

  // Auto-grow textarea to keep notebook lines crisp without inner scrollbars
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = 256;
    const nextHeight = Math.max(minHeight, el.scrollHeight);
    el.style.height = `${nextHeight}px`;
  }, [draft.content, viewMode, selectedDate]);

  const isDirty = useMemo(() => {
    const baseline = draftFromEntry(currentEntry, draft.paper_style);
    if (!currentEntry) {
      return (
        draft.title.trim().length > 0 ||
        draft.content.trim().length > 0 ||
        draft.gratitude.trim().length > 0 ||
        draft.tags.length > 0
      );
    }
    return (
      draft.title !== baseline.title ||
      draft.content !== baseline.content ||
      draft.mood !== baseline.mood ||
      draft.gratitude !== baseline.gratitude ||
      draft.paper_style !== baseline.paper_style ||
      draft.is_favorite !== baseline.is_favorite ||
      draft.tags.join('|') !== baseline.tags.join('|')
    );
  }, [currentEntry, draft]);

  const dateInfo = useMemo(() => formatDiaryFullDate(selectedDate), [selectedDate]);
  const dateStrip = useMemo(
    () => buildDateStrip(selectedDate, todayDate),
    [selectedDate, todayDate],
  );
  const wordsCount = useMemo(() => countWords(draft.content), [draft.content]);

  function selectDate(nextIso: string) {
    if (nextIso > todayDate) return;
    if (nextIso === selectedDate) return;
    hapticSelection();
    setSelectedDate(nextIso);
    setPageKey((k) => k + 1);
  }

  function applyPrompt(promptText: string) {
    hapticSelection();
    setDraft((prev) => {
      const existing = prev.content.trimEnd();
      const separator = existing.length > 0 ? '\n\n' : '';
      return { ...prev, content: `${existing}${separator}${promptText} ` };
    });
    setTimeout(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    }, 30);
  }

  function toggleTag(tag: string) {
    hapticSelection();
    setDraft((prev) => {
      if (prev.tags.includes(tag)) {
        return { ...prev, tags: prev.tags.filter((t) => t !== tag) };
      }
      if (prev.tags.length >= 8) {
        showToast('Bir sahifaga ko‘pi bilan 8 ta teg qo‘shish mumkin.', 'info');
        return prev;
      }
      return { ...prev, tags: [...prev.tags, tag] };
    });
  }

  async function handleSave() {
    if (saving) return;
    setSaveError('');

    const parsed = upsertDiaryEntrySchema.safeParse({
      entry_date: selectedDate,
      title: draft.title.trim(),
      content: draft.content.trim(),
      mood: draft.mood,
      gratitude: draft.gratitude.trim() ? draft.gratitude.trim() : null,
      tags: draft.tags,
      paper_style: draft.paper_style,
      is_favorite: draft.is_favorite,
    });

    if (!parsed.success) {
      setSaveError(parsed.error.issues.map((i) => i.message).join(' '));
      hapticNotification('error');
      return;
    }

    setSaving(true);
    try {
      hapticImpact('medium');
      const res = await api.upsertDiaryEntry(parsed.data);
      setEntries((prev) => {
        const rest = prev.filter((item) => item.entry_date !== res.entry.entry_date);
        return [res.entry, ...rest].sort((a, b) => b.entry_date.localeCompare(a.entry_date));
      });
      setStats(res.stats);
      setLastSavedAt(res.entry.updated_at);
      hapticNotification('success');
      showToast('Kundalik sahifasi saqlandi ✨', 'success');
    } catch (reason) {
      const msg = getUserFacingErrorMessage(reason, 'Sahifani saqlab bo‘lmadi.');
      setSaveError(msg);
      hapticNotification('error');
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!currentEntry || deleting) return;
    setDeleting(true);
    try {
      const res = await api.deleteDiaryEntry(currentEntry.id);
      setEntries((prev) => prev.filter((item) => item.id !== currentEntry.id));
      setStats(res.stats);
      setDraft(draftFromEntry(undefined, draft.paper_style));
      setConfirmDelete(false);
      setLastSavedAt(null);
      hapticNotification('success');
      showToast('Sahifa o‘chirildi.', 'info');
    } catch (reason) {
      const msg = getUserFacingErrorMessage(reason, 'Sahifani o‘chirib bo‘lmadi.');
      showToast(msg, 'error');
    } finally {
      setDeleting(false);
    }
  }

  const filteredArchive = useMemo(() => {
    const q = archiveSearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (archiveOnlyFav && !entry.is_favorite) return false;
      if (archiveMoodFilter !== 'all' && entry.mood !== archiveMoodFilter) return false;
      if (q) {
        const hay = `${entry.title} ${entry.content} ${entry.gratitude ?? ''} ${entry.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, archiveOnlyFav, archiveMoodFilter, archiveSearch]);

  const savedTimeLabel = useMemo(() => {
    if (!lastSavedAt) return null;
    try {
      return new Intl.DateTimeFormat('uz-UZ', {
        timeZone: profile.timezone,
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(lastSavedAt));
    } catch {
      return null;
    }
  }, [lastSavedAt, profile.timezone]);

  return (
    <div className="goaly-diary-root space-y-5" data-diary-theme={theme.variant}>
      {/* 1. Tactile Notebook Cover Banner */}
      <section className="goaly-diary-cover">
        <DiaryCoverOrnament variant={theme.variant} />
        <div className="goaly-diary-cover-spine" aria-hidden="true" />

        <div className="relative z-10 flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="goaly-diary-monogram" aria-hidden="true">
                {monogram}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="goaly-diary-edition-pill">{theme.editionBadge}</span>
                  {isDemoMode(mode) && <DemoLabel>Demo</DemoLabel>}
                </div>
                <h1 className="goaly-diary-cover-title">{ownerTitle}</h1>
                <p className="goaly-diary-cover-subtitle">{theme.subtitle}</p>
              </div>
            </div>
          </div>

          {/* Journal Stats Ribbon */}
          <div className="goaly-diary-cover-stats">
            <div className="goaly-diary-mini-stat">
              <strong>{stats.total_entries}</strong>
              <span>Sahifa</span>
            </div>
            <div className="goaly-diary-mini-stat">
              <strong>{stats.current_streak_days} kun</strong>
              <span>Yozish seriyasi</span>
            </div>
            <div className="goaly-diary-mini-stat">
              <strong>{stats.favorite_count}</strong>
              <span>Sevimli ★</span>
            </div>
            <div className="goaly-diary-mini-stat">
              <strong>
                {stats.top_mood ? getMoodMeta(theme, stats.top_mood).emoji : '✍️'}
              </strong>
              <span>
                {stats.top_mood ? getMoodMeta(theme, stats.top_mood).label : 'Kayfiyat'}
              </span>
            </div>
          </div>

          {theme.variant === 'neutral' && (
            <button
              className="goaly-diary-gender-nudge"
              onClick={() => {
                hapticSelection();
                onNavigate('profile');
              }}
              type="button"
            >
              <span>✨ Jinsingizga mos (ayollar gulli-baxmal / erkaklar charm) dizaynni yoqish →</span>
            </button>
          )}
        </div>
      </section>

      {/* 2. Mode Switcher: Write Today vs Memories Archive */}
      <div className="goaly-diary-mode-tabs" role="tablist" aria-label="Kundalik ko‘rinishi">
        <button
          aria-selected={viewMode === 'write'}
          className={`goaly-diary-mode-tab ${viewMode === 'write' ? 'active' : ''}`}
          onClick={() => {
            hapticSelection();
            setViewMode('write');
          }}
          role="tab"
          type="button"
        >
          ✍️ Sahifa yozish
        </button>
        <button
          aria-selected={viewMode === 'archive'}
          className={`goaly-diary-mode-tab ${viewMode === 'archive' ? 'active' : ''}`}
          onClick={() => {
            hapticSelection();
            setViewMode('archive');
          }}
          role="tab"
          type="button"
        >
          📚 Xotiralar arxivi ({stats.total_entries})
        </button>
      </div>

      {loadError && (
        <StatusBanner tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{loadError}</span>
            <Button onClick={() => void loadDiary()} size="sm" variant="secondary">
              Qayta urinish
            </Button>
          </div>
        </StatusBanner>
      )}

      {viewMode === 'write' ? (
        <>
          {/* 3. Flip-Through Date Calendar Ribbon */}
          <section className="goaly-diary-datebar" aria-label="Sanani tanlash">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  aria-label="Oldingi kun"
                  className="goaly-diary-nav-btn"
                  onClick={() => selectDate(shiftIsoDate(selectedDate, -1))}
                  type="button"
                >
                  ‹
                </button>
                <span className="text-sm font-extrabold text-[var(--goaly-text)]">
                  {dateInfo.dayNumber}-{dateInfo.monthYear}
                </span>
                <button
                  aria-label="Keyingi kun"
                  className="goaly-diary-nav-btn"
                  disabled={selectedDate >= todayDate}
                  onClick={() => selectDate(shiftIsoDate(selectedDate, 1))}
                  type="button"
                >
                  ›
                </button>
              </div>

              <div className="flex items-center gap-2">
                {selectedDate !== todayDate && (
                  <button
                    className="goaly-diary-today-pill"
                    onClick={() => selectDate(todayDate)}
                    type="button"
                  >
                    Bugunga qaytish
                  </button>
                )}
                <label className="goaly-diary-calendar-pick" title="Istalgan sanani tanlash">
                  <span aria-hidden="true">📅</span>
                  <input
                    aria-label="Sana tanlash"
                    max={todayDate}
                    onChange={(e) => {
                      if (e.target.value) selectDate(e.target.value);
                    }}
                    type="date"
                    value={selectedDate}
                  />
                </label>
              </div>
            </div>

            <div className="goaly-diary-strip">
              {dateStrip.map((day) => {
                const entry = entryByDate.get(day.isoDate);
                const moodMeta = entry ? getMoodMeta(theme, entry.mood) : null;
                const active = day.isoDate === selectedDate;
                return (
                  <button
                    aria-pressed={active}
                    className={`goaly-diary-day ${active ? 'active' : ''} ${entry ? 'has-entry' : ''}`}
                    key={day.isoDate}
                    onClick={() => selectDate(day.isoDate)}
                    type="button"
                  >
                    <span className="goaly-diary-day-wd">{day.weekdayShort}</span>
                    <span className="goaly-diary-day-num">{day.dayNumber}</span>
                    <span className="goaly-diary-day-indicator" aria-hidden="true">
                      {entry?.is_favorite ? (
                        <span className="goaly-diary-day-star">★</span>
                      ) : moodMeta ? (
                        <span
                          className="goaly-diary-day-dot"
                          style={{ background: active ? '#ffffff' : moodMeta.dotColor }}
                        />
                      ) : (
                        <span className="goaly-diary-day-empty" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. The Real Tactile Notebook Paper Sheet */}
          <article
            className="goaly-diary-notebook"
            data-paper-style={draft.paper_style}
            key={pageKey}
          >
            {/* Left bound spine + holes/stitch */}
            <div className="goaly-diary-spine" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>

            {/* Hanging silk bookmark ribbon */}
            <button
              aria-label={draft.is_favorite ? 'Sevimlilardan olib tashlash' : 'Sevimli sahifa qilish'}
              aria-pressed={draft.is_favorite}
              className={`goaly-diary-ribbon ${draft.is_favorite ? 'favorited' : ''}`}
              onClick={() => {
                hapticSelection();
                setDraft((prev) => ({ ...prev, is_favorite: !prev.is_favorite }));
              }}
              title={draft.is_favorite ? 'Sevimli sahifa' : 'Sevimli deb belgilash'}
              type="button"
            >
              <span>{draft.is_favorite ? '★' : '☆'}</span>
            </button>

            <div className="goaly-diary-sheet-inner">
              {/* Page Date Header + Paper Style Selector */}
              <header className="goaly-diary-sheet-header">
                <div className="min-w-0 pr-11">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="goaly-diary-time-stamp">{timeBadge}</span>
                    {currentEntry && savedTimeLabel && !isDirty && (
                      <span className="goaly-diary-saved-pill">✓ Saqlangan · {savedTimeLabel}</span>
                    )}
                    {isDirty && (
                      <span className="goaly-diary-unsaved-pill">● Saqlanmagan</span>
                    )}
                  </div>
                  <h2 className="goaly-diary-date-heading">{dateInfo.fullLine}</h2>
                </div>

                {/* Paper texture switcher */}
                <div className="goaly-diary-paper-switch" role="group" aria-label="Qog‘oz turi">
                  {PAPER_STYLE_OPTIONS.map((opt) => (
                    <button
                      aria-pressed={draft.paper_style === opt.id}
                      className={`goaly-diary-paper-btn ${draft.paper_style === opt.id ? 'active' : ''}`}
                      key={opt.id}
                      onClick={() => {
                        hapticSelection();
                        setDraft((prev) => ({ ...prev, paper_style: opt.id as DiaryPaperStyle }));
                      }}
                      type="button"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </header>

              {/* Mood Picker */}
              <div className="goaly-diary-mood-section">
                <span className="goaly-diary-micro-label">Bugungi kayfiyatim</span>
                <div className="goaly-diary-mood-grid" role="radiogroup" aria-label="Kayfiyat">
                  {theme.moods.map((m) => {
                    const active = draft.mood === m.id;
                    return (
                      <button
                        aria-checked={active}
                        className={`goaly-diary-mood-pill ${active ? 'active' : ''}`}
                        key={m.id}
                        onClick={() => {
                          hapticSelection();
                          setDraft((prev) => ({ ...prev, mood: m.id }));
                        }}
                        role="radio"
                        type="button"
                      >
                        <span className="text-base leading-none" aria-hidden="true">
                          {m.emoji}
                        </span>
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Guided Inspiration Prompts */}
              <div className="goaly-diary-prompts">
                <span className="goaly-diary-micro-label">Ilhom savollari (bosib qo‘shing)</span>
                <div className="goaly-diary-prompt-scroll">
                  {theme.prompts.map((prompt) => (
                    <button
                      className="goaly-diary-prompt-chip"
                      key={prompt}
                      onClick={() => applyPrompt(prompt)}
                      type="button"
                    >
                      + {prompt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Actual Ruled / Dotted / Blank Paper Writing Canvas */}
              <div className="goaly-diary-paper-canvas">
                <div className="goaly-diary-margin-rule" aria-hidden="true" />
                <div className="goaly-diary-writing-area">
                  <input
                    aria-label="Sahifa sarlavhasi"
                    className="goaly-diary-title-input"
                    maxLength={140}
                    onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder={theme.titlePlaceholder}
                    type="text"
                    value={draft.title}
                  />
                  <textarea
                    aria-label="Kundalik matni"
                    className="goaly-diary-textarea"
                    maxLength={12000}
                    onChange={(e) => setDraft((prev) => ({ ...prev, content: e.target.value }))}
                    placeholder={theme.contentPlaceholder}
                    ref={textareaRef}
                    rows={8}
                    value={draft.content}
                  />
                </div>
              </div>

              {/* Gratitude / Daily Highlight Note */}
              <div className="goaly-diary-gratitude-box">
                <label className="goaly-diary-gratitude-label" htmlFor="diary-gratitude">
                  {theme.variant === 'female' ? '🌷' : theme.variant === 'male' ? '🏆' : '✨'}{' '}
                  {theme.gratitudeLabel}
                </label>
                <input
                  className="goaly-diary-gratitude-input"
                  id="diary-gratitude"
                  maxLength={500}
                  onChange={(e) => setDraft((prev) => ({ ...prev, gratitude: e.target.value }))}
                  placeholder={theme.gratitudePlaceholder}
                  type="text"
                  value={draft.gratitude}
                />
              </div>

              {/* Tags */}
              <div className="goaly-diary-tags-section">
                <span className="goaly-diary-micro-label">Mavzu teglari</span>
                <div className="flex flex-wrap gap-1.5">
                  {theme.tags.map((tag) => {
                    const active = draft.tags.includes(tag);
                    return (
                      <button
                        aria-pressed={active}
                        className={`goaly-diary-tag-chip ${active ? 'active' : ''}`}
                        key={tag}
                        onClick={() => toggleTag(tag)}
                        type="button"
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              {saveError && <StatusBanner tone="danger">{saveError}</StatusBanner>}

              {/* Footer Actions */}
              <footer className="goaly-diary-sheet-footer">
                <div className="flex items-center gap-3 text-xs font-semibold text-[var(--diary-ink-muted)]">
                  <span>{wordsCount} so‘z</span>
                  <span>·</span>
                  <span>{draft.content.length} belgi</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {currentEntry && !confirmDelete && (
                    <button
                      className="goaly-diary-delete-btn"
                      disabled={saving || deleting}
                      onClick={() => setConfirmDelete(true)}
                      type="button"
                    >
                      O‘chirish
                    </button>
                  )}
                  {currentEntry && confirmDelete && (
                    <div className="flex items-center gap-1.5">
                      <button
                        className="goaly-diary-delete-confirm"
                        disabled={deleting}
                        onClick={() => void handleDelete()}
                        type="button"
                      >
                        {deleting ? 'O‘chirilmoqda...' : 'Ha, o‘chir'}
                      </button>
                      <button
                        className="goaly-diary-delete-btn"
                        disabled={deleting}
                        onClick={() => setConfirmDelete(false)}
                        type="button"
                      >
                        Bekor
                      </button>
                    </div>
                  )}

                  <button
                    className="goaly-diary-save-btn"
                    disabled={saving || !draft.content.trim()}
                    onClick={() => void handleSave()}
                    type="button"
                  >
                    {saving
                      ? 'Saqlanmoqda…'
                      : currentEntry
                        ? 'Sahifani yangilash'
                        : 'Kundalikka saqlash'}
                  </button>
                </div>
              </footer>
            </div>
          </article>

          {/* 5. Recent Memories Preview below the open notebook */}
          {!loading && entries.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-[var(--goaly-text)]">
                  So‘nggi yozilgan sahifalar
                </h3>
                <button
                  className="text-xs font-extrabold text-[var(--diary-accent)] hover:underline"
                  onClick={() => {
                    hapticSelection();
                    setViewMode('archive');
                  }}
                  type="button"
                >
                  Hammasini ko‘rish →
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {entries.slice(0, 4).map((entry) => {
                  const meta = getMoodMeta(theme, entry.mood);
                  const d = formatDiaryFullDate(entry.entry_date);
                  const active = entry.entry_date === selectedDate;
                  return (
                    <button
                      className={`goaly-diary-memory-card ${active ? 'active' : ''}`}
                      key={entry.id}
                      onClick={() => selectDate(entry.entry_date)}
                      type="button"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="goaly-diary-memory-date">
                          {d.dayNumber}-{d.monthYear}
                        </span>
                        <span className="flex items-center gap-1.5 text-xs font-bold">
                          {entry.is_favorite && <span className="text-amber-500">★</span>}
                          <span>
                            {meta.emoji} {meta.label}
                          </span>
                        </span>
                      </div>
                      <p className="goaly-diary-memory-title">
                        {entry.title || 'Sarlavhasiz sahifa'}
                      </p>
                      <p className="goaly-diary-memory-excerpt">{entry.content}</p>
                      {entry.tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {entry.tags.slice(0, 3).map((tag) => (
                            <span className="goaly-diary-memory-tag" key={tag}>
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </>
      ) : (
        /* 6. Full Memories Archive View */
        <section className="space-y-4">
          <div className="goaly-card space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                aria-label="Xotiralardan qidirish"
                className="goaly-input flex-1"
                onChange={(e) => setArchiveSearch(e.target.value)}
                placeholder="So‘z, sarlavha yoki teg bo‘yicha qidirish..."
                type="search"
                value={archiveSearch}
              />
              <button
                aria-pressed={archiveOnlyFav}
                className={`goaly-diary-fav-filter ${archiveOnlyFav ? 'active' : ''}`}
                onClick={() => {
                  hapticSelection();
                  setArchiveOnlyFav((v) => !v);
                }}
                type="button"
              >
                ★ Sevimlilar
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                className={`goaly-diary-tag-chip ${archiveMoodFilter === 'all' ? 'active' : ''}`}
                onClick={() => {
                  hapticSelection();
                  setArchiveMoodFilter('all');
                }}
                type="button"
              >
                Barcha kayfiyatlar
              </button>
              {theme.moods.map((m) => (
                <button
                  className={`goaly-diary-tag-chip ${archiveMoodFilter === m.id ? 'active' : ''}`}
                  key={m.id}
                  onClick={() => {
                    hapticSelection();
                    setArchiveMoodFilter(m.id);
                  }}
                  type="button"
                >
                  {m.emoji} {m.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="goaly-card py-10 text-center text-sm font-semibold text-[var(--goaly-muted)]">
              Sahifalar ochilmoqda…
            </div>
          ) : filteredArchive.length === 0 ? (
            <div className="goaly-card space-y-3 py-10 text-center">
              <p className="text-3xl" aria-hidden="true">
                {theme.variant === 'female' ? '🌸' : theme.variant === 'male' ? '📓' : '📖'}
              </p>
              <h3 className="text-base font-extrabold text-[var(--goaly-text)]">
                {entries.length === 0
                  ? 'Birinchi sahifangizni boshlang!'
                  : 'Qidiruv bo‘yicha sahifa topilmadi'}
              </h3>
              <p className="mx-auto max-w-xs text-xs text-[var(--goaly-muted)]">
                {entries.length === 0
                  ? 'Bugungi kuningizdagi his-tuyg‘ular va xulosalarni yozib qoldiring.'
                  : 'Filtr yoki qidiruv so‘zini o‘zgartirib ko‘ring.'}
              </p>
              <Button
                onClick={() => {
                  setViewMode('write');
                  selectDate(todayDate);
                }}
                size="sm"
                variant="primary"
              >
                Bugungi sahifani yozish
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredArchive.map((entry) => {
                const meta = getMoodMeta(theme, entry.mood);
                const d = formatDiaryFullDate(entry.entry_date);
                return (
                  <button
                    className="goaly-diary-memory-card w-full"
                    key={entry.id}
                    onClick={() => {
                      selectDate(entry.entry_date);
                      setViewMode('write');
                    }}
                    type="button"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="goaly-diary-memory-date">{d.fullLine}</span>
                      <span className="flex items-center gap-1.5 text-xs font-bold">
                        {entry.is_favorite && <span className="text-amber-500">★ Sevimli</span>}
                        <span>
                          {meta.emoji} {meta.label}
                        </span>
                      </span>
                    </div>
                    <p className="goaly-diary-memory-title">
                      {entry.title || 'Sarlavhasiz sahifa'}
                    </p>
                    <p className="goaly-diary-memory-excerpt">{entry.content}</p>
                    {entry.gratitude && (
                      <p className="goaly-diary-memory-gratitude">“{entry.gratitude}”</p>
                    )}
                    {entry.tags.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {entry.tags.map((tag) => (
                          <span className="goaly-diary-memory-tag" key={tag}>
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
