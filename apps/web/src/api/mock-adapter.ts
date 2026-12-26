import type {
  ChallengeView,
  CreateGoalInput,
  CheckIn,
  DiaryEntry,
  DiaryMood,
  DiaryStatsSummary,
  GoalSummary,
  Milestone,
  TodayTaskItem,
  UserPublic,
} from '@goaly/shared';
import type { EndpointInput, EndpointName, EndpointResult, EndpointTransport } from './contracts.js';
import { createEndpointClientError } from './errors.js';

export interface MockAdapterOptions {
  failEndpoint?: EndpointName;
  preset?: 'minimal' | 'showcase';
}

const SYNTHETIC_USER: UserPublic = {
  id: '00000000-0000-4000-8000-000000000001',
  telegram_id: 900000001,
  first_name: 'Demo User',
  full_name: 'Abbos Akbaraliyev',
  age: 24,
  gender: 'male',
  weight_kg: 74,
  onboarding_completed: true,
  has_diary_pin: false,
  referral_code: 'GOADEMO1',
  pro_until: null,
  is_pro: false,
  username: 'goaly_demo',
  language_code: 'uz',
  timezone: 'Asia/Tashkent',
  reminder_enabled: true,
  reminder_time_local: '09:00',
  weekly_summary_enabled: true,
  weekly_summary_weekday: 7,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const MINIMAL_USER: UserPublic = {
  ...SYNTHETIC_USER,
  language_code: 'en',
};

const SYNTHETIC_GOAL: GoalSummary = {
  id: '00000000-0000-4000-8000-000000000101',
  user_id: SYNTHETIC_USER.id,
  title: 'Read 12 books',
  description: 'A synthetic demo goal.',
  goal_type: 'reading',
  metric_mode: 'cumulative',
  metric_direction: 'increase',
  status: 'active',
  priority: 'medium',
  unit: 'pages',
  start_value: 0,
  target_value: 1200,
  current_value: 420,
  start_date: '2026-01-01',
  deadline_date: '2026-12-31',
  planning_mode: 'rule-based',
  planning_config: {},
  completed_at: null,
  deleted_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  progress_percent: 35,
  pace_status: 'on_track',
  days_remaining: 7,
  active_task_count: 1,
};

const SHOWCASE_GOALS: GoalSummary[] = [
  {
    id: '00000000-0000-4000-8000-000000000106',
    user_id: SYNTHETIC_USER.id,
    title: 'Kuniga 2 litr suv ichish',
    description: 'Har stakan bilan suv idishi jonli to‘lib boradi.',
    goal_type: 'custom',
    metric_mode: 'cumulative',
    metric_direction: 'increase',
    status: 'active',
    priority: 'high',
    unit: 'ml',
    start_value: 0,
    target_value: 2000,
    current_value: 1250,
    start_date: '2026-12-01',
    deadline_date: '2026-12-31',
    planning_mode: 'rule-based',
    planning_config: {
      horizon: 'daily',
      template_id: 'water-2l',
      visual_theme: 'water',
      quick_step: 250,
    },
    completed_at: null,
    deleted_at: null,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-25T00:00:00.000Z',
    progress_percent: 63,
    pace_status: 'on_track',
    days_remaining: 7,
    active_task_count: 1,
  },
  {
    id: '00000000-0000-4000-8000-000000000107',
    user_id: SYNTHETIC_USER.id,
    title: '5 vaqt Namozni vaqtida o‘qish',
    description: 'Navbatdagi namoz vaqti va 5 mahal tezkor belgilash.',
    goal_type: 'custom',
    metric_mode: 'cumulative',
    metric_direction: 'increase',
    status: 'active',
    priority: 'high',
    unit: 'mahal',
    start_value: 0,
    target_value: 150,
    current_value: 112,
    start_date: '2026-12-01',
    deadline_date: '2026-12-31',
    planning_mode: 'rule-based',
    planning_config: {
      horizon: 'daily',
      template_id: 'namaz-5',
      visual_theme: 'prayer',
      quick_step: 1,
      prayer_city: 'Toshkent',
    },
    completed_at: null,
    deleted_at: null,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-25T00:00:00.000Z',
    progress_percent: 75,
    pace_status: 'ahead',
    days_remaining: 7,
    active_task_count: 1,
  },
  {
    ...SYNTHETIC_GOAL,
    title: '12 ta kitob o‘qish',
    description: 'Har kuni kamida 20 sahifa mutolaa qilib yillik rejani bajarish.',
    unit: 'sahifa',
    current_value: 744,
    target_value: 1200,
    planning_config: {
      horizon: 'yearly',
      template_id: 'books-12-year',
      visual_theme: 'book',
      quick_step: 20,
    },
    progress_percent: 62,
    pace_status: 'on_track',
    days_remaining: 7,
    priority: 'high',
    active_task_count: 1,
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    user_id: SYNTHETIC_USER.id,
    title: 'Favqulodda jamg‘arma fondi',
    description: 'Har hafta muntazam jamg‘arib boriladigan moliyaviy zaxira.',
    goal_type: 'savings',
    metric_mode: 'cumulative',
    metric_direction: 'increase',
    status: 'active',
    priority: 'high',
    unit: 'mln so‘m',
    start_value: 0,
    target_value: 20,
    current_value: 11.4,
    start_date: '2026-06-01',
    deadline_date: '2027-03-31',
    planning_mode: 'rule-based',
    planning_config: {
      horizon: 'monthly',
      selected_months: [1, 2, 3],
      template_id: 'emergency-fund',
      visual_theme: 'savings',
      quick_step: 0.5,
    },
    completed_at: null,
    deleted_at: null,
    created_at: '2026-06-01T00:00:00.000Z',
    updated_at: '2026-12-24T00:00:00.000Z',
    progress_percent: 57,
    pace_status: 'on_track',
    days_remaining: 96,
    active_task_count: 0,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    user_id: SYNTHETIC_USER.id,
    title: 'Ingliz tilini B2 darajaga olib chiqish',
    description: 'Kunlik speaking mashqi va lug‘at takrorlash rejasi.',
    goal_type: 'language',
    metric_mode: 'cumulative',
    metric_direction: 'increase',
    status: 'active',
    priority: 'high',
    unit: 'dars',
    start_value: 0,
    target_value: 60,
    current_value: 48,
    start_date: '2026-09-01',
    deadline_date: '2027-02-15',
    planning_mode: 'rule-based',
    planning_config: {
      horizon: 'weekly',
      template_id: 'ielts-7',
      visual_theme: 'language',
      quick_step: 1,
    },
    completed_at: null,
    deleted_at: null,
    created_at: '2026-09-01T00:00:00.000Z',
    updated_at: '2026-12-24T00:00:00.000Z',
    progress_percent: 80,
    pace_status: 'ahead',
    days_remaining: 52,
    active_task_count: 1,
  },
  {
    id: '00000000-0000-4000-8000-000000000105',
    user_id: SYNTHETIC_USER.id,
    title: 'Shaxsiy uy sotib olish',
    description: 'Oliy maqsad — 500 mln so‘m shaxsiy kapital jamg‘arish.',
    goal_type: 'savings',
    metric_mode: 'cumulative',
    metric_direction: 'increase',
    status: 'active',
    priority: 'high',
    unit: 'mln so‘m',
    start_value: 0,
    target_value: 500,
    current_value: 165,
    start_date: '2026-01-01',
    deadline_date: '2029-01-01',
    planning_mode: 'rule-based',
    planning_config: {
      horizon: 'ultimate',
      template_id: 'save-house',
      visual_theme: 'vision',
      quick_step: 10,
    },
    completed_at: null,
    deleted_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-12-24T00:00:00.000Z',
    progress_percent: 33,
    pace_status: 'on_track',
    days_remaining: 730,
    active_task_count: 1,
  },
];

const SHOWCASE_DATE = '2026-12-25';
const MINIMAL_DATE = '2026-12-24';

const MINIMAL_TASKS: TodayTaskItem[] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    goal_id: SYNTHETIC_GOAL.id,
    goal_title: SYNTHETIC_GOAL.title,
    title: 'Read 20 pages',
    recurrence_type: 'daily',
    progress_mode: 'cumulative',
    target_amount: 20,
    unit: 'pages',
    due_date: null,
    is_overdue: false,
    today_check_ins: [],
    today_total_delta: 0,
  },
];

