import {
  claimReferralSchema,
  createChallengeSchema,
  joinChallengeSchema,
  nudgeChallengeSchema,
  uuidSchema,
  type ApiSuccessResponse,
  type ChallengeMemberView,
  type ChallengeView,
  type ClaimReferralResponse,
  type GrowthSummaryResponse,
  type LeaveChallengeResponse,
  type ListChallengesResponse,
  type MutateChallengeResponse,
  type NudgeChallengeResponse,
} from '@goaly/shared';
import { Hono } from 'hono';
import { requireAuth } from '../auth/middleware.js';
import { getD1Database, type D1Database, type D1Row } from '../db/d1.js';
import {
  createChallengeRepository,
  createGrowthRepository,
  createUserRepository,
} from '../db/repositories.js';
import { addDays, getLocalDate } from '../domain/timezone.js';
import type { AppBindings, AppEnv } from '../env.js';
import { createWorkerTelegramApi } from '../telegram/bot-api.js';
import { apiError, parseJsonBody, zodDetails } from './http-helpers.js';

export const growthRoutes = new Hono<AppEnv>();

growthRoutes.use('/growth/*', requireAuth);
growthRoutes.use('/challenges', requireAuth);
growthRoutes.use('/challenges/*', requireAuth);

export const FRIENDS_FOR_PRO_MONTH = 3;
export const PRO_DAYS_PER_FRIEND = 10;
export const PRO_DAYS_FOR_INVITED_FRIEND = 3;
const NUDGE_COOLDOWN_MS = 4 * 60 * 60 * 1000;

let cachedBotUsername: { tokenPrefix: string; username: string } | null = null;

export async function resolveBotUsername(env: AppBindings | undefined): Promise<string | null> {
  const explicit = env?.BOT_USERNAME?.trim().replace(/^@/, '');
  if (explicit) return explicit;
  const token = env?.BOT_TOKEN?.trim();
  if (!token) return null;
  const prefix = token.slice(0, 14);
  if (cachedBotUsername && cachedBotUsername.tokenPrefix === prefix) {
    return cachedBotUsername.username;
  }
  const fetchImpl = env?.TELEGRAM_FETCH ?? fetch;
  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${token}/getMe`, {
      method: 'GET',
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; result?: { username?: string } };
    const username = body?.result?.username?.trim();
    if (username) {
      cachedBotUsername = { tokenPrefix: prefix, username };
      return username;
    }
  } catch {
    // Non-fatal: link still falls back gracefully
  }
  return null;
}

function generateChallengeCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

function buildInviteUrl(botUsername: string | null, startParam: string): string | null {
  if (!botUsername) return null;
  return `https://t.me/${botUsername}?start=${encodeURIComponent(startParam)}`;
}

function computeProState(proUntil: string | null, nowMs: number) {
  if (!proUntil) return { is_pro: false, pro_until: null, pro_days_left: 0 };
  const expMs = Date.parse(proUntil);
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return { is_pro: false, pro_until: null, pro_days_left: 0 };
  }
  return {
    is_pro: true,
    pro_until: proUntil,
    pro_days_left: Math.max(1, Math.ceil((expMs - nowMs) / 86_400_000)),
  };
}

function toChallengeView(
  bundle: { challenge: D1Row; members: D1Row[] },
  currentUserId: string,
  todayDate: string,
  botUsername: string | null,
  nowMs: number,
): ChallengeView {
  const ch = bundle.challenge;
  const code = String(ch.code);
  const members: ChallengeMemberView[] = bundle.members.map((m) => {
    const memberUserId = String(m.user_id);
    const isMe = memberUserId === currentUserId;
    const doneToday = String(m.last_completed_date ?? '') === todayDate;
    const lastNudgedMs = m.last_nudged_at ? Date.parse(String(m.last_nudged_at)) : 0;
    const canNudge =
      !isMe &&
      !doneToday &&
      (!Number.isFinite(lastNudgedMs) || nowMs - lastNudgedMs >= NUDGE_COOLDOWN_MS);
    return {
      user_id: memberUserId,
      display_name: String(m.display_name),
      is_me: isMe,
      completed_days: Number(m.completed_days ?? 0),
      streak_days: Number(m.streak_days ?? 0),
      done_today: doneToday,
      can_nudge: canNudge,
      joined_at: String(m.joined_at),
    };
  });

  const me = members.find((m) => m.is_me);
  return {
    id: String(ch.id),
    code,
    title: String(ch.title),
    target_days: Number(ch.target_days ?? 21),
    unit: String(ch.unit ?? 'kun'),
    daily_target: Number(ch.daily_target ?? 1),
    start_date: String(ch.start_date),
    end_date: String(ch.end_date),
    status: String(ch.status) === 'completed' ? 'completed' : 'active',
    my_done_today: me?.done_today ?? false,
    my_completed_days: me?.completed_days ?? 0,
    my_streak_days: me?.streak_days ?? 0,
    members,
    invite_url: buildInviteUrl(botUsername, `chal_${code}`),
    created_at: String(ch.created_at),
  };
}

