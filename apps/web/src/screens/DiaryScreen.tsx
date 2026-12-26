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
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import type { AppScreen } from '../app-model.js';
import { useToast } from '../components/Toast.js';
import { Button, StatusBanner } from '../components/ui.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import {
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
  type DiaryFontSize,
  type DiaryThemeVariant,
} from './diary-model.js';

interface DiaryScreenProps {
  profile: UserPublic;
  mode: ApiMode;
  onNavigate: (screen: AppScreen) => void;
  onProfileUpdated?: (updated: UserPublic) => void;
}

type ActiveDrawer = 'none' | 'prompt' | 'gratitude' | 'tags' | 'paper' | 'lock';

function readDiaryUnlockedSession(userId: string): boolean {
  try {
    return window.sessionStorage.getItem(`goaly:diary-unlocked:${userId}`) === '1';
  } catch {
    return false;
  }
}

function writeDiaryUnlockedSession(userId: string, unlocked: boolean): void {
  try {
    if (unlocked) window.sessionStorage.setItem(`goaly:diary-unlocked:${userId}`, '1');
    else window.sessionStorage.removeItem(`goaly:diary-unlocked:${userId}`);
  } catch {
    // ignore storage quota
  }
}

function PageWatermark({ variant }: { variant: DiaryThemeVariant }) {
  if (variant === 'female') {
    return (
      <svg aria-hidden="true" className="goaly-book-watermark" fill="none" viewBox="0 0 140 140">
        <path
          d="M126 128c-18-16-28-40-26-66 2-20 10-34 20-44"
          stroke="currentColor"
          strokeLinecap="round"
          strokeOpacity="0.2"
          strokeWidth="1.4"
        />
        <path
          d="M104 68c-16-10-30-6-34 4 10 10 24 8 34-4Z"
          fill="currentColor"
          fillOpacity="0.09"
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="1.2"
        />
        <path
          d="M100 94c-16-6-28 2-28 12 12 6 24 0 28-12Z"
          fill="currentColor"
          fillOpacity="0.08"
          stroke="currentColor"
          strokeOpacity="0.2"
          strokeWidth="1.2"
        />
        <path
          d="M84 40l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z"
          fill="currentColor"
          fillOpacity="0.24"
        />
      </svg>
    );
  }
  if (variant === 'male') {
    return (
      <svg aria-hidden="true" className="goaly-book-watermark" fill="none" viewBox="0 0 140 140">
        <circle
          cx="94"
          cy="94"
          r="34"
          stroke="currentColor"
          strokeDasharray="3 5"
          strokeOpacity="0.18"
          strokeWidth="1.3"
        />
        <circle cx="94" cy="94" r="18" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1.1" />
        <path
          d="M94 64v60M64 94h60"
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeWidth="1.1"
        />
        <path
          d="M94 76l5 18-5 18-5-18 5-18Z"
          fill="currentColor"
          fillOpacity="0.12"
          stroke="currentColor"
          strokeOpacity="0.26"
          strokeWidth="1.1"
        />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" className="goaly-book-watermark" fill="none" viewBox="0 0 140 140">
      <circle cx="102" cy="98" fill="currentColor" fillOpacity="0.08" r="28" />
      <path
        d="M96 64l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
    </svg>
  );
}

export function DiaryScreen({ profile, onNavigate, onProfileUpdated }: DiaryScreenProps) {
  const { showToast } = useToast();
  const theme = useMemo(() => resolveDiaryTheme(profile.gender), [profile.gender]);
  const todayDate = useMemo(() => getLocalIsoDate(profile.timezone), [profile.timezone]);
  const timeBadge = useMemo(() => getTimeOfDayBadge(profile.timezone), [profile.timezone]);
  const ownerFirstName = (profile.full_name || profile.first_name).trim().split(/\s+/)[0] || '';
  const ownerTitle = useMemo(
    () => formatDiaryOwnerTitle(profile.full_name || profile.first_name),
    [profile.full_name, profile.first_name],
  );

  // PIN Lock State
  const hasPin = Boolean(profile.has_diary_pin);
  const [unlocked, setUnlocked] = useState(() => !hasPin || readDiaryUnlockedSession(profile.id));
  const [pinEntry, setPinEntry] = useState('');
  const [pinVerifying, setPinVerifying] = useState(false);
  const [pinError, setPinError] = useState('');

  // Inside-book PIN Management Drawer State
  const [newPin, setNewPin] = useState('');
  const [currentPinInput, setCurrentPinInput] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinDrawerError, setPinDrawerError] = useState('');

  useEffect(() => {
    if (!hasPin) setUnlocked(true);
  }, [hasPin]);

  async function submitUnlockPin(code: string) {
    if (pinVerifying || code.length !== 4) return;
    setPinVerifying(true);
    setPinError('');
    try {
      await api.verifyDiaryPin({ pin: code });
      writeDiaryUnlockedSession(profile.id, true);
      setUnlocked(true);
      setPinEntry('');
      hapticNotification('success');
    } catch (reason) {
      setPinEntry('');
      setPinError(getUserFacingErrorMessage(reason, 'PIN-kod noto‘g‘ri. Qayta urinib ko‘ring.'));
      hapticNotification('error');
    } finally {
      setPinVerifying(false);
    }
  }

  function pressKeypad(digit: string) {
    if (pinVerifying) return;
    hapticSelection();
    setPinError('');
    if (digit === 'del') {
      setPinEntry((prev) => prev.slice(0, -1));
      return;
    }
    if (pinEntry.length >= 4) return;
    const next = `${pinEntry}${digit}`;
    setPinEntry(next);
    if (next.length === 4) {
      void submitUnlockPin(next);
    }
  }

  async function handleSetOrChangePin() {
    if (pinSaving) return;
    setPinDrawerError('');
    if (!/^\d{4}$/.test(newPin)) {
      setPinDrawerError('Yangi PIN-kod aniq 4 ta raqamdan iborat bo‘lishi kerak.');
      return;
    }
    if (hasPin && !/^\d{4}$/.test(currentPinInput)) {
      setPinDrawerError('Joriy 4 xonali PIN-kodni kiriting.');
      return;
    }
    setPinSaving(true);
    try {
      await api.setDiaryPin({
        pin: newPin,
        ...(hasPin ? { current_pin: currentPinInput } : {}),
      });
      writeDiaryUnlockedSession(profile.id, true);
      onProfileUpdated?.({ ...profile, has_diary_pin: true });
      setNewPin('');
      setCurrentPinInput('');
      setActiveDrawer('none');
      hapticNotification('success');
      showToast('Kundalik PIN-kodi o‘rnatildi 🔒', 'success');
    } catch (reason) {
      setPinDrawerError(getUserFacingErrorMessage(reason, 'PIN-kodni saqlab bo‘lmadi.'));
      hapticNotification('error');
    } finally {
      setPinSaving(false);
    }
  }

  async function handleRemovePin() {
    if (pinSaving) return;
    setPinDrawerError('');
    if (!/^\d{4}$/.test(currentPinInput)) {
      setPinDrawerError('O‘chirish uchun joriy 4 xonali PIN-kodni kiriting.');
      return;
    }
    setPinSaving(true);
    try {
      await api.removeDiaryPin({ current_pin: currentPinInput });
      writeDiaryUnlockedSession(profile.id, false);
      onProfileUpdated?.({ ...profile, has_diary_pin: false });
      setCurrentPinInput('');
      setNewPin('');
      setActiveDrawer('none');
      hapticNotification('success');
      showToast('Kundalik PIN-qulfi olib tashlandi.', 'info');
    } catch (reason) {
      setPinDrawerError(getUserFacingErrorMessage(reason, 'PIN-kodni o‘chirib bo‘lmadi.'));
      hapticNotification('error');
    } finally {
      setPinSaving(false);
    }
  }

  function handleLockNow() {
    hapticImpact('light');
    writeDiaryUnlockedSession(profile.id, false);
    setUnlocked(false);
    setPinEntry('');
    setPinError('');
    setActiveDrawer('none');
  }

  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [stats, setStats] = useState<DiaryStatsSummary>({
    total_entries: 0,
    current_streak_days: 0,
    favorite_count: 0,
    top_mood: null,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Inside the same physical book: flip between Writing Page & Table of Contents (Mundarija)
  const [bookView, setBookView] = useState<'page' | 'index'>('page');
  const [selectedDate, setSelectedDate] = useState(todayDate);
  const [pageKey, setPageKey] = useState(0);
  const [draft, setDraft] = useState<DiaryDraft>(() => draftFromEntry(undefined));
  const [fontSize, setFontSize] = useState<DiaryFontSize>('md');
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>('none');
  const [promptIndex, setPromptIndex] = useState(0);

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Mundarija (Table of Contents) filters
  const [indexSearch, setIndexSearch] = useState('');
  const [indexOnlyFav, setIndexOnlyFav] = useState(false);
  const [indexMood, setIndexMood] = useState<DiaryMood | 'all'>('all');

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
      const res = await api.listDiaryEntries({ limit: 150 });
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

  useEffect(() => {
    const found = entryByDate.get(selectedDate);
    setDraft(draftFromEntry(found, found?.paper_style ?? draft.paper_style));
    setSaveError('');
    setConfirmDelete(false);
    setLastSavedAt(found ? found.updated_at : null);
    // Keep drawers quiet on page flip unless page has a saved gratitude note
    setActiveDrawer('none');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, currentEntry?.id, currentEntry?.updated_at]);

  // Auto-grow ruled textarea to avoid awkward inner scrolling
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = 320;
    el.style.height = `${Math.max(minHeight, el.scrollHeight)}px`;
  }, [draft.content, bookView, selectedDate, fontSize]);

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
  const prevDateIso = useMemo(() => shiftIsoDate(selectedDate, -1), [selectedDate]);
  const nextDateIso = useMemo(() => shiftIsoDate(selectedDate, 1), [selectedDate]);
  const prevDateInfo = useMemo(() => formatDiaryFullDate(prevDateIso), [prevDateIso]);
  const nextDateInfo = useMemo(() => formatDiaryFullDate(nextDateIso), [nextDateIso]);
  const prevEntry = entryByDate.get(prevDateIso);
  const nextEntry = entryByDate.get(nextDateIso);

  const wordsCount = useMemo(() => countWords(draft.content), [draft.content]);
  const currentPrompt = theme.prompts[promptIndex % theme.prompts.length] ?? theme.prompts[0]!;

  function flipToDate(nextIso: string) {
    if (nextIso > todayDate) return;
    hapticSelection();
    setSelectedDate(nextIso);
    setBookView('page');
    setPageKey((k) => k + 1);
  }

  function toggleDrawer(target: ActiveDrawer) {
    hapticSelection();
    setActiveDrawer((curr) => (curr === target ? 'none' : target));
  }

  function insertPromptToPage() {
    hapticSelection();
    setDraft((prev) => {
      const existing = prev.content.trimEnd();
      const separator = existing.length > 0 ? '\n\n' : '';
      return { ...prev, content: `${existing}${separator}${currentPrompt} ` };
    });
    setActiveDrawer('none');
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
      showToast('Sahifa kundalikka saqlandi ✨', 'success');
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
      showToast(getUserFacingErrorMessage(reason, 'Sahifani o‘chirib bo‘lmadi.'), 'error');
    } finally {
      setDeleting(false);
    }
  }

  const filteredEntries = useMemo(() => {
    const q = indexSearch.trim().toLowerCase();
    return entries.filter((entry) => {
      if (indexOnlyFav && !entry.is_favorite) return false;
      if (indexMood !== 'all' && entry.mood !== indexMood) return false;
      if (q) {
        const hay = `${entry.title} ${entry.content} ${entry.gratitude ?? ''} ${entry.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, indexOnlyFav, indexMood, indexSearch]);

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

  if (hasPin && !unlocked) {
    return (
      <div className="goaly-diary-root" data-diary-theme={theme.variant}>
        <article className="goaly-book goaly-book-locked">
          <div className="goaly-book-spine" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <PageWatermark variant={theme.variant} />
          <div className="goaly-book-lock-screen">
            <div className="goaly-book-lock-emblem" aria-hidden="true">
              🔒
            </div>
            <h1 className="goaly-book-lock-title">{ownerTitle}</h1>
            <p className="goaly-book-lock-sub">
              Shaxsiy sahifalaringiz qulflangan. 4 xonali PIN-kodni kiriting
            </p>

            <div className="goaly-pin-dots" aria-label={`Kiritilgan raqamlar: ${pinEntry.length} / 4`}>
              {[0, 1, 2, 3].map((idx) => (
                <span
                  className={`goaly-pin-dot ${idx < pinEntry.length ? 'filled' : ''}`}
                  key={idx}
                />
              ))}
            </div>

            {pinError && <p className="goaly-pin-error">{pinError}</p>}

            <div className="goaly-pin-keypad" role="group" aria-label="PIN klaviatura">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  className="goaly-pin-key"
                  disabled={pinVerifying}
                  key={digit}
                  onClick={() => pressKeypad(digit)}
                  type="button"
                >
                  {digit}
                </button>
              ))}
              <span aria-hidden="true" />
              <button
                className="goaly-pin-key"
                disabled={pinVerifying}
                onClick={() => pressKeypad('0')}
                type="button"
              >
                0
              </button>
              <button
                aria-label="O‘chirish"
                className="goaly-pin-key goaly-pin-key-del"
                disabled={pinVerifying || pinEntry.length === 0}
                onClick={() => pressKeypad('del')}
                type="button"
              >
                ⌫
              </button>
            </div>
          </div>
        </article>
      </div>
    );
  }

  return (
    <div className="goaly-diary-root" data-diary-theme={theme.variant}>
      {loadError && (
        <div className="mb-3">
          <StatusBanner tone="danger">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{loadError}</span>
              <Button onClick={() => void loadDiary()} size="sm" variant="secondary">
                Qayta urinish
              </Button>
            </div>
          </StatusBanner>
        </div>
      )}

      {/* ONE SINGLE PHYSICAL DIARY BOOK — ZERO OUTER CLUTTER */}
      <article
        className="goaly-book"
        data-font-size={fontSize}
        data-paper-style={bookView === 'index' ? 'blank' : draft.paper_style}
        key={`${bookView}-${pageKey}`}
      >
        {/* Bound Hardcover Spine (left edge) */}
        <div className="goaly-book-spine" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
          <span />
          <span />
          <span />
        </div>

        {/* Soft Corner Watermark inside the paper */}
        <PageWatermark variant={theme.variant} />

        {/* Hanging Silk Bookmark Ribbon (Favorite ★ toggle on Writing Page) */}
        {bookView === 'page' && (
          <button
            aria-label={draft.is_favorite ? 'Sevimlilardan olib tashlash' : 'Sevimli sahifa qilish'}
            aria-pressed={draft.is_favorite}
            className={`goaly-book-ribbon ${draft.is_favorite ? 'favorited' : ''}`}
            onClick={() => {
              hapticSelection();
              setDraft((prev) => ({ ...prev, is_favorite: !prev.is_favorite }));
            }}
            title={draft.is_favorite ? 'Sevimli sahifa' : 'Sevimli deb belgilash'}
            type="button"
          >
            <span>{draft.is_favorite ? '★' : '☆'}</span>
          </button>
        )}

        <div className="goaly-book-sheet">
          {bookView === 'page' ? (
            <>
              {/* Top Margin Inside the Page */}
              <header className="goaly-book-header">
                <div className="flex items-center justify-between gap-2 pr-10">
                  <span className="goaly-book-owner">
                    {ownerTitle} · {timeBadge}
                  </span>
                  <button
                    className="goaly-book-index-btn"
                    onClick={() => {
                      hapticSelection();
                      setBookView('index');
                    }}
                    type="button"
                  >
                    <span>Mundarija</span>
                    {stats.total_entries > 0 && (
                      <span className="goaly-book-index-count">{stats.total_entries}</span>
                    )}
                  </button>
                </div>

                {/* Date Stamp + Calendar Jump */}
                <div className="goaly-book-date-row">
                  <div className="flex items-center gap-1.5">
                    <button
                      aria-label="Oldingi kun"
                      className="goaly-book-arrow"
                      onClick={() => flipToDate(prevDateIso)}
                      type="button"
                    >
                      ‹
                    </button>

                    <label className="goaly-book-date-trigger" title="Kalendardan sana tanlash">
                      <span className="goaly-book-date-main">
                        {dateInfo.dayNumber}-{dateInfo.monthYear}
                      </span>
                      <span className="goaly-book-date-sub">
                        {dateInfo.weekday}
                        {selectedDate === todayDate ? ' · Bugun' : ''}
                      </span>
                      <input
                        aria-label="Sana tanlash"
                        max={todayDate}
                        onChange={(e) => {
                          if (e.target.value) flipToDate(e.target.value);
                        }}
                        type="date"
                        value={selectedDate}
                      />
                    </label>

                    <button
                      aria-label="Keyingi kun"
                      className="goaly-book-arrow"
                      disabled={selectedDate >= todayDate}
                      onClick={() => flipToDate(nextDateIso)}
                      type="button"
                    >
                      ›
                    </button>
                  </div>

                  {selectedDate !== todayDate && (
                    <button
                      className="goaly-book-today-link"
                      onClick={() => flipToDate(todayDate)}
                      type="button"
                    >
                      Bugun →
                    </button>
                  )}
                </div>

                {/* Compact Single-Row Mood Stamps */}
                <div className="goaly-book-mood-row" role="radiogroup" aria-label="Kayfiyat">
                  {theme.moods.map((m) => {
                    const active = draft.mood === m.id;
                    return (
                      <button
                        aria-checked={active}
                        className={`goaly-book-mood-stamp ${active ? 'active' : ''}`}
                        key={m.id}
                        onClick={() => {
                          hapticSelection();
                          setDraft((prev) => ({ ...prev, mood: m.id }));
                        }}
                        role="radio"
                        type="button"
                      >
                        <span aria-hidden="true">{m.emoji}</span>
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </header>

              {/* Main Ruled / Dotted / Blank Paper Area */}
              <div className="goaly-book-canvas">
                <div className="goaly-book-margin-line" aria-hidden="true" />
                <div className="goaly-book-lines-wrap">
                  <input
                    aria-label="Sahifa sarlavhasi"
                    className="goaly-book-title-input"
                    maxLength={140}
                    onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder={theme.titlePlaceholder}
                    type="text"
                    value={draft.title}
                  />
                  <textarea
                    aria-label="Kundalik matni"
                    className="goaly-book-textarea"
                    maxLength={12000}
                    onChange={(e) => setDraft((prev) => ({ ...prev, content: e.target.value }))}
                    placeholder={theme.contentPlaceholder}
                    ref={textareaRef}
                    rows={10}
                    value={draft.content}
                  />
                </div>

                {/* Inline Gratitude Note (visible if filled or drawer opened) */}
                {(draft.gratitude.trim().length > 0 || activeDrawer === 'gratitude') && (
                  <div className="goaly-book-gratitude-slip">
                    <label className="goaly-book-slip-label" htmlFor="book-gratitude">
                      {theme.gratitudeEmoji} {theme.gratitudeLabel}
                    </label>
                    <input
                      className="goaly-book-slip-input"
                      id="book-gratitude"
                      maxLength={500}
                      onChange={(e) => setDraft((prev) => ({ ...prev, gratitude: e.target.value }))}
                      placeholder={theme.gratitudePlaceholder}
                      type="text"
                      value={draft.gratitude}
                    />
                  </div>
                )}

                {/* Inline Selected Tags preview (quiet ink chips) */}
                {draft.tags.length > 0 && activeDrawer !== 'tags' && (
                  <div className="mt-3 flex flex-wrap gap-1.5 pl-3">
                    {draft.tags.map((tag) => (
                      <button
                        className="goaly-book-inline-tag"
                        key={tag}
                        onClick={() => toggleDrawer('tags')}
                        type="button"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}

                {/* Personal Handwritten Ink Signature at bottom of saved page */}
                {currentEntry && savedTimeLabel && !isDirty && (
                  <div className="goaly-book-signature">
                    <span>
                      {theme.signaturePrefix} {ownerFirstName} · {savedTimeLabel}
                    </span>
                  </div>
                )}
              </div>

              {/* Quiet Expandable Inside-Book Drawers (Only 1 open at a time) */}
              {activeDrawer === 'prompt' && (
                <div className="goaly-book-drawer">
                  <p className="goaly-book-whisper-text">“{currentPrompt}”</p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      className="goaly-book-drawer-primary"
                      onClick={insertPromptToPage}
                      type="button"
                    >
                      + Sahifaga qo‘shish
                    </button>
                    <button
                      className="goaly-book-drawer-ghost"
                      onClick={() => {
                        hapticSelection();
                        setPromptIndex((i) => i + 1);
                      }}
                      type="button"
                    >
                      ↻ Boshqa savol
                    </button>
                  </div>
                </div>
              )}

              {activeDrawer === 'tags' && (
                <div className="goaly-book-drawer">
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
              )}

              {activeDrawer === 'paper' && (
                <div className="goaly-book-drawer space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[var(--diary-ink-muted)]">
                      Varaq turi
                    </span>
                    <div className="goaly-diary-paper-switch" role="group" aria-label="Qog‘oz turi">
                      {PAPER_STYLE_OPTIONS.map((opt) => (
                        <button
                          aria-pressed={draft.paper_style === opt.id}
                          className={`goaly-diary-paper-btn ${draft.paper_style === opt.id ? 'active' : ''}`}
                          key={opt.id}
                          onClick={() => {
                            hapticSelection();
                            setDraft((prev) => ({
                              ...prev,
                              paper_style: opt.id as DiaryPaperStyle,
                            }));
                          }}
                          type="button"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[var(--diary-ink-muted)]">
                      Yozuv o‘lchami
                    </span>
                    <div className="goaly-diary-paper-switch" role="group" aria-label="Shrift o‘lchami">
                      {(
                        [
                          ['sm', 'A-'],
                          ['md', 'A'],
                          ['lg', 'A+'],
                        ] as const
                      ).map(([sz, label]) => (
                        <button
                          aria-pressed={fontSize === sz}
                          className={`goaly-diary-paper-btn ${fontSize === sz ? 'active' : ''}`}
                          key={sz}
                          onClick={() => {
                            hapticSelection();
                            setFontSize(sz);
                          }}
                          type="button"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeDrawer === 'lock' && (
                <div className="goaly-book-drawer space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[var(--diary-ink)]">
                      🔒 Kundalik PIN-qulfi {hasPin ? '(Yoqilgan)' : '(O‘chirilgan)'}
                    </span>
                    {hasPin && (
                      <button
                        className="goaly-book-drawer-ghost"
                        onClick={handleLockNow}
                        type="button"
                      >
                        🔐 Hozir qulflash
                      </button>
                    )}
                  </div>

                  {hasPin && (
                    <input
                      aria-label="Joriy 4 xonali PIN"
                      className="goaly-book-index-search w-full"
                      inputMode="numeric"
                      maxLength={4}
                      onChange={(e) => setCurrentPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="Joriy 4 xonali PIN..."
                      type="password"
                      value={currentPinInput}
                    />
                  )}

                  <input
                    aria-label="Yangi 4 xonali PIN"
                    className="goaly-book-index-search w-full"
                    inputMode="numeric"
                    maxLength={4}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder={hasPin ? 'Yangi 4 xonali PIN (almashtirish uchun)...' : '4 xonali PIN yarating (masalan: 2580)...'}
                    type="password"
                    value={newPin}
                  />

                  {pinDrawerError && <p className="goaly-pin-error text-left">{pinDrawerError}</p>}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      className="goaly-book-drawer-primary"
                      disabled={pinSaving}
                      onClick={() => void handleSetOrChangePin()}
                      type="button"
                    >
                      {pinSaving ? 'Saqlanmoqda…' : hasPin ? 'PINni yangilash' : 'PIN o‘rnatish'}
                    </button>
                    {hasPin && (
                      <button
                        className="goaly-book-drawer-ghost"
                        disabled={pinSaving}
                        onClick={() => void handleRemovePin()}
                        type="button"
                      >
                        Qulfni olib tashlash
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Subtle Inside-Book Writing Toolbar */}
              <div className="goaly-book-tools" role="toolbar" aria-label="Kundalik vositalari">
                <button
                  aria-expanded={activeDrawer === 'prompt'}
                  className={`goaly-book-tool-btn ${activeDrawer === 'prompt' ? 'active' : ''}`}
                  onClick={() => toggleDrawer('prompt')}
                  type="button"
                >
                  <span aria-hidden="true">💡</span>
                  <span>Ilhom</span>
                </button>
                <button
                  aria-expanded={activeDrawer === 'gratitude'}
                  className={`goaly-book-tool-btn ${activeDrawer === 'gratitude' || draft.gratitude.trim() ? 'active' : ''}`}
                  onClick={() => toggleDrawer('gratitude')}
                  type="button"
                >
                  <span aria-hidden="true">{theme.gratitudeEmoji}</span>
                  <span>{theme.variant === 'male' ? 'Xulosa' : 'Shukur'}</span>
                </button>
                <button
                  aria-expanded={activeDrawer === 'tags'}
                  className={`goaly-book-tool-btn ${activeDrawer === 'tags' || draft.tags.length > 0 ? 'active' : ''}`}
                  onClick={() => toggleDrawer('tags')}
                  type="button"
                >
                  <span>#Teg{draft.tags.length > 0 ? ` (${draft.tags.length})` : ''}</span>
                </button>
                <button
                  aria-expanded={activeDrawer === 'paper'}
                  className={`goaly-book-tool-btn ${activeDrawer === 'paper' ? 'active' : ''}`}
                  onClick={() => toggleDrawer('paper')}
                  type="button"
                >
                  <span aria-hidden="true">📄</span>
                  <span>Varaq</span>
                </button>
                <button
                  aria-expanded={activeDrawer === 'lock'}
                  className={`goaly-book-tool-btn ${activeDrawer === 'lock' || hasPin ? 'active' : ''}`}
                  onClick={() => toggleDrawer('lock')}
                  type="button"
                >
                  <span aria-hidden="true">🔒</span>
                  <span>{hasPin ? 'Qulf ✓' : 'Qulf'}</span>
                </button>
              </div>

              {saveError && <StatusBanner tone="danger">{saveError}</StatusBanner>}

              {/* Quiet Save & Word Count Bar */}
              <footer className="goaly-book-footer">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--diary-ink-muted)]">
                  <span>{wordsCount} so‘z</span>
                  {isDirty && <span className="goaly-book-dot-dirty">· saqlanmagan</span>}
                  {currentEntry && !confirmDelete && (
                    <button
                      aria-label="Sahifani o‘chirish"
                      className="goaly-book-trash-link"
                      disabled={saving || deleting}
                      onClick={() => setConfirmDelete(true)}
                      type="button"
                    >
                      · O‘chirish
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {currentEntry && confirmDelete && (
                    <>
                      <button
                        className="goaly-diary-delete-confirm"
                        disabled={deleting}
                        onClick={() => void handleDelete()}
                        type="button"
                      >
                        {deleting ? '…' : 'Ha, o‘chir'}
                      </button>
                      <button
                        className="goaly-diary-delete-btn"
                        disabled={deleting}
                        onClick={() => setConfirmDelete(false)}
                        type="button"
                      >
                        Bekor
                      </button>
                    </>
                  )}
                  <button
                    className="goaly-diary-save-btn"
                    disabled={saving || !draft.content.trim()}
                    onClick={() => void handleSave()}
                    type="button"
                  >
                    {saving ? 'Saqlanmoqda…' : currentEntry ? 'Yangilash' : 'Saqlash'}
                  </button>
                </div>
              </footer>

              {/* Physical Page-Turn Bottom Corners */}
              <nav aria-label="Sahifalarni varaqlash" className="goaly-book-turn-bar">
                <button
                  className="goaly-book-turn-btn"
                  onClick={() => flipToDate(prevDateIso)}
                  type="button"
                >
                  <span>← {prevDateInfo.dayNumber} {prevDateInfo.shortMonth}</span>
                  {prevEntry && (
                    <span aria-hidden="true">{getMoodMeta(theme, prevEntry.mood).emoji}</span>
                  )}
                </button>

                <span className="goaly-book-page-num">
                  {theme.editionBadge}
                </span>

                <button
                  className="goaly-book-turn-btn"
                  disabled={selectedDate >= todayDate}
                  onClick={() => flipToDate(nextDateIso)}
                  type="button"
                >
                  {nextEntry && (
                    <span aria-hidden="true">{getMoodMeta(theme, nextEntry.mood).emoji}</span>
                  )}
                  <span>{nextDateInfo.dayNumber} {nextDateInfo.shortMonth} →</span>
                </button>
              </nav>
            </>
          ) : (
            /* INSIDE-BOOK TABLE OF CONTENTS (MUNDARIJA) */
            <div className="goaly-book-index">
              <header className="goaly-book-index-header">
                <button
                  className="goaly-book-back-btn"
                  onClick={() => {
                    hapticSelection();
                    setBookView('page');
                  }}
                  type="button"
                >
                  ← Sahifaga
                </button>
                <div className="text-right">
                  <h1 className="goaly-book-index-title">Mundarija</h1>
                  <p className="goaly-book-index-meta">
                    {stats.total_entries} sahifa · {stats.current_streak_days} kun seriya ·{' '}
                    {stats.favorite_count} ★
                  </p>
                </div>
              </header>

              {/* Ruled-line Search & Favorites toggle inside the book */}
              <div className="goaly-book-index-search-row">
                <input
                  aria-label="Kundalikdan qidirish"
                  className="goaly-book-index-search"
                  onChange={(e) => setIndexSearch(e.target.value)}
                  placeholder="Xotiralardan qidirish..."
                  type="search"
                  value={indexSearch}
                />
                <button
                  aria-pressed={indexOnlyFav}
                  className={`goaly-book-fav-pill ${indexOnlyFav ? 'active' : ''}`}
                  onClick={() => {
                    hapticSelection();
                    setIndexOnlyFav((v) => !v);
                  }}
                  type="button"
                >
                  ★
                </button>
              </div>

              <div className="goaly-book-mood-row">
                <button
                  className={`goaly-book-mood-stamp ${indexMood === 'all' ? 'active' : ''}`}
                  onClick={() => {
                    hapticSelection();
                    setIndexMood('all');
                  }}
                  type="button"
                >
                  Barchasi
                </button>
                {theme.moods.map((m) => (
                  <button
                    className={`goaly-book-mood-stamp ${indexMood === m.id ? 'active' : ''}`}
                    key={m.id}
                    onClick={() => {
                      hapticSelection();
                      setIndexMood(m.id);
                    }}
                    type="button"
                  >
                    <span aria-hidden="true">{m.emoji}</span>
                    <span>{m.label}</span>
                  </button>
                ))}
              </div>

              {loading ? (
                <p className="py-12 text-center font-serif text-sm italic text-[var(--diary-ink-muted)]">
                  Sahifalar varaqlanmoqda…
                </p>
              ) : filteredEntries.length === 0 ? (
                <div className="space-y-3 py-12 text-center">
                  <p className="font-serif text-base italic text-[var(--diary-ink-muted)]">
                    {entries.length === 0
                      ? 'Kundaligingizda hali sahifa yo‘q. Bugungi birinchi qaydingizni yozing.'
                      : 'Bu filtr bo‘yicha sahifa topilmadi.'}
                  </p>
                  <button
                    className="goaly-diary-save-btn"
                    onClick={() => flipToDate(todayDate)}
                    type="button"
                  >
                    Bugungi sahifani ochish
                  </button>
                </div>
              ) : (
                <ol className="goaly-book-index-list">
                  {filteredEntries.map((entry) => {
                    const meta = getMoodMeta(theme, entry.mood);
                    const d = formatDiaryFullDate(entry.entry_date);
                    return (
                      <li key={entry.id}>
                        <button
                          className="goaly-book-index-row"
                          onClick={() => flipToDate(entry.entry_date)}
                          type="button"
                        >
                          <div className="goaly-book-index-date">
                            <strong>{d.dayNumber}</strong>
                            <span>{d.shortMonth}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="goaly-book-index-row-title">
                                {entry.title || 'Sarlavhasiz sahifa'}
                              </span>
                              <span className="flex shrink-0 items-center gap-1 text-xs">
                                {entry.is_favorite && <span className="text-amber-500">★</span>}
                                <span aria-hidden="true">{meta.emoji}</span>
                              </span>
                            </div>
                            <p className="goaly-book-index-excerpt">{entry.content}</p>
                            {entry.tags.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {entry.tags.slice(0, 4).map((tag) => (
                                  <span className="goaly-diary-memory-tag" key={tag}>
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}

              {theme.variant === 'neutral' && (
                <button
                  className="goaly-book-gender-link"
                  onClick={() => {
                    hapticSelection();
                    onNavigate('profile');
                  }}
                  type="button"
                >
                  ✨ Jinsingizga mos kundalik dizaynini Profildan tanlang →
                </button>
              )}
            </div>
          )}
        </div>
      </article>
    </div>
  );
}