const SHOWCASE_TASKS: TodayTaskItem[] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    goal_id: '00000000-0000-4000-8000-000000000101',
    goal_title: '12 ta kitob o‘qish',
    title: '20 sahifa kitob o‘qish',
    recurrence_type: 'daily',
    progress_mode: 'cumulative',
    target_amount: 20,
    unit: 'sahifa',
    due_date: null,
    is_overdue: false,
    today_check_ins: [],
    today_total_delta: 0,
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    goal_id: '00000000-0000-4000-8000-000000000102',
    goal_title: 'Ingliz tilini B2 darajaga olib chiqish',
    title: '1 ta speaking mashg‘uloti',
    recurrence_type: 'daily',
    progress_mode: 'cumulative',
    target_amount: 1,
    unit: 'dars',
    due_date: null,
    is_overdue: false,
    today_check_ins: [],
    today_total_delta: 0,
  },
  {
    id: '00000000-0000-4000-8000-000000000203',
    goal_id: '00000000-0000-4000-8000-000000000103',
    goal_title: 'Oylik 60 km yugurish',
    title: '5 km ertalabki yugurish',
    recurrence_type: 'daily',
    progress_mode: 'cumulative',
    target_amount: 5,
    unit: 'km',
    due_date: null,
    is_overdue: false,
    today_check_ins: [],
    today_total_delta: 0,
  },
  {
    id: '00000000-0000-4000-8000-000000000204',
    goal_id: '00000000-0000-4000-8000-000000000105',
    goal_title: 'GOALY MVP ishga tushirish',
    title: 'Kunlik fokus sessiyasi (90 daqiqa)',
    recurrence_type: 'daily',
    progress_mode: 'habit',
    target_amount: null,
    unit: null,
    due_date: null,
    is_overdue: false,
    today_check_ins: [],
    today_total_delta: 0,
  },
];

const SHOWCASE_INITIAL_CHECK_INS: CheckIn[] = [
  {
    id: '00000000-0000-4000-8000-000000000901',
    user_id: SYNTHETIC_USER.id,
    goal_id: '00000000-0000-4000-8000-000000000102',
    task_id: '00000000-0000-4000-8000-000000000202',
    task_title_snapshot: '1 ta speaking mashg‘uloti',
    entry_type: 'cumulative',
    occurred_on: SHOWCASE_DATE,
    status: 'done',
    value_delta: 1,
    recorded_value: null,
    note: 'IELTS Part 2 mavzusi',
    idempotency_key: '00000000-0000-4000-8000-000000000951',
    voided_at: null,
    created_at: '2026-12-25T05:30:00.000Z',
    updated_at: '2026-12-25T05:30:00.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000902',
    user_id: SYNTHETIC_USER.id,
    goal_id: '00000000-0000-4000-8000-000000000103',
    task_id: '00000000-0000-4000-8000-000000000203',
    task_title_snapshot: '5 km ertalabki yugurish',
    entry_type: 'cumulative',
    occurred_on: SHOWCASE_DATE,
    status: 'done',
    value_delta: 5,
    recorded_value: null,
    note: 'Ertalab bog‘da yugurish',
    idempotency_key: '00000000-0000-4000-8000-000000000952',
    voided_at: null,
    created_at: '2026-12-25T03:45:00.000Z',
    updated_at: '2026-12-25T03:45:00.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000903',
    user_id: SYNTHETIC_USER.id,
    goal_id: '00000000-0000-4000-8000-000000000101',
    task_id: '00000000-0000-4000-8000-000000000201',
    task_title_snapshot: '20 sahifa kitob o‘qish',
    entry_type: 'cumulative',
    occurred_on: SHOWCASE_DATE,
    status: 'partial',
    value_delta: 12,
    recorded_value: null,
    note: 'Ertalab 12 sahifa o‘qildi',
    idempotency_key: '00000000-0000-4000-8000-000000000953',
    voided_at: null,
    created_at: '2026-12-25T04:15:00.000Z',
    updated_at: '2026-12-25T04:15:00.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000904',
    user_id: SYNTHETIC_USER.id,
    goal_id: '00000000-0000-4000-8000-000000000106',
    task_id: null,
    task_title_snapshot: null,
    entry_type: 'cumulative',
    occurred_on: SHOWCASE_DATE,
    status: 'done',
    value_delta: 1250,
    recorded_value: null,
    note: null,
    idempotency_key: '00000000-0000-4000-8000-000000000954',
    voided_at: null,
    created_at: '2026-12-25T06:00:00.000Z',
    updated_at: '2026-12-25T06:00:00.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000905',
    user_id: SYNTHETIC_USER.id,
    goal_id: '00000000-0000-4000-8000-000000000107',
    task_id: null,
    task_title_snapshot: null,
    entry_type: 'cumulative',
    occurred_on: SHOWCASE_DATE,
    status: 'done',
    value_delta: 1,
    recorded_value: null,
    note: 'Bomdod namozi',
    idempotency_key: '00000000-0000-4000-8000-000000000955',
    voided_at: null,
    created_at: '2026-12-25T01:30:00.000Z',
    updated_at: '2026-12-25T01:30:00.000Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000906',
    user_id: SYNTHETIC_USER.id,
    goal_id: '00000000-0000-4000-8000-000000000107',
    task_id: null,
    task_title_snapshot: null,
    entry_type: 'cumulative',
    occurred_on: SHOWCASE_DATE,
    status: 'done',
    value_delta: 1,
    recorded_value: null,
    note: 'Peshin namozi',
    idempotency_key: '00000000-0000-4000-8000-000000000956',
    voided_at: null,
    created_at: '2026-12-25T08:00:00.000Z',
    updated_at: '2026-12-25T08:00:00.000Z',
  },
];