export async function buildGrowthSummary(
  db: D1Database,
  userId: string,
  env: AppBindings | undefined,
  now: Date = new Date(),
): Promise<GrowthSummaryResponse> {
  const nowIso = now.toISOString();
  const userRepo = createUserRepository(db);
  const growthRepo = createGrowthRepository(db);

  const [referralCode, referralCount, userRow, botUsername] = await Promise.all([
    userRepo.ensureReferralCode(userId, nowIso),
    growthRepo.countReferrals(userId),
    userRepo.findById(userId),
    resolveBotUsername(env),
  ]);

  const pro = computeProState(
    userRow?.pro_until ? String(userRow.pro_until) : null,
    now.getTime(),
  );

  return {
    referral_code: referralCode,
    referral_count: referralCount,
    friends_for_pro_month: FRIENDS_FOR_PRO_MONTH,
    pro_days_per_friend: PRO_DAYS_PER_FRIEND,
    is_pro: pro.is_pro,
    pro_until: pro.pro_until,
    pro_days_left: pro.pro_days_left,
    bot_username: botUsername,
    invite_url: buildInviteUrl(botUsername, `ref_${referralCode}`),
  };
}

export async function processReferralClaim(params: {
  db: D1Database;
  referredUserId: string;
  referredName: string;
  referralCode: string;
  env?: AppBindings;
  now?: Date;
}): Promise<{
  ok: true;
  claimed: boolean;
  proDaysAwarded: number;
  referrerTelegramId?: number;
  message: string;
} | {
  ok: false;
  status: 400 | 404;
  code: string;
  message: string;
}> {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const userRepo = createUserRepository(params.db);
  const growthRepo = createGrowthRepository(params.db);

  const referrer = await userRepo.findByReferralCode(params.referralCode);
  if (!referrer) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Taklif kodi topilmadi.' };
  }
  const referrerId = String(referrer.id);
  if (referrerId === params.referredUserId) {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'O‘z taklif kodingizni o‘zingiz ishlata olmaysiz.',
    };
  }

  const inserted = await growthRepo.recordReferralAtomic({
    id: crypto.randomUUID(),
    referrerUserId: referrerId,
    referredUserId: params.referredUserId,
    now: nowIso,
  });

  if (!inserted) {
    return {
      ok: true,
      claimed: false,
      proDaysAwarded: 0,
      message: 'Siz allaqachon taklif kodidan foydalangansiz.',
    };
  }

  await Promise.all([
    userRepo.extendProDays(referrerId, PRO_DAYS_PER_FRIEND, nowIso),
    userRepo.extendProDays(params.referredUserId, PRO_DAYS_FOR_INVITED_FRIEND, nowIso),
  ]);

  const referrerTgId = Number(referrer.telegram_id);
  const botToken = params.env?.BOT_TOKEN?.trim();
  if (botToken && Number.isSafeInteger(referrerTgId) && referrerTgId > 0) {
    const botApi = createWorkerTelegramApi(botToken, params.env?.TELEGRAM_FETCH ?? fetch);
    const totalCount = await growthRepo.countReferrals(referrerId);
    try {
      await botApi.sendMessage({
        chat_id: referrerTgId,
        text: [
          `🎉 Tabriklaymiz! Do‘stingiz ${params.referredName} sizning havolangiz orqali GOALY AI’ga qo‘shildi!`,
          '',
          `👑 Sizga +${PRO_DAYS_PER_FRIEND} kun GOALY PRO sovg‘a qilindi.`,
          `🤝 Jami taklif qilingan do‘stlar: ${totalCount} ta`,
        ].join('\n'),
      });
    } catch {
      // Non-fatal if user blocked bot
    }
  }

  return {
    ok: true,
    claimed: true,
    proDaysAwarded: PRO_DAYS_FOR_INVITED_FRIEND,
    referrerTelegramId: referrerTgId,
    message: `Tabriklaymiz! Sizga +${PRO_DAYS_FOR_INVITED_FRIEND} kun GOALY PRO sovg‘a qilindi!`,
  };
}

growthRoutes.get('/growth/summary', async (c) => {
  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const summary = await buildGrowthSummary(db, user.id, c.env);
  const response: ApiSuccessResponse<GrowthSummaryResponse> = { ok: true, data: summary };
  return c.json(response, 200);
});

