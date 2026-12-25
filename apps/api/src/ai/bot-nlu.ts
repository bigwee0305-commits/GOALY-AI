import {
  createModeScopedCheckInSchema,
  uuidSchema,
  type CheckInStatus,
  type MetricMode,
} from '@goaly/shared';
import { base64UrlDecode, base64UrlEncode } from '../auth/crypto.js';
import type { GeminiClient } from './gemini-client.js';

export interface BotNluGoalContext {
  id: string;
  title: string;
  metric_mode: MetricMode;
  unit: string;
  current_value: number;
  target_value: number;
}

export interface BotNluTaskContext {
  id: string;
  goal_id: string;
  title: string;
  progress_mode: MetricMode;
  target_amount: number | null;
  unit: string | null;
}

export type BotNluResult =
  | {
      intent: 'check_in';
      target_kind: 't' | 'g';
      target_id: string;
      goal_id: string;
      task_id: string | null;
      status: CheckInStatus;
      value: number | null;
      confirmation_text: string;
      callback_data: string;
    }
  | {
      intent: 'coach_reply';
      reply: string;
    }
  | {
      intent: 'create_goal_hint';
      reply: string;
    };

interface RawNluOutput {
  intent?: 'check_in' | 'coach_reply' | 'create_goal_hint';
  task_id?: string | null;
  goal_id?: string | null;
  status?: 'done' | 'partial' | 'skipped';
  value?: number | null;
  reply?: string;
}

const BOT_NLU_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    intent: { type: 'string', enum: ['check_in', 'coach_reply', 'create_goal_hint'] },
    task_id: { type: 'string', nullable: true },
    goal_id: { type: 'string', nullable: true },
    status: { type: 'string', enum: ['done', 'partial', 'skipped'] },
    value: { type: 'number', nullable: true },
    reply: { type: 'string' },
  },
  required: ['intent', 'reply'],
};

const STATUS_TO_CODE: Record<CheckInStatus, string> = {
  done: 'd',
  partial: 'p',
  skipped: 's',
};

const CODE_TO_STATUS: Record<string, CheckInStatus> = {
  d: 'done',
  p: 'partial',
  s: 'skipped',
};

export function uuidToCompact(uuid: string): string | null {
  if (!uuidSchema.safeParse(uuid).success) return null;
  const hex = uuid.replace(/-/g, '');
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return base64UrlEncode(bytes);
}

export function compactToUuid(compact: string): string | null {
  const bytes = base64UrlDecode(compact);
  if (!bytes || bytes.length !== 16) return null;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return uuidSchema.safeParse(uuid).success ? uuid : null;
}

/**
 * Encodes an AI-suggested check-in into Telegram's 64-byte callback_data limit:
 * `g:c:<t|g>:<22-char-b64url-uuid>:<d|p|s>:<number|empty>` (<= 45 bytes).
 */
export function encodeAiCheckInCallback(params: {
  targetKind: 't' | 'g';
  targetId: string;
  status: CheckInStatus;
  value: number | null;
}): string | null {
  const compactId = uuidToCompact(params.targetId);
  if (!compactId) return null;
  const statusCode = STATUS_TO_CODE[params.status];
  const valPart =
    params.value !== null && Number.isFinite(params.value)
      ? String(Math.round(params.value * 100) / 100)
      : '';
  const payload = `g:c:${params.targetKind}:${compactId}:${statusCode}:${valPart}`;
  return payload.length <= 64 ? payload : null;
}

export function decodeAiCheckInCallback(data: string): {
  targetKind: 't' | 'g';
  targetId: string;
  status: CheckInStatus;
  value: number | null;
} | null {
  if (!data.startsWith('g:c:')) return null;
  const parts = data.split(':');
  if (parts.length !== 6) return null;
  const targetKind = parts[2];
  if (targetKind !== 't' && targetKind !== 'g') return null;
  const targetId = compactToUuid(parts[3] ?? '');
  if (!targetId) return null;
  const status = CODE_TO_STATUS[parts[4] ?? ''];
  if (!status) return null;
  const rawVal = parts[5] ?? '';
  let value: number | null = null;
  if (rawVal.length > 0) {
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed)) return null;
    value = Math.round(parsed * 100) / 100;
  }
  return { targetKind, targetId, status, value };
}

