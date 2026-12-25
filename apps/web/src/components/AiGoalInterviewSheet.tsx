import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AiChatMessage, AiGoalDraft, CreateGoalResponse } from '@goaly/shared';
import { getUserFacingErrorMessage } from '../api/errors.js';
import { api } from '../api/index.js';
import {
  formatCompactDeadline,
  formatMetricValue,
  GOAL_TYPE_LABELS,
  RECURRENCE_LABELS,
} from '../screens/home-model.js';
import { hapticImpact, hapticNotification, hapticSelection } from '../session/telegram-runtime.js';
import { CheckCircleIcon, SparklesIcon } from './icons.js';
import { useTelegramBackButton, useToast } from './Toast.js';
import { Badge, Button, Input, StatusBanner } from './ui.js';

const STARTER_PROMPTS = [
  '30 kunda 1 ta kitob o‘qish',
  '3 oyda IELTS 7.0 olish',
  '2 oyda 5 mln so‘m jamg‘arish',
  'Haftada 3 marta yugurish',
];

const WELCOME_MESSAGE: AiChatMessage = {
  role: 'assistant',
  text: 'Salom! Qanday maqsadga erishmoqchisiz? Oddiy so‘z bilan yozing — men 2–3 ta qisqa savol berib, sizga shaxsiy bosqichlar va kunlik vazifalarni tuzib beraman.',
};

interface AiGoalInterviewSheetProps {
  onClose: () => void;
  onSaved: (created: CreateGoalResponse) => Promise<void> | void;
}