growthRoutes.post('/growth/claim-referral', async (c) => {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = claimReferralSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Taklif kodi noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const result = await processReferralClaim({
    db,
    referredUserId: user.id,
    referredName: user.full_name || user.first_name,
    referralCode: parsed.data.code,
    env: c.env,
  });

  if (!result.ok) {
    return apiError(c, result.status, result.code, result.message);
  }

  const summary = await buildGrowthSummary(db, user.id, c.env);
  const response: ApiSuccessResponse<ClaimReferralResponse> = {
    ok: true,
    data: {
      claimed: result.claimed,
      pro_days_awarded: result.proDaysAwarded,
      message: result.message,
      summary,
    },
  };
  return c.json(response, 200);
});

growthRoutes.get('/challenges', async (c) => {
  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date();
  const todayDate = getLocalDate(now, user.timezone);

  const [bundles, botUsername] = await Promise.all([
    createChallengeRepository(db).listForUser(user.id),
    resolveBotUsername(c.env),
  ]);

  const items = bundles.map((b) =>
    toChallengeView(b, user.id, todayDate, botUsername, now.getTime()),
  );
  const response: ApiSuccessResponse<ListChallengesResponse> = {
    ok: true,
    data: { items, bot_username: botUsername },
  };
  return c.json(response, 200);
});

growthRoutes.post('/challenges', async (c) => {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = createChallengeSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Challenge ma’lumotlari noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date();
  const todayDate = getLocalDate(now, user.timezone);
  const endDate = addDays(todayDate, parsed.data.target_days - 1);
  const displayName = (user.full_name || user.first_name).trim().slice(0, 80);

  const [bundle, botUsername] = await Promise.all([
    createChallengeRepository(db).createWithCreator({
      id: crypto.randomUUID(),
      code: generateChallengeCode(),
      creatorUserId: user.id,
      creatorDisplayName: displayName,
      title: parsed.data.title,
      targetDays: parsed.data.target_days,
      unit: parsed.data.unit,
      dailyTarget: parsed.data.daily_target,
      startDate: todayDate,
      endDate,
      now: now.toISOString(),
    }),
    resolveBotUsername(c.env),
  ]);

  if (!bundle) {
    return apiError(c, 500, 'INTERNAL_SERVER_ERROR', 'Challenge yaratib bo‘lmadi.');
  }

  const response: ApiSuccessResponse<MutateChallengeResponse> = {
    ok: true,
    data: {
      challenge: toChallengeView(bundle, user.id, todayDate, botUsername, now.getTime()),
    },
  };
  return c.json(response, 201);
});

growthRoutes.post('/challenges/join', async (c) => {
  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = joinChallengeSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Challenge kodi noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const repo = createChallengeRepository(db);
  const ch = await repo.findByCode(parsed.data.code);
  if (!ch) {
    return apiError(c, 404, 'NOT_FOUND', 'Bunday kodli Challenge topilmadi.');
  }

  const now = new Date();
  const displayName = (user.full_name || user.first_name).trim().slice(0, 80);
  const joinRes = await repo.joinChallenge({
    challengeId: String(ch.id),
    userId: user.id,
    displayName,
    now: now.toISOString(),
  });

  if (joinRes.joined && String(ch.creator_user_id) !== user.id) {
    const botToken = c.env?.BOT_TOKEN?.trim();
    if (botToken) {
      const creator = await createUserRepository(db).findById(String(ch.creator_user_id));
      const creatorTgId = Number(creator?.telegram_id ?? 0);
      if (Number.isSafeInteger(creatorTgId) && creatorTgId > 0) {
        const botApi = createWorkerTelegramApi(botToken, c.env?.TELEGRAM_FETCH ?? fetch);
        try {
          await botApi.sendMessage({
            chat_id: creatorTgId,
            text: `🤝 ${displayName} sizning «${String(ch.title)}» challenge’ingizga qo‘shildi! Endi birga g‘alaba qozoning 🔥`,
          });
        } catch {
          // Non-fatal
        }
      }
    }
  }

  const [bundle, botUsername] = await Promise.all([
    repo.findByIdWithMembers(String(ch.id)),
    resolveBotUsername(c.env),
  ]);
  if (!bundle) return apiError(c, 404, 'NOT_FOUND', 'Challenge topilmadi.');

  const todayDate = getLocalDate(now, user.timezone);
  const response: ApiSuccessResponse<MutateChallengeResponse> = {
    ok: true,
    data: {
      challenge: toChallengeView(bundle, user.id, todayDate, botUsername, now.getTime()),
    },
  };
  return c.json(response, 200);
});