export async function parseBotFreeText(params: {
  text: string;
  userFirstName: string;
  todayDate: string;
  activeGoals: readonly BotNluGoalContext[];
  todayTasks: readonly BotNluTaskContext[];
  geminiClient: GeminiClient | null;
}): Promise<BotNluResult | null> {
  const trimmed = params.text.trim();
  if (!trimmed || trimmed.startsWith('/') || trimmed.length > 400) return null;

  if (!params.geminiClient) {
    return null;
  }

  try {
    const res = await params.geminiClient.generateJson<RawNluOutput>({
      systemInstruction: [
        'Sen GOALY AI Telegram bot yordamchisisiz. Foydalanuvchining erkin xabarini tahlil qilib faqat bitta intent tanla:',
        '1) "check_in": agar foydalanuvchi bugungi biror vazifa yoki maqsad bo‘yicha natija bildirgan bo‘lsa (masalan "20 sahifa o‘qidim", "5 km yugurdim", "vaznim 74.5", "bugungi darsni tugatdim"). Faqat ro‘yxatdagi REAL task_id yoki goal_id ni tanla; agar mos maqsad/vazifa topilmasa check_in TANLAMA!',
        '2) "create_goal_hint": agar foydalanuvchi yangi maqsad yaratmoqchi bo‘lsa.',
        '3) "coach_reply": agar foydalanuvchi maslahat, motivatsiya yoki o‘z progressi haqida so‘rasa.',
        'reply har doim o‘zbek tilida qisqa (1-3 gap) bo‘lsin. Vazn uchun tibbiy tavsiya berma.',
      ].join('\n'),
      input: JSON.stringify({
        user: params.userFirstName,
        today: params.todayDate,
        message: trimmed,
        today_tasks: params.todayTasks.slice(0, 12),
        active_goals: params.activeGoals.slice(0, 10),
      }),
      schema: BOT_NLU_SCHEMA,
      temperature: 0.2,
      maxOutputTokens: 500,
    });

    const data = res.data;
    const replyText =
      typeof data.reply === 'string' && data.reply.trim()
        ? data.reply.trim().slice(0, 600)
        : 'Tushundim!';

    if (data.intent === 'check_in') {
      const matchedTask = data.task_id
        ? params.todayTasks.find((t) => t.id === data.task_id)
        : undefined;
      const matchedGoal = matchedTask
        ? params.activeGoals.find((g) => g.id === matchedTask.goal_id)
        : data.goal_id
          ? params.activeGoals.find((g) => g.id === data.goal_id)
          : undefined;

      if (matchedGoal) {
        const mode: MetricMode = matchedTask ? matchedTask.progress_mode : matchedGoal.metric_mode;
        let status: CheckInStatus =
          data.status === 'done' || data.status === 'partial' || data.status === 'skipped'
            ? data.status
            : 'done';
        if (mode === 'measurement' && status === 'partial') status = 'done';

        const numericVal =
          data.value !== null && data.value !== undefined && Number.isFinite(Number(data.value))
            ? Math.round(Number(data.value) * 100) / 100
            : null;
        const resolvedVal =
          status === 'skipped' || mode === 'habit'
            ? null
            : numericVal ?? (mode === 'cumulative' ? matchedTask?.target_amount ?? null : null);

        // Validate against official shared schema before offering confirmation button!
        const checkPayload = {
          task_id: matchedTask?.id ?? null,
          status,
          value_delta: mode === 'cumulative' && status !== 'skipped' ? resolvedVal : null,
          recorded_value: mode === 'measurement' && status === 'done' ? resolvedVal : null,
          note: null,
          occurred_on: params.todayDate,
          idempotency_key: '00000000-0000-4000-8000-000000000001',
        };
        const valid = createModeScopedCheckInSchema(mode).safeParse(checkPayload);
        if (valid.success) {
          const targetKind: 't' | 'g' = matchedTask ? 't' : 'g';
          const targetId = matchedTask ? matchedTask.id : matchedGoal.id;
          const callbackData = encodeAiCheckInCallback({
            targetKind,
            targetId,
            status,
            value: resolvedVal,
          });
          if (callbackData) {
            const label = matchedTask ? matchedTask.title : matchedGoal.title;
            const unit = matchedTask?.unit ?? matchedGoal.unit;
            const valueSummary =
              resolvedVal !== null
                ? mode === 'cumulative'
                  ? `+${resolvedVal} ${unit}`
                  : `${resolvedVal} ${unit}`
                : status === 'skipped'
                  ? 'o‘tkazib yuborildi'
                  : 'bajarildi';

            return {
              intent: 'check_in',
              target_kind: targetKind,
              target_id: targetId,
              goal_id: matchedGoal.id,
              task_id: matchedTask?.id ?? null,
              status,
              value: resolvedVal,
              confirmation_text: [
                `✨ Gemini AI qayd taklifi:`,
                `🎯 ${matchedGoal.title}`,
                matchedTask ? `📋 Vazifa: ${label}` : '',
                `✅ Qiymat: ${valueSummary}`,
                '',
                'Tasdiqlaysizmi?',
              ]
                .filter(Boolean)
                .join('\n'),
              callback_data: callbackData,
            };
          }
        }
      }
    }

    if (data.intent === 'create_goal_hint') {
      return { intent: 'create_goal_hint', reply: replyText };
    }

    return { intent: 'coach_reply', reply: replyText };
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'gemini_bot_nlu_error',
        error: err instanceof Error ? err.name : 'UnknownError',
      }),
    );
    return null;
  }
}