export function AiGoalInterviewSheet({ onClose, onSaved }: AiGoalInterviewSheetProps) {
  const { showToast } = useToast();
  const [messages, setMessages] = useState<AiChatMessage[]>([WELCOME_MESSAGE]);
  const [quickReplies, setQuickReplies] = useState<string[]>(STARTER_PROMPTS);
  const [inputText, setInputText] = useState('');
  const [thinking, setThinking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [turn, setTurn] = useState(0);
  const [maxTurns, setMaxTurns] = useState(4);
  const [draft, setDraft] = useState<AiGoalDraft | null>(null);
  const [aiPowered, setAiPowered] = useState<boolean | null>(null);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useTelegramBackButton(true, () => {
    if (!thinking && !saving) onClose();
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !thinking && !saving) {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [thinking, saving, onClose]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, thinking, draft]);

  async function sendAnswer(rawText: string) {
    const clean = rawText.trim();
    if (!clean || thinking || saving) return;

    hapticImpact('light');
    setError('');
    setInputText('');

    const nextMessages: AiChatMessage[] = [...messages, { role: 'user', text: clean }];
    // Send only real conversation turns (excluding static initial welcome greeting)
    const apiMessages = nextMessages.filter((_, idx) => idx > 0);
    setMessages(nextMessages);
    setQuickReplies([]);
    setThinking(true);

    try {
      const response = await api.aiGoalInterview({ messages: apiMessages });
      setMessages((current) => [
        ...current,
        { role: 'assistant', text: response.assistant_message },
      ]);
      setQuickReplies(response.quick_replies);
      setTurn(response.turn);
      setMaxTurns(response.max_turns);
      setAiPowered(response.ai_powered);
      if (response.status === 'ready' && response.draft) {
        setDraft(response.draft);
        hapticNotification('success');
      }
    } catch (reason) {
      const msg = getUserFacingErrorMessage(
        reason,
        'AI bilan bog‘lanib bo‘lmadi. Qayta urinib ko‘ring.',
      );
      setError(msg);
      hapticNotification('error');
    } finally {
      setThinking(false);
    }
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendAnswer(inputText);
  }

  async function handleApproveAndSave() {
    if (!draft || saving) return;
    setSaving(true);
    setError('');
    try {
      const created = await api.createGoal(draft.goal);
      hapticNotification('success');
      showToast(
        `Maqsad yaratildi: ${created.tasks.length} ta vazifa va ${created.milestones.length} ta bosqich qo‘shildi!`,
        'success',
      );
      await onSaved(created);
      onClose();
    } catch (reason) {
      const msg = getUserFacingErrorMessage(
        reason,
        'Maqsadni saqlab bo‘lmadi. Qayta urinib ko‘ring.',
      );
      setError(msg);
      hapticNotification('error');
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  function resetInterview() {
    hapticSelection();
    setMessages([WELCOME_MESSAGE]);
    setQuickReplies(STARTER_PROMPTS);
    setInputText('');
    setError('');
    setTurn(0);
    setDraft(null);
    setAiPowered(null);
  }

  return (
    <div
      className="goaly-sheet-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !thinking && !saving) onClose();
      }}
      role="presentation"
    >
      <section
        aria-label="AI bilan maqsad tuzish suhbati"
        aria-modal="true"
        className="goaly-sheet"
        role="dialog"
      >
        <div aria-hidden="true" className="goaly-sheet-handle" />
        <div className="goaly-sheet-header">
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden="true" className="goaly-stat-icon purple">
              <SparklesIcon className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-extrabold text-[var(--goaly-text)]">
                  AI bilan maqsad tuzish
                </h2>
                <Badge tone={aiPowered === false ? 'neutral' : 'accent'}>
                  {aiPowered === false ? 'Tezkor reja' : 'Gemini AI'}
                </Badge>
              </div>
              <p className="mt-0.5 text-xs text-[var(--goaly-muted)]">
                {draft
                  ? 'Rejangiz tayyor — tekshirib saqlang'
                  : turn > 0
                    ? `Savol-javob bosqichi: ${turn}/${maxTurns}`
                    : '2–3 ta savol orqali shaxsiy reja'}
              </p>
            </div>
          </div>

          <Button disabled={thinking || saving} onClick={onClose} size="sm" variant="ghost">
            Yopish
          </Button>
        </div>

        <div className="goaly-sheet-body space-y-4">
          <div className="goaly-ai-mascot-banner">
            <img
              alt=""
              aria-hidden="true"
              className="size-16 shrink-0 object-contain"
              src="/illustrations/coach-mascot.png"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--goaly-violet-main)]">
                AI Murabbiy · {aiPowered === false ? 'Tezkor reja' : 'Gemini'}
              </p>
              <p className="mt-0.5 text-sm font-extrabold leading-snug text-[var(--goaly-lilac-text)]">
                Keling, rejangizni birga tuzamiz!
              </p>
            </div>
          </div>

          <div className="goaly-ai-chat">
            {messages.map((msg, idx) => (
              <div
                className={msg.role === 'user' ? 'goaly-ai-bubble-user' : 'goaly-ai-bubble-bot'}
                key={`${msg.role}-${idx}`}
              >
                {msg.text}
              </div>
            ))}

            {thinking && (
              <div aria-label="AI javob tayyorlamoqda" className="goaly-ai-bubble-bot goaly-ai-typing" role="status">
                <span />
                <span />
                <span />
              </div>
            )}
          </div>

          {!draft && !thinking && quickReplies.length > 0 && (
            <div aria-label="Tezkor javob variantlari" className="goaly-chips-row">
              {quickReplies.map((reply) => (
                <button
                  className="goaly-chip-btn"
                  key={reply}
                  onClick={() => void sendAnswer(reply)}
                  type="button"
                >
                  {reply}
                </button>
              ))}
            </div>
          )}

          {draft && (
            <div className="goaly-ai-draft-card space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold tracking-wider text-[var(--goaly-orange)] uppercase">
                    Tayyor shaxsiy reja
                  </p>
                  <h3 className="mt-1 text-base font-extrabold text-[var(--goaly-text)]">
                    {draft.goal.title}
                  </h3>
                  {draft.goal.description && (
                    <p className="mt-1 text-xs text-[var(--goaly-text-secondary)]">
                      {draft.goal.description}
                    </p>
                  )}
                </div>
                <Badge tone="accent">{GOAL_TYPE_LABELS[draft.goal.goal_type]}</Badge>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] p-3">
                  <p className="text-[var(--goaly-muted)]">Maqsad qiymati</p>
                  <p className="mt-0.5 font-bold text-[var(--goaly-text)]">
                    {formatMetricValue(draft.goal.start_value)} →{' '}
                    {formatMetricValue(draft.goal.target_value)} {draft.goal.unit}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] p-3">
                  <p className="text-[var(--goaly-muted)]">Tugash sanasi</p>
                  <p className="mt-0.5 font-bold text-[var(--goaly-text)]">
                    {formatCompactDeadline(draft.goal.deadline_date)}
                  </p>
                </div>
              </div>

              {draft.tasks.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-[var(--goaly-text)]">
                    Vazifalar ({draft.tasks.length})
                  </p>
                  <ul className="mt-1.5 space-y-1.5">
                    {draft.tasks.map((task, idx) => (
                      <li
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] px-3 py-2 text-xs"
                        key={`${task.title}-${idx}`}
                      >
                        <span className="font-semibold text-[var(--goaly-text)]">{task.title}</span>
                        <span className="shrink-0 text-[var(--goaly-muted)]">
                          {RECURRENCE_LABELS[task.recurrence_type]}
                          {task.target_amount !== null
                            ? ` · ${formatMetricValue(task.target_amount)} ${task.unit ?? draft.goal.unit}`
                            : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {draft.milestones.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-[var(--goaly-text)]">
                    Bosqichlar ({draft.milestones.length})
                  </p>
                  <ol className="mt-1.5 space-y-1.5">
                    {draft.milestones.map((m, idx) => (
                      <li
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--goaly-border)] bg-[var(--goaly-surface)] px-3 py-2 text-xs"
                        key={`${m.title}-${idx}`}
                      >
                        <span className="font-semibold text-[var(--goaly-text)]">{m.title}</span>
                        {m.target_date && (
                          <span className="shrink-0 text-[var(--goaly-muted)]">
                            {formatCompactDeadline(m.target_date)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {draft.notices.length > 0 && (
                <StatusBanner tone="info">
                  <ul className="list-inside list-disc space-y-1 text-xs">
                    {draft.notices.map((n, idx) => (
                      <li key={idx}>{n}</li>
                    ))}
                  </ul>
                </StatusBanner>
              )}

              <div className="flex flex-wrap gap-2.5 pt-1">
                <Button loading={saving} onClick={() => void handleApproveAndSave()} variant="primary">
                  <CheckCircleIcon className="size-4" />
                  <span>{saving ? 'Saqlanmoqda…' : 'Tasdiqlash va saqlash'}</span>
                </Button>
                <Button disabled={saving} onClick={resetInterview} variant="secondary">
                  Qayta boshlash
                </Button>
              </div>
            </div>
          )}

          {error && <StatusBanner tone="danger">{error}</StatusBanner>}

          {!draft && (
            <form
              className="flex items-center gap-2 pt-1"
              onSubmit={(event) => void handleFormSubmit(event)}
            >
              <div className="min-w-0 flex-1">
                <Input
                  aria-label="AI uchun javobingiz"
                  disabled={thinking}
                  maxLength={500}
                  onChange={(event) => setInputText(event.target.value)}
                  placeholder="Javobingizni yozing..."
                  value={inputText}
                />
              </div>
              <Button disabled={thinking || !inputText.trim()} loading={thinking} type="submit" variant="primary">
                Yuborish
              </Button>
            </form>
          )}

          <div ref={scrollEndRef} />
        </div>
      </section>
    </div>
  );
}