growthRoutes.post('/challenges/:id/check-in', async (c) => {
  const challengeId = c.req.param('id');
  if (!uuidSchema.safeParse(challengeId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'challenge_id noto‘g‘ri.');
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const now = new Date();
  const todayDate = getLocalDate(now, user.timezone);
  const yesterdayDate = addDays(todayDate, -1);

  const [bundle, botUsername] = await Promise.all([
    createChallengeRepository(db).checkInToday({
      challengeId,
      userId: user.id,
      todayDate,
      yesterdayDate,
    }),
    resolveBotUsername(c.env),
  ]);

  if (!bundle) {
    return apiError(c, 404, 'NOT_FOUND', 'Challenge topilmadi yoki siz a’zo emassiz.');
  }

  const response: ApiSuccessResponse<MutateChallengeResponse> = {
    ok: true,
    data: {
      challenge: toChallengeView(bundle, user.id, todayDate, botUsername, now.getTime()),
    },
  };
  return c.json(response, 200);
});

growthRoutes.post('/challenges/:id/nudge', async (c) => {
  const challengeId = c.req.param('id');
  if (!uuidSchema.safeParse(challengeId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'challenge_id noto‘g‘ri.');
  }

  const json = await parseJsonBody(c);
  if (!json.ok) return json.response;

  const parsed = nudgeChallengeSchema.safeParse(json.data);
  if (!parsed.success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'Do‘st ID noto‘g‘ri.', zodDetails(parsed.error));
  }

  const user = c.get('authUser');
  if (parsed.data.target_user_id === user.id) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'O‘zingizga eslatma yubora olmaysiz.');
  }

  const db = getD1Database(c.env);
  const repo = createChallengeRepository(db);
  const bundle = await repo.findByIdWithMembers(challengeId);
  if (!bundle) {
    return apiError(c, 404, 'NOT_FOUND', 'Challenge topilmadi.');
  }

  const me = bundle.members.find((m) => String(m.user_id) === user.id);
  const target = bundle.members.find((m) => String(m.user_id) === parsed.data.target_user_id);
  if (!me || !target) {
    return apiError(c, 404, 'NOT_FOUND', 'Ishtirokchi topilmadi.');
  }

  const now = new Date();
  const lastNudgedMs = target.last_nudged_at ? Date.parse(String(target.last_nudged_at)) : 0;
  if (Number.isFinite(lastNudgedMs) && now.getTime() - lastNudgedMs < NUDGE_COOLDOWN_MS) {
    return apiError(c, 429, 'RATE_LIMITED', 'Do‘stingizga yaqinda turtki yuborilgan. Biroz kuting.');
  }

  await repo.recordNudge({
    challengeId,
    targetUserId: parsed.data.target_user_id,
    now: now.toISOString(),
  });

  let delivered = false;
  const botToken = c.env?.BOT_TOKEN?.trim();
  if (botToken) {
    const targetUser = await createUserRepository(db).findById(parsed.data.target_user_id);
    const targetTgId = Number(targetUser?.telegram_id ?? 0);
    if (Number.isSafeInteger(targetTgId) && targetTgId > 0) {
      const botApi = createWorkerTelegramApi(botToken, c.env?.TELEGRAM_FETCH ?? fetch);
      const senderName = (user.full_name || user.first_name).trim();
      try {
        await botApi.sendMessage({
          chat_id: targetTgId,
          text: `👋 ${senderName} sizni «${String(bundle.challenge.title)}» challenge’ida turtib qo‘ydi!\n\nBugungi qadamni bajaring va seriyani uzib qo‘ymang 🔥`,
        });
        delivered = true;
      } catch {
        delivered = false;
      }
    }
  }

  const response: ApiSuccessResponse<NudgeChallengeResponse> = {
    ok: true,
    data: {
      sent: true,
      delivered_via_telegram: delivered,
      message: delivered
        ? `${String(target.display_name)}ga Telegramda turtki yuborildi 👋`
        : `${String(target.display_name)} uchun turtki qayd etildi 👋`,
    },
  };
  return c.json(response, 200);
});

growthRoutes.delete('/challenges/:id', async (c) => {
  const challengeId = c.req.param('id');
  if (!uuidSchema.safeParse(challengeId).success) {
    return apiError(c, 400, 'VALIDATION_ERROR', 'challenge_id noto‘g‘ri.');
  }

  const user = c.get('authUser');
  const db = getD1Database(c.env);
  const left = await createChallengeRepository(db).leaveChallenge(challengeId, user.id);
  if (!left) {
    return apiError(c, 404, 'NOT_FOUND', 'Challenge topilmadi.');
  }

  const response: ApiSuccessResponse<LeaveChallengeResponse> = {
    ok: true,
    data: { id: challengeId, left: true },
  };
  return c.json(response, 200);
});