const SYNTHETIC_MILESTONE: Milestone = {
  id: '00000000-0000-4000-8000-000000000111',
  user_id: SYNTHETIC_USER.id,
  goal_id: SYNTHETIC_GOAL.id,
  title: 'Birinchi 5 ta kitob',
  sort_order: 0,
  target_value: 500,
  target_date: '2026-06-30',
  status: 'pending',
  completed_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const SHOWCASE_MILESTONES: Record<string, Milestone[]> = {
  '00000000-0000-4000-8000-000000000101': [
    { ...SYNTHETIC_MILESTONE, status: 'completed', completed_at: '2026-06-18T10:00:00.000Z' },
    {
      ...SYNTHETIC_MILESTONE,
      id: '00000000-0000-4000-8000-000000000112',
      title: '10 ta kitob marrasi',
      sort_order: 1,
      target_value: 1000,
      target_date: '2026-11-30',
      status: 'pending',
    },
  ],
  '00000000-0000-4000-8000-000000000102': [
    {
      ...SYNTHETIC_MILESTONE,
      id: '00000000-0000-4000-8000-000000000113',
      goal_id: '00000000-0000-4000-8000-000000000102',
      title: 'B1 yakuniy sinov',
      sort_order: 0,
      target_value: 30,
      target_date: '2026-11-15',
      status: 'completed',
      completed_at: '2026-11-12T12:00:00.000Z',
    },
    {
      ...SYNTHETIC_MILESTONE,
      id: '00000000-0000-4000-8000-000000000114',
      goal_id: '00000000-0000-4000-8000-000000000102',
      title: 'B2 mock imtihon',
      sort_order: 1,
      target_value: 60,
      target_date: '2027-02-10',
      status: 'pending',
    },
  ],
};

function isTaskCompleted(task: TodayTaskItem, checkIns: readonly CheckIn[]): { completed: boolean; totalDelta: number } {
  const totalDelta = checkIns.reduce((sum, item) => sum + (item.value_delta ?? 0), 0);
  const hasAction = checkIns.some((item) => item.status === 'done' || item.status === 'partial');
  const completed =
    hasAction &&
    (task.progress_mode !== 'cumulative' ||
      task.target_amount === null ||
      totalDelta >= task.target_amount);
  return { completed, totalDelta };
}

export function createMockAdapter(options: MockAdapterOptions = {}): EndpointTransport {
  const showcase = options.preset === 'showcase';
  const todayDate = showcase ? SHOWCASE_DATE : MINIMAL_DATE;
  let currentUser: UserPublic = { ...(showcase ? SYNTHETIC_USER : MINIMAL_USER) };
  let goals: GoalSummary[] = (showcase ? SHOWCASE_GOALS : [SYNTHETIC_GOAL]).map((item) => ({ ...item }));
  const baseTasks: TodayTaskItem[] = (showcase ? SHOWCASE_TASKS : MINIMAL_TASKS).map((item) => ({ ...item }));
  let todayCheckIns: CheckIn[] = showcase ? SHOWCASE_INITIAL_CHECK_INS.map((item) => ({ ...item })) : [];
  let diaryEntries: DiaryEntry[] = showcase
    ? [
        {
          id: '00000000-0000-4000-8000-000000000701',
          user_id: SYNTHETIC_USER.id,
          entry_date: SHOWCASE_DATE,
          title: 'Sokin tong va yangi g‘oyalar',
          content:
            'Bugun erta uyg‘onib 20 sahifa kitob o‘qidim va rejalarimni tartibga soldim. O‘zimni juda yengil va diqqatli his qilyapman. Kichik qadamlar haqiqatan ham katta kuch berar ekan.',
          mood: 'great',
          gratitude: 'Sog‘lig‘im, oilam va bugungi tinch tong uchun cheksiz shukur.',
          tags: ['O‘qish', 'Ilhom', 'Oila'],
          paper_style: 'lined',
          is_favorite: true,
          created_at: '2026-12-25T05:30:00.000Z',
          updated_at: '2026-12-25T05:30:00.000Z',
        },
        {
          id: '00000000-0000-4000-8000-000000000702',
          user_id: SYNTHETIC_USER.id,
          entry_date: '2026-12-24',
          title: 'Kechki sayr va minnatdorchilik',
          content:
            'Ishdan keyin toza havoda 40 daqiqa yurdim. Charchoq butunlay tarqalib ketdi, ertangi kun uchun aniq 3 ta asosiy vazifamni belgilab oldim.',
          mood: 'calm',
          gratitude: 'Yaqin do‘stim bilan samimiy suhbat uchun rahmat.',
          tags: ['Sog‘liq', 'Do‘stlar'],
          paper_style: 'dotted',
          is_favorite: false,
          created_at: '2026-12-24T17:10:00.000Z',
          updated_at: '2026-12-24T17:10:00.000Z',
        },
      ]
    : [];
  let diaryPin: string | null = null;
  let referralCount = showcase ? 2 : 0;
  let proDaysLeft = 0;
  let challenges: ChallengeView[] = showcase
    ? [
        {
          id: '00000000-0000-4000-8000-000000000801',
          code: 'SUV30K',
          title: '30 kun 2 litr suv ichish',
          target_days: 30,
          unit: 'kun',
          daily_target: 1,
          start_date: '2026-12-10',
          end_date: '2027-01-08',
          status: 'active',
          my_done_today: false,
          my_completed_days: 12,
          my_streak_days: 6,
          invite_url: 'https://t.me/GoalyAIBot?start=chal_SUV30K',
          created_at: '2026-12-10T05:00:00.000Z',
          members: [
            {
              user_id: SYNTHETIC_USER.id,
              display_name: 'Abbos Akbaraliyev',
              is_me: true,
              completed_days: 12,
              streak_days: 6,
              done_today: false,
              can_nudge: false,
              joined_at: '2026-12-10T05:00:00.000Z',
            },
            {
              user_id: '00000000-0000-4000-8000-000000000099',
              display_name: 'Sardor',
              is_me: false,
              completed_days: 11,
              streak_days: 5,
              done_today: false,
              can_nudge: true,
              joined_at: '2026-12-10T06:00:00.000Z',
            },
            {
              user_id: '00000000-0000-4000-8000-000000000098',
              display_name: 'Madina',
              is_me: false,
              completed_days: 14,
              streak_days: 9,
              done_today: true,
              can_nudge: false,
              joined_at: '2026-12-10T07:00:00.000Z',
            },
          ],
        },
      ]
    : [];
  let nextId = 300;
  const now = '2026-01-01T00:00:00.000Z';

  function computeMockDiaryStats(): DiaryStatsSummary {
    const sortedDates = [...new Set(diaryEntries.map((e) => e.entry_date))].sort().reverse();
    let streak = 0;
    if (sortedDates.length > 0) {
      streak = 1;
      for (let i = 1; i < sortedDates.length; i += 1) {
        const prev = Date.parse(`${sortedDates[i - 1]}T00:00:00Z`);
        const curr = Date.parse(`${sortedDates[i]}T00:00:00Z`);
        if (Math.round((prev - curr) / 86_400_000) === 1) streak += 1;
        else break;
      }
    }
    const counts = new Map<DiaryMood, number>();
    let favoriteCount = 0;
    for (const e of diaryEntries) {
      if (e.is_favorite) favoriteCount += 1;
      counts.set(e.mood, (counts.get(e.mood) ?? 0) + 1);
    }
    let topMood: DiaryMood | null = null;
    let best = 0;
    for (const [m, c] of counts.entries()) {
      if (c > best) {
        topMood = m;
        best = c;
      }
    }
    return {
      total_entries: diaryEntries.length,
      current_streak_days: streak,
      favorite_count: favoriteCount,
      top_mood: topMood,
    };
  }

  function enrichGoalWithToday(goal: GoalSummary): GoalSummary {
    const isDaily = goal.planning_config?.horizon === 'daily';
    const dayChecks = todayCheckIns.filter(
      (ci) =>
        ci.goal_id === goal.id &&
        ci.occurred_on === todayDate &&
        ci.voided_at === null &&
        (ci.status === 'done' || ci.status === 'partial'),
    );
    const todayValue =
      goal.metric_mode === 'habit'
        ? dayChecks.length > 0
          ? 1
          : 0
        : Math.round(dayChecks.reduce((sum, ci) => sum + Number(ci.value_delta ?? 0), 0) * 100) /
          100;
    const todayTarget = isDaily
      ? (goal.planning_config?.daily_target ??
        (goal.metric_mode === 'habit'
          ? 1
          : goal.planning_config?.template_id === 'namaz-5'
            ? 5
            : goal.target_value))
      : null;
    const todayPct =
      todayTarget !== null && todayTarget > 0
        ? Math.min(100, Math.round((todayValue / todayTarget) * 10000) / 100)
        : 0;
    const todayNotes = dayChecks
      .map((ci) => ci.note?.trim() ?? '')
      .filter((note) => note.length > 0);
    return {
      ...goal,
      today_date: todayDate,
      today_value: todayValue,
      today_target: todayTarget,
      today_progress_percent: todayPct,
      today_completed: todayTarget !== null && todayTarget > 0 ? todayValue >= todayTarget : todayValue > 0,
      today_check_in_notes: todayNotes,
    };
  }

  return {
    async call<Name extends EndpointName>(
      name: Name,
      input: EndpointInput<Name>,
    ): Promise<EndpointResult<Name>> {
      if (options.failEndpoint === name) {
        throw createEndpointClientError('endpoint', `Synthetic ${name} failure.`, {
          type: 'ENDPOINT_ERROR',
          code: 'MOCK_ERROR',
          parameters: { code: 'MOCK_ERROR' },
        });
      }

      if (name === 'listGoals') {
        const query = input as EndpointInput<'listGoals'>;
        const filtered = query.status ? goals.filter((goal) => goal.status === query.status) : goals;
        return {
          items: filtered.slice(0, Number(query.limit ?? 20)).map(enrichGoalWithToday),
          next_cursor: null,
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'createGoal') {
        const data = input as CreateGoalInput;
        const id = `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`;
        const goal = {
          id,
          user_id: currentUser.id,
          title: data.title,
          description: data.description ?? null,
          goal_type: data.goal_type,
          metric_mode: data.metric_mode,
          metric_direction: data.metric_direction,
          status: 'active' as const,
          priority: data.priority ?? 'medium',
          unit: data.unit,
          start_value: data.start_value,
          target_value: data.target_value,
          current_value: data.start_value,
          start_date: data.start_date,
          deadline_date: data.deadline_date,
          planning_mode: data.planning_mode ?? 'rule-based',
          planning_config: data.planning_config ?? {},
          completed_at: null,
          deleted_at: null,
          created_at: now,
          updated_at: now,
        };
        const deadlineMs = Date.parse(`${data.deadline_date}T00:00:00.000Z`);
        const todayMs = Date.parse(`${todayDate}T00:00:00.000Z`);
        const daysRemaining = Number.isFinite(deadlineMs)
          ? Math.max(0, Math.round((deadlineMs - todayMs) / 86_400_000))
          : 0;
        const summary: GoalSummary = {
          ...goal,
          progress_percent: 0,
          pace_status: 'on_track',
          days_remaining: daysRemaining,
          active_task_count: data.custom_plan?.tasks?.length ?? 0,
        };
        goals = [summary, ...goals];
        const createdTasks = (data.custom_plan?.tasks ?? []).map((t, idx) => {
          const taskId = `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`;
          baseTasks.push({
            id: taskId,
            goal_id: goal.id,
            goal_title: goal.title,
            title: t.title,
            recurrence_type: t.recurrence_type,
            progress_mode: t.progress_mode,
            target_amount: t.target_amount ?? null,
            unit: t.unit ?? goal.unit,
            due_date: t.due_date ?? null,
            is_overdue: false,
            today_check_ins: [],
            today_total_delta: 0,
          });
          return {
            id: taskId,
            user_id: currentUser.id,
            goal_id: goal.id,
            milestone_id: null,
            title: t.title,
            recurrence_type: t.recurrence_type,
            scheduled_weekdays: t.scheduled_weekdays ?? null,
            weekly_target_count: t.weekly_target_count ?? null,
            due_date: t.due_date ?? null,
            target_amount: t.target_amount ?? null,
            unit: t.unit ?? goal.unit,
            progress_mode: t.progress_mode,
            status: 'active' as const,
            sort_order: idx,
            deleted_at: null,
            created_at: now,
            updated_at: now,
          };
        });
        const createdMilestones = (data.custom_plan?.milestones ?? []).map((m, idx) => ({
          id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
          user_id: currentUser.id,
          goal_id: goal.id,
          title: m.title,
          sort_order: idx,
          target_value: m.target_value ?? null,
          target_date: m.target_date ?? null,
          status: 'pending' as const,
          completed_at: null,
          created_at: now,
          updated_at: now,
        }));
        return {
          goal,
          milestones: createdMilestones,
          tasks: createdTasks,
          notices: data.custom_plan?.notices ?? [],
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'getGoal') {
        const { goal_id } = input as EndpointInput<'getGoal'>;
        const goal = goals.find((item) => item.id === goal_id);
        if (!goal) {
          throw createEndpointClientError('endpoint', 'Maqsad topilmadi', {
            type: 'ENDPOINT_ERROR',
            code: 'NOT_FOUND',
          });
        }
        const milestones = showcase
          ? (SHOWCASE_MILESTONES[goal.id] ?? [])
          : goal.id === SYNTHETIC_GOAL.id
            ? [SYNTHETIC_MILESTONE]
            : [];
        return {
          goal,
          milestones,
          tasks: [],
          recent_check_ins: todayCheckIns.filter((item) => item.goal_id === goal.id).slice(-50).reverse(),
          metrics: {
            progress_percent: goal.progress_percent,
            pace_status: goal.pace_status,
            days_remaining: goal.days_remaining,
            required_daily_rate: null,
            current_daily_rate: null,
            streak_days: showcase ? 5 : 0,
          },
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'getTodayTasks') {
        const query = input as EndpointInput<'getTodayTasks'>;
        const date = query.date ?? todayDate;
        const activeGoalIds = new Set(goals.filter((goal) => goal.status === 'active').map((goal) => goal.id));
        const visibleTasks = baseTasks.filter((task) => activeGoalIds.has(task.goal_id));
        let completedCount = 0;
        const items = visibleTasks.map((task) => {
          const checkIns = todayCheckIns.filter((item) => item.task_id === task.id && item.occurred_on === date);
          const { completed, totalDelta } = isTaskCompleted(task, checkIns);
          if (completed) completedCount += 1;
          return {
            ...task,
            today_check_ins: checkIns,
            today_total_delta: totalDelta,
          };
        });
        return {
          date,
          timezone: currentUser.timezone,
          summary: {
            total: items.length,
            completed: completedCount,
            remaining: Math.max(0, items.length - completedCount),
          },
          items,
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'createCheckIn') {
        const data = input as EndpointInput<'createCheckIn'>;
        const goal = goals.find((item) => item.id === data.goal_id);
        if (!goal) {
          throw createEndpointClientError('endpoint', 'Maqsad topilmadi', {
            type: 'ENDPOINT_ERROR',
            code: 'NOT_FOUND',
          });
        }
        const taskId = data.task_id ?? null;
        const task = taskId ? baseTasks.find((item) => item.id === taskId) : undefined;
        if (taskId && !task) {
          throw createEndpointClientError('endpoint', 'Vazifa topilmadi', {
            type: 'ENDPOINT_ERROR',
            code: 'NOT_FOUND',
          });
        }
        if (task && task.goal_id !== goal.id) {
          throw createEndpointClientError('endpoint', 'Vazifa topilmadi', {
            type: 'ENDPOINT_ERROR',
            code: 'NOT_FOUND',
          });
        }
        const previous = todayCheckIns.find((item) => item.idempotency_key === data.idempotency_key);
        if (previous) {
          return {
            check_in: previous,
            goal_progress: {
              goal_id: goal.id,
              current_value: goal.current_value,
              target_value: goal.target_value,
              progress_percent: goal.progress_percent,
              pace_status: goal.pace_status,
              goal_completed: goal.current_value >= goal.target_value,
            },
            idempotent_replay: true,
          } as unknown as EndpointResult<Name>;
        }
        const checkIn: CheckIn = {
          id: `00000000-0000-4000-8000-${String(nextId++).padStart(12, '0')}`,
          user_id: currentUser.id,
          goal_id: goal.id,
          task_id: taskId,
          task_title_snapshot: task?.title ?? null,
          entry_type: task?.progress_mode ?? goal.metric_mode,
          occurred_on: data.occurred_on,
          status: data.status,
          value_delta: data.value_delta ?? null,
          recorded_value: data.recorded_value ?? null,
          note: data.note ?? null,
          idempotency_key: data.idempotency_key,
          voided_at: null,
          created_at: now,
          updated_at: now,
        };
        todayCheckIns = [...todayCheckIns, checkIn];
        const increment =
          checkIn.entry_type === 'habit' && checkIn.status !== 'skipped'
            ? 1
            : (checkIn.value_delta ?? 0);
        const currentValue = checkIn.recorded_value ?? goal.current_value + increment;
        const progressPercent = Math.min(100, Math.round((currentValue / Math.max(1, goal.target_value)) * 100));
        goals = goals.map((item) =>
          item.id === goal.id
            ? { ...item, current_value: currentValue, progress_percent: progressPercent, updated_at: now }
            : item,
        );
        return {
          check_in: checkIn,
          goal_progress: {
            goal_id: goal.id,
            current_value: currentValue,
            target_value: goal.target_value,
            progress_percent: progressPercent,
            pace_status: goal.pace_status,
            goal_completed: currentValue >= goal.target_value,
          },
          idempotent_replay: false,
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'getStats') {
        const query = input as EndpointInput<'getStats'>;
        const days = query.range === '7d' ? 7 : query.range === '90d' ? 90 : 30;
        const finalDate = new Date(`${todayDate}T00:00:00.000Z`);
        const dailySeries = Array.from({ length: days }, (_, index) => {
          const date = new Date(finalDate);
          date.setUTCDate(finalDate.getUTCDate() - (days - index - 1));
          const dateLabel = date.toISOString().slice(0, 10);
          const dayIndex = Math.floor(date.getTime() / 86_400_000);
          const checkIns = todayCheckIns.filter((item) => item.occurred_on === dateLabel);
          if (checkIns.length > 0) {
            return {
              date: dateLabel,
              completed_tasks: checkIns.filter((item) => item.status === 'done').length,
              partial_tasks: checkIns.filter((item) => item.status === 'partial').length,
              skipped_tasks: checkIns.filter((item) => item.status === 'skipped').length,
            };
          }
          if (showcase) {
            const pattern = [
              { completed_tasks: 3, partial_tasks: 1, skipped_tasks: 0 },
              { completed_tasks: 4, partial_tasks: 0, skipped_tasks: 0 },
              { completed_tasks: 2, partial_tasks: 1, skipped_tasks: 1 },
              { completed_tasks: 3, partial_tasks: 0, skipped_tasks: 0 },
              { completed_tasks: 4, partial_tasks: 0, skipped_tasks: 0 },
              { completed_tasks: 0, partial_tasks: 1, skipped_tasks: 1 },
              { completed_tasks: 3, partial_tasks: 1, skipped_tasks: 0 },
            ];
            const slot = pattern[((dayIndex % pattern.length) + pattern.length) % pattern.length]!;
            return { date: dateLabel, ...slot };
          }
          const seeded =
            dateLabel === todayDate
              ? { completed_tasks: 0, partial_tasks: 0, skipped_tasks: 0 }
              : {
                  completed_tasks: dayIndex % 6 === 0 ? 1 : 0,
                  partial_tasks: dayIndex % 9 === 0 ? 1 : 0,
                  skipped_tasks: dayIndex % 11 === 0 ? 1 : 0,
                };
          return { date: dateLabel, ...seeded };
        });

        const activeGoalIds = new Set(goals.filter((goal) => goal.status === 'active').map((goal) => goal.id));
        const visibleTasks = baseTasks.filter((task) => activeGoalIds.has(task.goal_id));
        let todayCompleted = 0;
        for (const task of visibleTasks) {
          const checkIns = todayCheckIns.filter((item) => item.task_id === task.id && item.occurred_on === todayDate);
          if (isTaskCompleted(task, checkIns).completed) todayCompleted += 1;
        }
        const todayTotal = visibleTasks.length;

        return {
          timezone: currentUser.timezone,
          active_goals_count: goals.filter((item) => item.status === 'active').length,
          completed_goals_count: goals.filter((item) => item.status === 'completed').length + (showcase ? 2 : 0),
          today: {
            completed: todayCompleted,
            total: todayTotal,
            completion_rate: todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 100) : 0,
          },
          streak: showcase
            ? { current_days: 6, longest_days: 14, done_days: 22, partial_days: 5 }
            : { current_days: 3, longest_days: 5, done_days: 5, partial_days: 1 },
          goals_pace_breakdown: {
            ahead: goals.filter((item) => item.status === 'active' && item.pace_status === 'ahead').length,
            on_track: goals.filter((item) => item.status === 'active' && item.pace_status === 'on_track').length,
            behind: goals.filter((item) => item.status === 'active' && item.pace_status === 'behind').length,
          },
          daily_series: dailySeries,
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'updateGoal') {
        const { goal_id, ...patch } = input as EndpointInput<'updateGoal'>;
        let updated: GoalSummary | undefined;
        goals = goals.map((goal) => {
          if (goal.id !== goal_id) return goal;
          updated = { ...goal, ...patch, updated_at: now };
          return updated;
        });
        if (!updated) {
          throw createEndpointClientError('endpoint', 'Maqsad topilmadi', {
            type: 'ENDPOINT_ERROR',
            code: 'NOT_FOUND',
          });
        }
        return { goal: updated, recalculated: false } as unknown as EndpointResult<Name>;
      }

      if (name === 'deleteGoal') {
        const { goal_id } = input as EndpointInput<'deleteGoal'>;
        const existing = goals.find((goal) => goal.id === goal_id);
        if (!existing) {
          throw createEndpointClientError('endpoint', 'Maqsad topilmadi', {
            type: 'ENDPOINT_ERROR',
            code: 'NOT_FOUND',
          });
        }
        goals = goals.filter((goal) => goal.id !== goal_id);
        return { id: goal_id, status: 'archived', deleted_at: now } as EndpointResult<Name>;
      }

      if (name === 'getProfile') {
        return { user: currentUser } as EndpointResult<Name>;
      }

      if (name === 'updateSettings') {
        currentUser = {
          ...currentUser,
          ...(input as EndpointInput<'updateSettings'>),
          updated_at: '2026-12-24T00:00:00.000Z',
        };
        return { user: currentUser } as EndpointResult<Name>;
      }

      if (name === 'aiGoalInterview') {
        const req = input as EndpointInput<'aiGoalInterview'>;
        const userMessages = req.messages.filter((m) => m.role === 'user');
        const turn = userMessages.length;
        if (turn <= 1) {
          return {
            status: 'asking',
            assistant_message:
              'Ajoyib tanlov! Aniq va realistik reja tuzishim uchun ayting: qancha muddat ichida va kuniga qancha vaqt ajrata olasiz?',
            quick_replies: ['30 kun · kuniga 30 daqiqa', '60 kun · kuniga 1 soat', '90 kun · haftada 4 kun'],
            turn,
            max_turns: 4,
            draft: null,
            ai_powered: false,
            model: null,
          } as unknown as EndpointResult<Name>;
        }
        const firstText = userMessages[0]?.text.trim().slice(0, 80) || 'Shaxsiy maqsad';
        const deadline = '2027-01-25';
        const customPlan = {
          milestones: [
            { title: '1-bosqich: 50% natija', target_value: 15, target_date: '2027-01-10' },
            { title: '2-bosqich: Yakuniy marra', target_value: 30, target_date: deadline },
          ],
          tasks: [
            {
              title: `${firstText} bo‘yicha kunlik mashg‘ulot`,
              recurrence_type: 'daily' as const,
              scheduled_weekdays: null,
              weekly_target_count: null,
              due_date: null,
              target_amount: 1,
              unit: 'dars',
              progress_mode: 'cumulative' as const,
            },
          ],
          notices: ['Demo rejimida namunaviy AI reja ko‘rsatilmoqda.'],
        };
        return {
          status: 'ready',
          assistant_message:
            'Javoblaringiz asosida maqsad, bosqichlar va kunlik vazifalarni tayyorladim. Tekshirib saqlang!',
          quick_replies: [],
          turn,
          max_turns: 4,
          draft: {
            goal: {
              title: firstText,
              description: 'AI suhbat asosida tayyorlangan shaxsiy reja.',
              goal_type: 'language',
              metric_mode: 'cumulative',
              metric_direction: 'increase',
              unit: 'dars',
              start_value: 0,
              target_value: 30,
              start_date: todayDate,
              deadline_date: deadline,
              priority: 'high',
              planning_mode: 'ai',
              auto_plan: true,
              custom_plan: customPlan,
            },
            ...customPlan,
          },
          ai_powered: false,
          model: null,
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'getAiCoach') {
        const activeCount = goals.filter((g) => g.status === 'active').length;
        return {
          headline: `${currentUser.first_name}, bugungi sur’atingiz ajoyib!`,
          summary: `Sizda ${activeCount} ta faol maqsad bor. Eng muhim vazifadan boshlab, kunlik izchillikni davom ettiring.`,
          action_items: [
            'Bugungi qolgan eng oson vazifani 15 daqiqa ichida yakunlang.',
            'Kechqurun progressni qayd etib seriyangizni saqlab qoling.',
          ],
          encouragement: 'Kichik izchil qadamlar katta natijalarni keltiradi!',
          generated_at: new Date().toISOString(),
          ai_powered: false,
          model: null,
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'listDiaryEntries') {
        const q = (input ?? {}) as EndpointInput<'listDiaryEntries'>;
        let filtered = [...diaryEntries].sort((a, b) => b.entry_date.localeCompare(a.entry_date));
        if (q.mood) filtered = filtered.filter((e) => e.mood === q.mood);
        if (q.favorite === true) filtered = filtered.filter((e) => e.is_favorite);
        if (q.search && q.search.trim()) {
          const needle = q.search.trim().toLowerCase();
          filtered = filtered.filter(
            (e) =>
              e.title.toLowerCase().includes(needle) ||
              e.content.toLowerCase().includes(needle) ||
              (e.gratitude ?? '').toLowerCase().includes(needle) ||
              e.tags.some((t) => t.toLowerCase().includes(needle)),
          );
        }
        const limitNum = Number(q.limit ?? 60);
        return {
          items: filtered.slice(0, Number.isFinite(limitNum) && limitNum > 0 ? limitNum : 60),
          stats: computeMockDiaryStats(),
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'upsertDiaryEntry') {
        const payload = input as EndpointInput<'upsertDiaryEntry'>;
        const ts = new Date().toISOString();
        const existingIdx = diaryEntries.findIndex((e) => e.entry_date === payload.entry_date);
        const entry: DiaryEntry = {
          id:
            existingIdx >= 0
              ? diaryEntries[existingIdx]!.id
              : `00000000-0000-4000-8000-${String(++nextId).padStart(12, '0')}`,
          user_id: currentUser.id,
          entry_date: payload.entry_date,
          title: (payload.title ?? '').trim(),
          content: payload.content.trim(),
          mood: payload.mood ?? 'calm',
          gratitude: payload.gratitude ? payload.gratitude.trim() : null,
          tags: payload.tags ?? [],
          paper_style: payload.paper_style ?? 'lined',
          is_favorite: payload.is_favorite ?? false,
          created_at: existingIdx >= 0 ? diaryEntries[existingIdx]!.created_at : ts,
          updated_at: ts,
        };
        if (existingIdx >= 0) diaryEntries[existingIdx] = entry;
        else diaryEntries = [entry, ...diaryEntries];
        return { entry, stats: computeMockDiaryStats() } as unknown as EndpointResult<Name>;
      }

      if (name === 'deleteDiaryEntry') {
        const { entry_id } = input as EndpointInput<'deleteDiaryEntry'>;
        const before = diaryEntries.length;
        diaryEntries = diaryEntries.filter((e) => e.id !== entry_id);
        if (diaryEntries.length === before) {
          throw createEndpointClientError('endpoint', 'Kundalik sahifasi topilmadi', {
            type: 'ENDPOINT_ERROR',
            code: 'NOT_FOUND',
          });
        }
        return {
          id: entry_id,
          deleted: true,
          stats: computeMockDiaryStats(),
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'setDiaryPin') {
        const payload = input as EndpointInput<'setDiaryPin'>;
        if (diaryPin && payload.current_pin !== diaryPin) {
          throw createEndpointClientError('endpoint', 'Joriy PIN-kod noto‘g‘ri.', {
            type: 'ENDPOINT_ERROR',
            code: 'INVALID_PIN',
          });
        }
        diaryPin = payload.pin;
        currentUser = { ...currentUser, has_diary_pin: true };
        return { has_diary_pin: true } as unknown as EndpointResult<Name>;
      }

      if (name === 'verifyDiaryPin') {
        const payload = input as EndpointInput<'verifyDiaryPin'>;
        if (diaryPin && payload.pin !== diaryPin) {
          throw createEndpointClientError('endpoint', 'PIN-kod noto‘g‘ri. Qayta urinib ko‘ring.', {
            type: 'ENDPOINT_ERROR',
            code: 'INVALID_PIN',
          });
        }
        return { unlocked: true } as unknown as EndpointResult<Name>;
      }

      if (name === 'removeDiaryPin') {
        const payload = input as EndpointInput<'removeDiaryPin'>;
        if (diaryPin && payload.current_pin !== diaryPin) {
          throw createEndpointClientError('endpoint', 'Joriy PIN-kod noto‘g‘ri.', {
            type: 'ENDPOINT_ERROR',
            code: 'INVALID_PIN',
          });
        }
        diaryPin = null;
        currentUser = { ...currentUser, has_diary_pin: false };
        return { has_diary_pin: false } as unknown as EndpointResult<Name>;
      }

      if (name === 'getGrowthSummary') {
        const proUntil =
          proDaysLeft > 0 ? new Date(Date.now() + proDaysLeft * 86_400_000).toISOString() : null;
        return {
          referral_code: currentUser.referral_code ?? 'GOADEMO1',
          referral_count: referralCount,
          friends_for_pro_month: 3,
          pro_days_per_friend: 10,
          is_pro: proDaysLeft > 0,
          pro_until: proUntil,
          pro_days_left: proDaysLeft,
          bot_username: 'GoalyAIBot',
          invite_url: `https://t.me/GoalyAIBot?start=ref_${currentUser.referral_code ?? 'GOADEMO1'}`,
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'claimReferral') {
        proDaysLeft += 3;
        referralCount += 1;
        const proUntil = new Date(Date.now() + proDaysLeft * 86_400_000).toISOString();
        currentUser = { ...currentUser, is_pro: true, pro_until: proUntil };
        return {
          claimed: true,
          pro_days_awarded: 3,
          message: 'Tabriklaymiz! Sizga +3 kun GOALY PRO sovg‘a qilindi!',
          summary: {
            referral_code: currentUser.referral_code ?? 'GOADEMO1',
            referral_count: referralCount,
            friends_for_pro_month: 3,
            pro_days_per_friend: 10,
            is_pro: true,
            pro_until: proUntil,
            pro_days_left: proDaysLeft,
            bot_username: 'GoalyAIBot',
            invite_url: `https://t.me/GoalyAIBot?start=ref_${currentUser.referral_code ?? 'GOADEMO1'}`,
          },
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'listChallenges') {
        return { items: challenges, bot_username: 'GoalyAIBot' } as unknown as EndpointResult<Name>;
      }

      if (name === 'createChallenge') {
        const payload = input as EndpointInput<'createChallenge'>;
        const code = `CH${String(++nextId).slice(-4)}`;
        const ch: ChallengeView = {
          id: `00000000-0000-4000-8000-${String(nextId).padStart(12, '0')}`,
          code,
          title: payload.title.trim(),
          target_days: payload.target_days ?? 21,
          unit: payload.unit ?? 'kun',
          daily_target: payload.daily_target ?? 1,
          start_date: todayDate,
          end_date: todayDate,
          status: 'active',
          my_done_today: false,
          my_completed_days: 0,
          my_streak_days: 0,
          invite_url: `https://t.me/GoalyAIBot?start=chal_${code}`,
          created_at: new Date().toISOString(),
          members: [
            {
              user_id: currentUser.id,
              display_name: currentUser.full_name || currentUser.first_name,
              is_me: true,
              completed_days: 0,
              streak_days: 0,
              done_today: false,
              can_nudge: false,
              joined_at: new Date().toISOString(),
            },
          ],
        };
        challenges = [ch, ...challenges];
        return { challenge: ch } as unknown as EndpointResult<Name>;
      }

      if (name === 'joinChallenge') {
        const { code } = input as EndpointInput<'joinChallenge'>;
        const found = challenges.find((c) => c.code.toUpperCase() === code.trim().toUpperCase());
        if (!found) {
          throw createEndpointClientError('endpoint', 'Bunday kodli Challenge topilmadi.', {
            type: 'ENDPOINT_ERROR',
            code: 'NOT_FOUND',
          });
        }
        return { challenge: found } as unknown as EndpointResult<Name>;
      }

      if (name === 'checkInChallenge') {
        const { challenge_id } = input as EndpointInput<'checkInChallenge'>;
        let updated: ChallengeView | undefined;
        challenges = challenges.map((ch) => {
          if (ch.id !== challenge_id) return ch;
          if (ch.my_done_today) {
            updated = ch;
            return ch;
          }
          updated = {
            ...ch,
            my_done_today: true,
            my_completed_days: ch.my_completed_days + 1,
            my_streak_days: ch.my_streak_days + 1,
            members: ch.members.map((m) =>
              m.is_me
                ? {
                    ...m,
                    done_today: true,
                    completed_days: m.completed_days + 1,
                    streak_days: m.streak_days + 1,
                  }
                : m,
            ),
          };
          return updated;
        });
        if (!updated) {
          throw createEndpointClientError('endpoint', 'Challenge topilmadi.', {
            type: 'ENDPOINT_ERROR',
            code: 'NOT_FOUND',
          });
        }
        return { challenge: updated } as unknown as EndpointResult<Name>;
      }

      if (name === 'nudgeChallenge') {
        const { challenge_id, target_user_id } = input as EndpointInput<'nudgeChallenge'>;
        let targetName = 'Do‘stingiz';
        challenges = challenges.map((ch) =>
          ch.id !== challenge_id
            ? ch
            : {
                ...ch,
                members: ch.members.map((m) => {
                  if (m.user_id !== target_user_id) return m;
                  targetName = m.display_name;
                  return { ...m, can_nudge: false };
                }),
              },
        );
        return {
          sent: true,
          delivered_via_telegram: true,
          message: `${targetName}ga Telegramda turtki yuborildi 👋`,
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'leaveChallenge') {
        const { challenge_id } = input as EndpointInput<'leaveChallenge'>;
        challenges = challenges.filter((c) => c.id !== challenge_id);
        return { id: challenge_id, left: true } as unknown as EndpointResult<Name>;
      }

      if (name === 'getBillingPlans') {
        const proUntil =
          proDaysLeft > 0 ? new Date(Date.now() + proDaysLeft * 86_400_000).toISOString() : null;
        return {
          is_pro: proDaysLeft > 0,
          pro_until: proUntil,
          pro_days_left: proDaysLeft,
          free_limits: { max_active_goals: 5, max_daily_ai_requests: 5 },
          usage: {
            active_goals_count: goals.filter((g) => g.status === 'active').length,
            today_ai_requests: 1,
          },
          stars_enabled: true,
          support_username: 'goaly_support',
          plans: [
            {
              id: 'pro_monthly',
              title: 'GOALY PRO — 1 oy',
              duration_days: 30,
              stars_price: 150,
              uzs_price_label: '29 000 so‘m',
              badge: 'Ommabop',
            },
            {
              id: 'pro_yearly',
              title: 'GOALY PRO — 1 yil',
              duration_days: 365,
              stars_price: 990,
              uzs_price_label: '199 000 so‘m',
              badge: '45% tejash',
            },
          ],
        } as unknown as EndpointResult<Name>;
      }

      if (name === 'createStarsInvoice') {
        const { plan_id } = input as EndpointInput<'createStarsInvoice'>;
        const yearly = plan_id === 'pro_yearly';
        proDaysLeft += yearly ? 365 : 30;
        const proUntil = new Date(Date.now() + proDaysLeft * 86_400_000).toISOString();
        currentUser = { ...currentUser, is_pro: true, pro_until: proUntil };
        return {
          plan_id,
          invoice_url: `https://t.me/$demo_${plan_id}`,
          stars_price: yearly ? 990 : 150,
          duration_days: yearly ? 365 : 30,
        } as unknown as EndpointResult<Name>;
      }

      throw createEndpointClientError('unknown', `Unknown mock endpoint: ${String(name)}.`);
    },
  };
}
