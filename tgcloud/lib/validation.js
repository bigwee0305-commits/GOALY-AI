import {
  CHECK_IN_STATUSES,
  GOAL_HORIZONS,
  GOAL_PRIORITIES,
  GOAL_STATUSES,
  GOAL_TYPES,
  GOAL_UPDATABLE_STATUSES,
  GOAL_VISUAL_THEMES,
  MAX_NUMERIC_VALUE,
  MAX_SCALED_VALUE,
  METRIC_DIRECTIONS,
  METRIC_MODES,
  MILESTONE_STATUSES,
  PLANNING_CADENCES,
  PLANNING_ENGINE_MODES,
  STATS_RANGES,
  TASK_RECURRENCE_TYPES,
  TASK_UPDATABLE_STATUSES,
  TEXT_LIMITS,
  USER_GENDERS,
  VALUE_SCALE,
  WEIGHT_LIMITS,
  WEIGHT_UNITS,
} from './constants.js';

const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const UTC_ISO_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]\.\d{3}Z$/;
const LOCAL_TIME_REGEX = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DECIMAL_TWO_PLACES_REGEX = /^-?\d+(\.\d{1,2})?$/;
const STRICT_INT_STRING_REGEX = /^\d+$/;
const FIXED_OFFSET_TZ_REGEX = /^([+-]\d{2}(:?\d{2})?|(Etc\/)?(UTC|GMT)[+-].*|Etc\/GMT0?)$/i;
const LANGUAGE_CODE_REGEX = /^[a-z]{2}(-[A-Za-z0-9]{2,4})?$/;
const TELEGRAM_USERNAME_REGEX = /^[A-Za-z0-9_]{3,64}$/;

function ok(data) {
  return { ok: true, data };
}

function fail(issues) {
  return { ok: false, issues };
}

function addIssue(issues, field, message) {
  issues.push({ field, message });
}

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function normalizeOptionalNullableText(value, field, max) {
  if (typeof value !== 'string') {
    return fail([{ field, message: `${field} matn bo‘lishi kerak` }]);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    return fail([{ field, message: `${field} ${max} belgidan oshmasligi kerak` }]);
  }
  return ok(trimmed.length === 0 ? null : trimmed);
}

function checkAllowedKeys(obj, allowedKeys, issues, prefix = '') {
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      addIssue(issues, prefix ? `${prefix}.${key}` : key, `Ruxsat etilmagan maydon: ${key}`);
    }
  }
}

export function hasAtMostTwoDecimals(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return false;
  }
  if (Math.abs(value) > MAX_NUMERIC_VALUE) {
    return false;
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  return DECIMAL_TWO_PLACES_REGEX.test(String(normalized));
}

export function toScaledInt(value) {
  if (!hasAtMostTwoDecimals(value)) {
    throw new TypeError('Qiymat chekli va maksimal 2 kasr xonali son bo‘lishi kerak');
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  const scaled = Math.round(normalized * VALUE_SCALE);
  if (!Number.isSafeInteger(scaled) || Math.abs(scaled) > MAX_SCALED_VALUE) {
    throw new RangeError('Scaled qiymat xavfsiz butun son chegarasidan tashqarida');
  }
  return scaled;
}

export function fromScaledInt(scaled) {
  if (
    typeof scaled !== 'number' ||
    !Number.isSafeInteger(scaled) ||
    Math.abs(scaled) > MAX_SCALED_VALUE
  ) {
    throw new TypeError('Scaled qiymat xavfsiz butun son chegarasida bo‘lishi kerak');
  }
  return scaled / VALUE_SCALE;
}

export function nowUtcIso(date = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new TypeError('Haqiqiy Date obyekti talab qilinadi');
  }
  return date.toISOString();
}

export function isValidUtcIsoTimestamp(value) {
  if (typeof value !== 'string' || !UTC_ISO_TIMESTAMP_REGEX.test(value)) {
    return false;
  }
  return isValidIsoDate(value.slice(0, 10));
}

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const [yStr, mStr, dStr] = value.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

export function isValidLocalTime(value) {
  return typeof value === 'string' && LOCAL_TIME_REGEX.test(value);
}

export function isValidIanaTimeZone(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > TEXT_LIMITS.TIMEZONE_MAX) {
    return false;
  }
  if (value.trim() !== value) {
    return false;
  }
  if (FIXED_OFFSET_TZ_REGEX.test(value)) {
    return false;
  }
  if (value !== 'UTC' && value !== 'Etc/UTC' && !value.includes('/')) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function isValidLanguageCode(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return (
    trimmed.length >= TEXT_LIMITS.LANGUAGE_CODE_MIN &&
    trimmed.length <= TEXT_LIMITS.LANGUAGE_CODE_MAX &&
    LANGUAGE_CODE_REGEX.test(trimmed)
  );
}

export function isValidTelegramUsername(value) {
  return typeof value === 'string' && TELEGRAM_USERNAME_REGEX.test(value.trim());
}

export function isValidEnum(value, allowedValues) {
  return typeof value === 'string' && allowedValues.includes(value);
}

export function validateUuid(value, field = 'id') {
  if (!isValidUuid(value)) {
    return fail([{ field, message: 'Haqiqiy UUID formati talab qilinadi' }]);
  }
  return ok(value);
}

export function validateTelegramId(value, field = 'telegram_id') {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    return fail([{ field, message: 'telegram_id musbat butun son bo‘lishi kerak' }]);
  }
  return ok(value);
}

export function validateDecimalNumber(value, field, { min, max, positive = false, nonNegative = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fail([{ field, message: 'Qiymat chekli (finite) son bo‘lishi kerak' }]);
  }
  if (!hasAtMostTwoDecimals(value)) {
    return fail([{ field, message: 'Qiymat maksimal 2 ta kasr xonasiga ega bo‘lishi kerak' }]);
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  if (positive && normalized <= 0) {
    return fail([{ field, message: 'Qiymat 0 dan katta bo‘lishi kerak' }]);
  }
  if (nonNegative && normalized < 0) {
    return fail([{ field, message: 'Qiymat manfiy bo‘lmasligi kerak' }]);
  }
  if (min !== undefined && normalized < min) {
    return fail([{ field, message: `Qiymat ${min} dan kichik bo‘lmasligi kerak` }]);
  }
  if (max !== undefined && normalized > max) {
    return fail([{ field, message: `Qiymat ${max} dan katta bo‘lmasligi kerak` }]);
  }
  return ok(normalized);
}

export function validateString(value, field, { min = 1, max = 255, trim = true } = {}) {
  if (typeof value !== 'string') {
    return fail([{ field, message: `${field} matn bo‘lishi kerak` }]);
  }
  const normalized = trim ? value.trim() : value;
  if (normalized.length < min) {
    return fail([{ field, message: `${field} kamida ${min} belgidan iborat bo‘lishi kerak` }]);
  }
  if (normalized.length > max) {
    return fail([{ field, message: `${field} ${max} belgidan oshmasligi kerak` }]);
  }
  return ok(normalized);
}

export function validateWeekday(value, field = 'weekday') {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 7) {
    return fail([{ field, message: 'Hafta kuni 1 dan 7 gacha butun son bo‘lishi kerak' }]);
  }
  return ok(value);
}

export function validateScheduledWeekdays(value, field = 'scheduled_weekdays') {
  if (!Array.isArray(value) || value.length < 1 || value.length > 7) {
    return fail([{ field, message: 'Kamida 1 ta va ko‘pi bilan 7 ta hafta kuni tanlanishi kerak' }]);
  }
  const seen = new Set();
  for (let i = 0; i < value.length; i += 1) {
    const day = value[i];
    if (typeof day !== 'number' || !Number.isInteger(day) || day < 1 || day > 7) {
      return fail([{ field: `${field}[${i}]`, message: 'Hafta kuni 1 dan 7 gacha butun son bo‘lishi kerak' }]);
    }
    if (seen.has(day)) {
      return fail([{ field, message: 'Hafta kunlari takrorlanmasligi kerak' }]);
    }
    seen.add(day);
  }
  return ok([...value]);
}

export function validateWeeklyTargetCount(value, field = 'weekly_target_count') {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 7) {
    return fail([{ field, message: 'Haftalik maqsad soni 1 dan 7 gacha butun son bo‘lishi kerak' }]);
  }
  return ok(value);
}

export function validateUpdateUserSettings(input) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'So‘rov tanasi obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  const allowed = [
    'full_name',
    'age',
    'gender',
    'weight_kg',
    'onboarding_completed',
    'language_code',
    'timezone',
    'reminder_enabled',
    'reminder_time_local',
    'weekly_summary_enabled',
    'weekly_summary_weekday',
  ];
  checkAllowedKeys(input, allowed, issues);

  const data = {};
  let hasField = false;

  if (input.full_name !== undefined) {
    hasField = true;
    if (input.full_name === null) {
      data.full_name = null;
    } else {
      const res = validateString(input.full_name, 'full_name', { min: 2, max: 120 });
      if (!res.ok) issues.push(...res.issues);
      else data.full_name = res.data;
    }
  }

  if (input.age !== undefined) {
    hasField = true;
    if (input.age === null) {
      data.age = null;
    } else if (typeof input.age !== 'number' || !Number.isInteger(input.age) || input.age < 5 || input.age > 120) {
      addIssue(issues, 'age', 'Yosh 5 dan 120 gacha butun son bo‘lishi kerak');
    } else {
      data.age = input.age;
    }
  }

  if (input.gender !== undefined) {
    hasField = true;
    if (input.gender === null) {
      data.gender = null;
    } else if (!isValidEnum(input.gender, USER_GENDERS)) {
      addIssue(issues, 'gender', 'Jins male yoki female bo‘lishi kerak');
    } else {
      data.gender = input.gender;
    }
  }

  if (input.weight_kg !== undefined) {
    hasField = true;
    if (input.weight_kg === null) {
      data.weight_kg = null;
    } else {
      const res = validateDecimalNumber(input.weight_kg, 'weight_kg', { min: 20, max: 300 });
      if (!res.ok) issues.push(...res.issues);
      else data.weight_kg = res.data;
    }
  }

  if (input.onboarding_completed !== undefined) {
    hasField = true;
    if (typeof input.onboarding_completed !== 'boolean') {
      addIssue(issues, 'onboarding_completed', 'onboarding_completed boolean bo‘lishi kerak');
    } else {
      data.onboarding_completed = input.onboarding_completed;
    }
  }

  if (input.language_code !== undefined) {
    hasField = true;
    if (!isValidLanguageCode(input.language_code)) {
      addIssue(issues, 'language_code', 'Til kodi noto‘g‘ri formatda (masalan: uz, ru, en)');
    } else {
      data.language_code = input.language_code.trim();
    }
  }

  if (input.timezone !== undefined) {
    hasField = true;
    if (!isValidIanaTimeZone(input.timezone)) {
      addIssue(issues, 'timezone', 'Haqiqiy IANA vaqt zonasi talab qilinadi');
    } else {
      data.timezone = input.timezone;
    }
  }

  if (input.reminder_enabled !== undefined) {
    hasField = true;
    if (typeof input.reminder_enabled !== 'boolean') {
      addIssue(issues, 'reminder_enabled', 'reminder_enabled boolean bo‘lishi kerak');
    } else {
      data.reminder_enabled = input.reminder_enabled;
    }
  }

  if (input.reminder_time_local !== undefined) {
    hasField = true;
    if (!isValidLocalTime(input.reminder_time_local)) {
      addIssue(issues, 'reminder_time_local', 'Vaqt HH:MM (00:00–23:59) formatida bo‘lishi kerak');
    } else {
      data.reminder_time_local = input.reminder_time_local;
    }
  }

  if (input.weekly_summary_enabled !== undefined) {
    hasField = true;
    if (typeof input.weekly_summary_enabled !== 'boolean') {
      addIssue(issues, 'weekly_summary_enabled', 'weekly_summary_enabled boolean bo‘lishi kerak');
    } else {
      data.weekly_summary_enabled = input.weekly_summary_enabled;
    }
  }

  if (input.weekly_summary_weekday !== undefined) {
    hasField = true;
    const weekdayRes = validateWeekday(input.weekly_summary_weekday, 'weekly_summary_weekday');
    if (!weekdayRes.ok) {
      issues.push(...weekdayRes.issues);
    } else {
      data.weekly_summary_weekday = weekdayRes.data;
    }
  }

  if (!hasField) {
    addIssue(issues, '', 'Yangilash uchun kamida bitta maydon yuborilishi kerak');
  }

  return issues.length > 0 ? fail(issues) : ok(data);
}

export function validatePlanningConfig(input, fieldPrefix = 'planning_config') {
  if (!isPlainObject(input)) {
    return fail([{ field: fieldPrefix, message: 'planning_config obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  const allowed = [
    'cadence',
    'days_per_week',
    'preferred_weekdays',
    'review_weekday',
    'tolerance',
    'session_target',
    'initial_milestones',
    'initial_tasks',
    'horizon',
    'selected_months',
    'template_id',
    'visual_theme',
    'quick_step',
    'daily_target',
    'prayer_city',
  ];
  checkAllowedKeys(input, allowed, issues, fieldPrefix);

  const data = {};

  if (input.cadence !== undefined) {
    if (!isValidEnum(input.cadence, PLANNING_CADENCES)) {
      addIssue(issues, `${fieldPrefix}.cadence`, 'cadence daily yoki weekly bo‘lishi kerak');
    } else {
      data.cadence = input.cadence;
    }
  }

  if (input.days_per_week !== undefined) {
    const res = validateWeeklyTargetCount(input.days_per_week, `${fieldPrefix}.days_per_week`);
    if (!res.ok) issues.push(...res.issues);
    else data.days_per_week = res.data;
  }

  if (input.preferred_weekdays !== undefined) {
    const res = validateScheduledWeekdays(
      input.preferred_weekdays,
      `${fieldPrefix}.preferred_weekdays`,
    );
    if (!res.ok) issues.push(...res.issues);
    else data.preferred_weekdays = res.data;
  }

  if (input.review_weekday !== undefined) {
    const res = validateWeekday(input.review_weekday, `${fieldPrefix}.review_weekday`);
    if (!res.ok) issues.push(...res.issues);
    else data.review_weekday = res.data;
  }

  if (input.tolerance !== undefined) {
    const res = validateDecimalNumber(input.tolerance, `${fieldPrefix}.tolerance`, {
      nonNegative: true,
    });
    if (!res.ok) issues.push(...res.issues);
    else data.tolerance = res.data;
  }

  if (input.session_target !== undefined) {
    const res = validateDecimalNumber(input.session_target, `${fieldPrefix}.session_target`, {
      positive: true,
    });
    if (!res.ok) issues.push(...res.issues);
    else data.session_target = res.data;
  }

  if (input.initial_milestones !== undefined) {
    if (
      !Array.isArray(input.initial_milestones) ||
      input.initial_milestones.length > TEXT_LIMITS.PLANNING_MILESTONES_MAX
    ) {
      addIssue(
        issues,
        `${fieldPrefix}.initial_milestones`,
        `initial_milestones maksimal ${TEXT_LIMITS.PLANNING_MILESTONES_MAX} ta elementli massiv bo‘lishi kerak`,
      );
    } else {
      const milestones = [];
      for (let i = 0; i < input.initial_milestones.length; i += 1) {
        const item = input.initial_milestones[i];
        const path = `${fieldPrefix}.initial_milestones[${i}]`;
        if (!isPlainObject(item)) {
          addIssue(issues, path, 'Milestone obyekti noto‘g‘ri');
          continue;
        }
        checkAllowedKeys(item, ['title', 'target_date', 'target_value'], issues, path);
        const titleRes = validateString(item.title, `${path}.title`, {
          min: 1,
          max: TEXT_LIMITS.MILESTONE_TITLE_MAX,
        });
        if (!titleRes.ok) issues.push(...titleRes.issues);
        const normalizedItem = { title: titleRes.ok ? titleRes.data : '' };

        if (item.target_date !== undefined && item.target_date !== null) {
          if (!isValidIsoDate(item.target_date)) {
            addIssue(issues, `${path}.target_date`, 'Haqiqiy YYYY-MM-DD sana talab qilinadi');
          } else {
            normalizedItem.target_date = item.target_date;
          }
        } else if (item.target_date === null) {
          normalizedItem.target_date = null;
        }

        if (item.target_value !== undefined && item.target_value !== null) {
          const valRes = validateDecimalNumber(item.target_value, `${path}.target_value`);
          if (!valRes.ok) issues.push(...valRes.issues);
          else normalizedItem.target_value = valRes.data;
        } else if (item.target_value === null) {
          normalizedItem.target_value = null;
        }

        milestones.push(normalizedItem);
      }
      data.initial_milestones = milestones;
    }
  }

  if (input.initial_tasks !== undefined) {
    if (
      !Array.isArray(input.initial_tasks) ||
      input.initial_tasks.length > TEXT_LIMITS.PLANNING_TASKS_MAX
    ) {
      addIssue(
        issues,
        `${fieldPrefix}.initial_tasks`,
        `initial_tasks maksimal ${TEXT_LIMITS.PLANNING_TASKS_MAX} ta elementli massiv bo‘lishi kerak`,
      );
    } else {
      const taskItems = [];
      for (let i = 0; i < input.initial_tasks.length; i += 1) {
        const item = input.initial_tasks[i];
        const path = `${fieldPrefix}.initial_tasks[${i}]`;
        if (!isPlainObject(item)) {
          addIssue(issues, path, 'Task obyekti noto‘g‘ri');
          continue;
        }
        checkAllowedKeys(item, ['title', 'due_date', 'target_amount'], issues, path);
        const titleRes = validateString(item.title, `${path}.title`, {
          min: 1,
          max: TEXT_LIMITS.TASK_TITLE_MAX,
        });
        if (!titleRes.ok) issues.push(...titleRes.issues);
        const normalizedItem = { title: titleRes.ok ? titleRes.data : '' };

        if (item.due_date !== undefined && item.due_date !== null) {
          if (!isValidIsoDate(item.due_date)) {
            addIssue(issues, `${path}.due_date`, 'Haqiqiy YYYY-MM-DD sana talab qilinadi');
          } else {
            normalizedItem.due_date = item.due_date;
          }
        } else if (item.due_date === null) {
          normalizedItem.due_date = null;
        }

        if (item.target_amount !== undefined && item.target_amount !== null) {
          const amtRes = validateDecimalNumber(item.target_amount, `${path}.target_amount`, {
            positive: true,
          });
          if (!amtRes.ok) issues.push(...amtRes.issues);
          else normalizedItem.target_amount = amtRes.data;
        } else if (item.target_amount === null) {
          normalizedItem.target_amount = null;
        }

        taskItems.push(normalizedItem);
      }
      data.initial_tasks = taskItems;
    }
  }

  if (
    data.days_per_week !== undefined &&
    data.preferred_weekdays !== undefined &&
    data.preferred_weekdays.length !== data.days_per_week
  ) {
    addIssue(
      issues,
      `${fieldPrefix}.preferred_weekdays`,
      'preferred_weekdays soni days_per_week qiymatiga teng bo‘lishi kerak',
    );
  }

  if (input.horizon !== undefined) {
    if (!isValidEnum(input.horizon, GOAL_HORIZONS)) {
      addIssue(issues, `${fieldPrefix}.horizon`, 'horizon noto‘g‘ri qiymatda');
    } else {
      data.horizon = input.horizon;
    }
  }

  if (input.selected_months !== undefined) {
    if (
      !Array.isArray(input.selected_months) ||
      input.selected_months.length < 1 ||
      input.selected_months.length > 12
    ) {
      addIssue(issues, `${fieldPrefix}.selected_months`, 'Kamida 1 ta va ko‘pi bilan 12 ta oy tanlanishi kerak');
    } else {
      const seen = new Set();
      let validMonths = true;
      for (let i = 0; i < input.selected_months.length; i += 1) {
        const m = input.selected_months[i];
        if (typeof m !== 'number' || !Number.isInteger(m) || m < 1 || m > 12 || seen.has(m)) {
          validMonths = false;
          addIssue(issues, `${fieldPrefix}.selected_months`, 'Oylar 1–12 oralig‘ida takrorlanmas butun son bo‘lishi kerak');
          break;
        }
        seen.add(m);
      }
      if (validMonths) data.selected_months = [...input.selected_months];
    }
  }

  if (input.template_id !== undefined) {
    const res = validateString(input.template_id, `${fieldPrefix}.template_id`, { min: 1, max: 64 });
    if (!res.ok) issues.push(...res.issues);
    else data.template_id = res.data;
  }

  if (input.visual_theme !== undefined) {
    if (!isValidEnum(input.visual_theme, GOAL_VISUAL_THEMES)) {
      addIssue(issues, `${fieldPrefix}.visual_theme`, 'visual_theme noto‘g‘ri qiymatda');
    } else {
      data.visual_theme = input.visual_theme;
    }
  }

  if (input.quick_step !== undefined) {
    const res = validateDecimalNumber(input.quick_step, `${fieldPrefix}.quick_step`, { positive: true });
    if (!res.ok) issues.push(...res.issues);
    else data.quick_step = res.data;
  }

  if (input.daily_target !== undefined) {
    const res = validateDecimalNumber(input.daily_target, `${fieldPrefix}.daily_target`, { positive: true });
    if (!res.ok) issues.push(...res.issues);
    else data.daily_target = res.data;
  }

  if (input.prayer_city !== undefined) {
    const res = validateString(input.prayer_city, `${fieldPrefix}.prayer_city`, { min: 1, max: 64 });
    if (!res.ok) issues.push(...res.issues);
    else data.prayer_city = res.data;
  }

  return issues.length > 0 ? fail(issues) : ok(data);
}

export function validateCreateGoal(input) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'So‘rov tanasi obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  const allowed = [
    'title',
    'description',
    'goal_type',
    'metric_mode',
    'metric_direction',
    'unit',
    'start_value',
    'target_value',
    'start_date',
    'deadline_date',
    'priority',
    'planning_mode',
    'auto_plan',
    'planning_config',
  ];
  checkAllowedKeys(input, allowed, issues);

  const titleRes = validateString(input.title, 'title', {
    min: 1,
    max: TEXT_LIMITS.GOAL_TITLE_MAX,
  });
  if (!titleRes.ok) issues.push(...titleRes.issues);

  let description = null;
  if (input.description !== undefined && input.description !== null) {
    const descRes = normalizeOptionalNullableText(
      input.description,
      'description',
      TEXT_LIMITS.GOAL_DESCRIPTION_MAX,
    );
    if (!descRes.ok) issues.push(...descRes.issues);
    else description = descRes.data;
  }

  if (!isValidEnum(input.goal_type, GOAL_TYPES)) {
    addIssue(issues, 'goal_type', 'Noto‘g‘ri goal_type');
  }
  if (!isValidEnum(input.metric_mode, METRIC_MODES)) {
    addIssue(issues, 'metric_mode', 'Noto‘g‘ri metric_mode');
  }
  if (!isValidEnum(input.metric_direction, METRIC_DIRECTIONS)) {
    addIssue(issues, 'metric_direction', 'Noto‘g‘ri metric_direction');
  }

  const unitRes = validateString(input.unit, 'unit', { min: 1, max: TEXT_LIMITS.UNIT_MAX });
  if (!unitRes.ok) issues.push(...unitRes.issues);

  const startValRes = validateDecimalNumber(input.start_value, 'start_value');
  if (!startValRes.ok) issues.push(...startValRes.issues);

  const targetValRes = validateDecimalNumber(input.target_value, 'target_value');
  if (!targetValRes.ok) issues.push(...targetValRes.issues);

  if (!isValidIsoDate(input.start_date)) {
    addIssue(issues, 'start_date', 'start_date YYYY-MM-DD haqiqiy sana bo‘lishi kerak');
  }
  if (!isValidIsoDate(input.deadline_date)) {
    addIssue(issues, 'deadline_date', 'deadline_date YYYY-MM-DD haqiqiy sana bo‘lishi kerak');
  }

  const priority = input.priority === undefined ? 'medium' : input.priority;
  if (!isValidEnum(priority, GOAL_PRIORITIES)) {
    addIssue(issues, 'priority', 'Noto‘g‘ri priority');
  }

  const planningMode = input.planning_mode === undefined ? 'rule-based' : input.planning_mode;
  if (!isValidEnum(planningMode, PLANNING_ENGINE_MODES)) {
    addIssue(issues, 'planning_mode', 'Noto‘g‘ri planning_mode');
  }

  const autoPlan = input.auto_plan === undefined ? true : input.auto_plan;
  if (typeof autoPlan !== 'boolean') {
    addIssue(issues, 'auto_plan', 'auto_plan boolean bo‘lishi kerak');
  }

  let planningConfig;
  if (input.planning_config !== undefined) {
    const cfgRes = validatePlanningConfig(input.planning_config);
    if (!cfgRes.ok) issues.push(...cfgRes.issues);
    else planningConfig = cfgRes.data;
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  const startValue = startValRes.data;
  const targetValue = targetValRes.data;
  const unit = unitRes.data;

  if (input.deadline_date < input.start_date) {
    addIssue(issues, 'deadline_date', 'deadline_date start_date dan oldin bo‘lishi mumkin emas');
  }

  if (input.metric_direction === 'maintain' && input.metric_mode !== 'measurement') {
    addIssue(issues, 'metric_direction', 'maintain yo‘nalishi faqat measurement rejimi bilan ishlaydi');
  }

  if (input.metric_direction === 'increase' && targetValue <= startValue) {
    addIssue(issues, 'target_value', 'increase yo‘nalishida target_value start_value dan katta bo‘lishi kerak');
  }

  if (input.metric_direction === 'decrease' && targetValue >= startValue) {
    addIssue(issues, 'target_value', 'decrease yo‘nalishida target_value start_value dan kichik bo‘lishi kerak');
  }

  if (input.metric_mode === 'habit') {
    if (startValue !== 0) {
      addIssue(issues, 'start_value', 'habit rejimida start_value 0 bo‘lishi shart');
    }
    if (targetValue < 1 || !Number.isInteger(targetValue)) {
      addIssue(issues, 'target_value', 'habit rejimida target_value 1 dan katta yoki teng butun son bo‘lishi kerak');
    }
    if (input.metric_direction !== 'increase') {
      addIssue(issues, 'metric_direction', 'habit rejimida metric_direction increase bo‘lishi shart');
    }
  }

  switch (input.goal_type) {
    case 'savings':
      if (input.metric_mode !== 'cumulative') {
        addIssue(issues, 'metric_mode', 'savings maqsadi cumulative rejimida bo‘lishi kerak');
      }
      if (startValue < 0) addIssue(issues, 'start_value', 'savings start_value manfiy bo‘lmasligi kerak');
      if (targetValue < 0) addIssue(issues, 'target_value', 'savings target_value manfiy bo‘lmasligi kerak');
      break;
    case 'reading':
      if (input.metric_mode !== 'cumulative') {
        addIssue(issues, 'metric_mode', 'reading maqsadi cumulative rejimida bo‘lishi kerak');
      }
      if (input.metric_direction !== 'increase') {
        addIssue(issues, 'metric_direction', 'reading metric_direction increase bo‘lishi kerak');
      }
      if (startValue < 0) addIssue(issues, 'start_value', 'reading start_value manfiy bo‘lmasligi kerak');
      break;
    case 'weight': {
      if (input.metric_mode !== 'measurement') {
        addIssue(issues, 'metric_mode', 'weight maqsadi measurement rejimida bo‘lishi kerak');
      }
      const normalizedUnit = unit.toLowerCase();
      if (!WEIGHT_UNITS.includes(normalizedUnit)) {
        addIssue(issues, 'unit', 'weight maqsadi uchun unit kg yoki lb bo‘lishi kerak');
      } else {
        const limits = WEIGHT_LIMITS[normalizedUnit];
        if (startValue < limits.min || startValue > limits.max) {
          addIssue(
            issues,
            'start_value',
            `weight start_value ${limits.min}–${limits.max} ${normalizedUnit} oralig‘ida bo‘lishi kerak`,
          );
        }
        if (targetValue < limits.min || targetValue > limits.max) {
          addIssue(
            issues,
            'target_value',
            `weight target_value ${limits.min}–${limits.max} ${normalizedUnit} oralig‘ida bo‘lishi kerak`,
          );
        }
      }
      break;
    }
    case 'language':
      if (input.metric_mode !== 'cumulative' && input.metric_mode !== 'habit') {
        addIssue(issues, 'metric_mode', 'language maqsadi cumulative yoki habit rejimida bo‘lishi kerak');
      }
      if (input.metric_direction !== 'increase') {
        addIssue(issues, 'metric_direction', 'language metric_direction increase bo‘lishi kerak');
      }
      if (startValue < 0) addIssue(issues, 'start_value', 'language start_value manfiy bo‘lmasligi kerak');
      break;
    case 'running':
      if (input.metric_mode !== 'cumulative' && input.metric_mode !== 'measurement') {
        addIssue(issues, 'metric_mode', 'running maqsadi cumulative yoki measurement rejimida bo‘lishi kerak');
      }
      if (input.metric_direction !== 'increase') {
        addIssue(issues, 'metric_direction', 'running metric_direction increase bo‘lishi kerak');
      }
      if (startValue < 0) addIssue(issues, 'start_value', 'running start_value manfiy bo‘lmasligi kerak');
      break;
    case 'business':
      if (input.metric_mode !== 'cumulative') {
        addIssue(issues, 'metric_mode', 'business maqsadi cumulative rejimida bo‘lishi kerak');
      }
      if (startValue < 0) addIssue(issues, 'start_value', 'business start_value manfiy bo‘lmasligi kerak');
      if (targetValue < 0) addIssue(issues, 'target_value', 'business target_value manfiy bo‘lmasligi kerak');
      break;
    case 'custom':
      break;
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  const normalizedUnit = input.goal_type === 'weight' ? unit.toLowerCase() : unit;

  return ok({
    title: titleRes.data,
    description,
    goal_type: input.goal_type,
    metric_mode: input.metric_mode,
    metric_direction: input.metric_direction,
    unit: normalizedUnit,
    start_value: startValue,
    target_value: targetValue,
    start_date: input.start_date,
    deadline_date: input.deadline_date,
    priority,
    planning_mode: planningMode,
    auto_plan: autoPlan,
    ...(planningConfig !== undefined ? { planning_config: planningConfig } : {}),
  });
}

export function validateUpdateGoal(input) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'So‘rov tanasi obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  const allowed = [
    'title',
    'description',
    'priority',
    'status',
    'target_value',
    'deadline_date',
    'planning_config',
    'recalculate_plan',
  ];
  checkAllowedKeys(input, allowed, issues);

  const data = {};
  let hasField = false;

  if (input.title !== undefined) {
    hasField = true;
    const res = validateString(input.title, 'title', { min: 1, max: TEXT_LIMITS.GOAL_TITLE_MAX });
    if (!res.ok) issues.push(...res.issues);
    else data.title = res.data;
  }

  if (input.description !== undefined) {
    hasField = true;
    if (input.description === null) {
      data.description = null;
    } else {
      const res = normalizeOptionalNullableText(
        input.description,
        'description',
        TEXT_LIMITS.GOAL_DESCRIPTION_MAX,
      );
      if (!res.ok) issues.push(...res.issues);
      else data.description = res.data;
    }
  }

  if (input.priority !== undefined) {
    hasField = true;
    if (!isValidEnum(input.priority, GOAL_PRIORITIES)) {
      addIssue(issues, 'priority', 'Noto‘g‘ri priority');
    } else {
      data.priority = input.priority;
    }
  }

  if (input.status !== undefined) {
    hasField = true;
    if (!isValidEnum(input.status, GOAL_UPDATABLE_STATUSES)) {
      addIssue(issues, 'status', 'status active, paused yoki completed bo‘lishi kerak');
    } else {
      data.status = input.status;
    }
  }

  if (input.target_value !== undefined) {
    hasField = true;
    const res = validateDecimalNumber(input.target_value, 'target_value');
    if (!res.ok) issues.push(...res.issues);
    else data.target_value = res.data;
  }

  if (input.deadline_date !== undefined) {
    hasField = true;
    if (!isValidIsoDate(input.deadline_date)) {
      addIssue(issues, 'deadline_date', 'deadline_date YYYY-MM-DD haqiqiy sana bo‘lishi kerak');
    } else {
      data.deadline_date = input.deadline_date;
    }
  }

  if (input.planning_config !== undefined) {
    hasField = true;
    const res = validatePlanningConfig(input.planning_config);
    if (!res.ok) issues.push(...res.issues);
    else data.planning_config = res.data;
  }

  if (input.recalculate_plan !== undefined) {
    hasField = true;
    if (typeof input.recalculate_plan !== 'boolean') {
      addIssue(issues, 'recalculate_plan', 'recalculate_plan boolean bo‘lishi kerak');
    } else {
      data.recalculate_plan = input.recalculate_plan;
    }
  }

  if (!hasField) {
    addIssue(issues, '', 'Yangilash uchun kamida bitta maydon yuborilishi kerak');
  }

  return issues.length > 0 ? fail(issues) : ok(data);
}

export function validateListGoalsQuery(input = {}) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'Query obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  checkAllowedKeys(input, ['status', 'goal_type', 'priority', 'limit', 'cursor'], issues);

  const data = { limit: TEXT_LIMITS.GOALS_LIST_LIMIT_DEFAULT };

  if (input.status !== undefined) {
    if (!isValidEnum(input.status, GOAL_STATUSES)) addIssue(issues, 'status', 'Noto‘g‘ri status');
    else data.status = input.status;
  }
  if (input.goal_type !== undefined) {
    if (!isValidEnum(input.goal_type, GOAL_TYPES)) addIssue(issues, 'goal_type', 'Noto‘g‘ri goal_type');
    else data.goal_type = input.goal_type;
  }
  if (input.priority !== undefined) {
    if (!isValidEnum(input.priority, GOAL_PRIORITIES)) addIssue(issues, 'priority', 'Noto‘g‘ri priority');
    else data.priority = input.priority;
  }
  if (input.limit !== undefined) {
    let parsedLimit;
    if (typeof input.limit === 'number') {
      parsedLimit = input.limit;
    } else if (typeof input.limit === 'string' && STRICT_INT_STRING_REGEX.test(input.limit)) {
      parsedLimit = Number(input.limit);
    }
    if (
      typeof parsedLimit !== 'number' ||
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > TEXT_LIMITS.GOALS_LIST_LIMIT_MAX
    ) {
      addIssue(issues, 'limit', `limit 1 dan ${TEXT_LIMITS.GOALS_LIST_LIMIT_MAX} gacha butun son bo‘lishi kerak`);
    } else {
      data.limit = parsedLimit;
    }
  }
  if (input.cursor !== undefined) {
    const res = validateString(input.cursor, 'cursor', { min: 1, max: TEXT_LIMITS.CURSOR_MAX, trim: false });
    if (!res.ok) issues.push(...res.issues);
    else data.cursor = res.data;
  }

  return issues.length > 0 ? fail(issues) : ok(data);
}

/**
 * Vazifa yaratish validatori.
 * Eslatma (MED-2): SQLite CHECK `scheduled_weekdays` massivining element qiymatlari (1..7)
 * va takrorlanmasligini subquerysiz tekshira olmaydi; ushbu qoida shu validator va service
 * qatlamidagi merged-row UPDATE tekshiruvida majburiy bajariladi.
 */
export function validateCreateTask(input) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'So‘rov tanasi obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  const allowed = [
    'goal_id',
    'milestone_id',
    'title',
    'recurrence_type',
    'scheduled_weekdays',
    'weekly_target_count',
    'due_date',
    'target_amount',
    'unit',
    'progress_mode',
    'sort_order',
  ];
  checkAllowedKeys(input, allowed, issues);

  const goalIdRes = validateUuid(input.goal_id, 'goal_id');
  if (!goalIdRes.ok) issues.push(...goalIdRes.issues);

  let milestoneId = null;
  if (input.milestone_id !== undefined && input.milestone_id !== null) {
    const mRes = validateUuid(input.milestone_id, 'milestone_id');
    if (!mRes.ok) issues.push(...mRes.issues);
    else milestoneId = mRes.data;
  }

  const titleRes = validateString(input.title, 'title', { min: 1, max: TEXT_LIMITS.TASK_TITLE_MAX });
  if (!titleRes.ok) issues.push(...titleRes.issues);

  if (!isValidEnum(input.recurrence_type, TASK_RECURRENCE_TYPES)) {
    addIssue(issues, 'recurrence_type', 'Noto‘g‘ri recurrence_type');
  }

  let scheduledWeekdays = null;
  if (input.scheduled_weekdays !== undefined && input.scheduled_weekdays !== null) {
    const wRes = validateScheduledWeekdays(input.scheduled_weekdays, 'scheduled_weekdays');
    if (!wRes.ok) issues.push(...wRes.issues);
    else scheduledWeekdays = wRes.data;
  }

  let weeklyTargetCount = null;
  if (input.weekly_target_count !== undefined && input.weekly_target_count !== null) {
    const cRes = validateWeeklyTargetCount(input.weekly_target_count, 'weekly_target_count');
    if (!cRes.ok) issues.push(...cRes.issues);
    else weeklyTargetCount = cRes.data;
  }

  let dueDate = null;
  if (input.due_date !== undefined && input.due_date !== null) {
    if (!isValidIsoDate(input.due_date)) {
      addIssue(issues, 'due_date', 'due_date YYYY-MM-DD haqiqiy sana bo‘lishi kerak');
    } else {
      dueDate = input.due_date;
    }
  }

  let targetAmount = null;
  if (input.target_amount !== undefined && input.target_amount !== null) {
    const aRes = validateDecimalNumber(input.target_amount, 'target_amount', { positive: true });
    if (!aRes.ok) issues.push(...aRes.issues);
    else targetAmount = aRes.data;
  }

  let unit = null;
  if (input.unit !== undefined && input.unit !== null) {
    const uRes = validateString(input.unit, 'unit', { min: 1, max: TEXT_LIMITS.UNIT_MAX });
    if (!uRes.ok) issues.push(...uRes.issues);
    else unit = uRes.data;
  }

  if (!isValidEnum(input.progress_mode, METRIC_MODES)) {
    addIssue(issues, 'progress_mode', 'Noto‘g‘ri progress_mode');
  }

  const sortOrder = input.sort_order === undefined ? 0 : input.sort_order;
  if (
    typeof sortOrder !== 'number' ||
    !Number.isInteger(sortOrder) ||
    sortOrder < 0 ||
    sortOrder > TEXT_LIMITS.SORT_ORDER_MAX
  ) {
    addIssue(issues, 'sort_order', `sort_order 0–${TEXT_LIMITS.SORT_ORDER_MAX} butun son bo‘lishi kerak`);
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  const hasWeekdays = scheduledWeekdays !== null;
  const hasWeeklyTarget = weeklyTargetCount !== null;
  const hasDueDate = dueDate !== null;

  if (input.recurrence_type === 'once') {
    if (hasWeekdays) addIssue(issues, 'scheduled_weekdays', 'once vazifada scheduled_weekdays ishlatilmaydi');
    if (hasWeeklyTarget) addIssue(issues, 'weekly_target_count', 'once vazifada weekly_target_count ishlatilmaydi');
  } else if (input.recurrence_type === 'daily') {
    if (hasWeekdays) addIssue(issues, 'scheduled_weekdays', 'daily vazifada scheduled_weekdays ishlatilmaydi');
    if (hasWeeklyTarget) addIssue(issues, 'weekly_target_count', 'daily vazifada weekly_target_count ishlatilmaydi');
    if (hasDueDate) addIssue(issues, 'due_date', 'daily vazifada due_date ishlatilmaydi');
  } else if (input.recurrence_type === 'weekly') {
    if (!hasWeekdays && !hasWeeklyTarget) {
      addIssue(
        issues,
        'scheduled_weekdays',
        'weekly vazifada scheduled_weekdays yoki weekly_target_count dan kamida biri berilishi shart',
      );
    }
    if (hasWeekdays && hasWeeklyTarget && scheduledWeekdays.length !== weeklyTargetCount) {
      addIssue(issues, 'weekly_target_count', 'weekly_target_count scheduled_weekdays uzunligiga teng bo‘lishi kerak');
    }
    if (hasDueDate) addIssue(issues, 'due_date', 'weekly vazifada due_date ishlatilmaydi');
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  return ok({
    goal_id: goalIdRes.data,
    milestone_id: milestoneId,
    title: titleRes.data,
    recurrence_type: input.recurrence_type,
    scheduled_weekdays: scheduledWeekdays,
    weekly_target_count: weeklyTargetCount,
    due_date: dueDate,
    target_amount: targetAmount,
    unit,
    progress_mode: input.progress_mode,
    sort_order: sortOrder,
  });
}

export function validateUpdateTask(input) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'So‘rov tanasi obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  const allowed = [
    'milestone_id',
    'title',
    'scheduled_weekdays',
    'weekly_target_count',
    'due_date',
    'target_amount',
    'unit',
    'status',
    'sort_order',
  ];
  checkAllowedKeys(input, allowed, issues);

  const data = {};
  let hasField = false;

  if (input.milestone_id !== undefined) {
    hasField = true;
    if (input.milestone_id === null) data.milestone_id = null;
    else {
      const res = validateUuid(input.milestone_id, 'milestone_id');
      if (!res.ok) issues.push(...res.issues);
      else data.milestone_id = res.data;
    }
  }
  if (input.title !== undefined) {
    hasField = true;
    const res = validateString(input.title, 'title', { min: 1, max: TEXT_LIMITS.TASK_TITLE_MAX });
    if (!res.ok) issues.push(...res.issues);
    else data.title = res.data;
  }
  if (input.scheduled_weekdays !== undefined) {
    hasField = true;
    if (input.scheduled_weekdays === null) data.scheduled_weekdays = null;
    else {
      const res = validateScheduledWeekdays(input.scheduled_weekdays, 'scheduled_weekdays');
      if (!res.ok) issues.push(...res.issues);
      else data.scheduled_weekdays = res.data;
    }
  }
  if (input.weekly_target_count !== undefined) {
    hasField = true;
    if (input.weekly_target_count === null) data.weekly_target_count = null;
    else {
      const res = validateWeeklyTargetCount(input.weekly_target_count, 'weekly_target_count');
      if (!res.ok) issues.push(...res.issues);
      else data.weekly_target_count = res.data;
    }
  }
  if (input.due_date !== undefined) {
    hasField = true;
    if (input.due_date === null) data.due_date = null;
    else if (!isValidIsoDate(input.due_date)) addIssue(issues, 'due_date', 'Haqiqiy YYYY-MM-DD sana talab qilinadi');
    else data.due_date = input.due_date;
  }
  if (input.target_amount !== undefined) {
    hasField = true;
    if (input.target_amount === null) data.target_amount = null;
    else {
      const res = validateDecimalNumber(input.target_amount, 'target_amount', { positive: true });
      if (!res.ok) issues.push(...res.issues);
      else data.target_amount = res.data;
    }
  }
  if (input.unit !== undefined) {
    hasField = true;
    if (input.unit === null) data.unit = null;
    else {
      const res = validateString(input.unit, 'unit', { min: 1, max: TEXT_LIMITS.UNIT_MAX });
      if (!res.ok) issues.push(...res.issues);
      else data.unit = res.data;
    }
  }
  if (input.status !== undefined) {
    hasField = true;
    if (!isValidEnum(input.status, TASK_UPDATABLE_STATUSES)) {
      addIssue(issues, 'status', 'status active, paused yoki completed bo‘lishi kerak');
    } else {
      data.status = input.status;
    }
  }
  if (input.sort_order !== undefined) {
    hasField = true;
    if (
      typeof input.sort_order !== 'number' ||
      !Number.isInteger(input.sort_order) ||
      input.sort_order < 0 ||
      input.sort_order > TEXT_LIMITS.SORT_ORDER_MAX
    ) {
      addIssue(issues, 'sort_order', `sort_order 0–${TEXT_LIMITS.SORT_ORDER_MAX} butun son bo‘lishi kerak`);
    } else {
      data.sort_order = input.sort_order;
    }
  }

  if (!hasField) {
    addIssue(issues, '', 'Yangilash uchun kamida bitta maydon yuborilishi kerak');
  }
  if (
    data.scheduled_weekdays != null &&
    data.weekly_target_count != null &&
    data.scheduled_weekdays.length !== data.weekly_target_count
  ) {
    addIssue(issues, 'weekly_target_count', 'weekly_target_count scheduled_weekdays uzunligiga teng bo‘lishi kerak');
  }

  return issues.length > 0 ? fail(issues) : ok(data);
}

export function validateTodayTasksQuery(input = {}) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'Query obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  checkAllowedKeys(input, ['date', 'goal_id'], issues);

  const data = {};
  if (input.date !== undefined) {
    if (!isValidIsoDate(input.date)) addIssue(issues, 'date', 'date YYYY-MM-DD haqiqiy sana bo‘lishi kerak');
    else data.date = input.date;
  }
  if (input.goal_id !== undefined) {
    const res = validateUuid(input.goal_id, 'goal_id');
    if (!res.ok) issues.push(...res.issues);
    else data.goal_id = res.data;
  }

  return issues.length > 0 ? fail(issues) : ok(data);
}

/**
 * Client check-in so'rovi validatori:
 * `entry_type` client tomonidan qabul qilinmaydi — server uni goal/task konfiguratsiyasidan aniqlaydi.
 */
export function validateCreateCheckInRequest(input) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'So‘rov tanasi obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  const allowed = [
    'task_id',
    'status',
    'value_delta',
    'recorded_value',
    'note',
    'occurred_on',
    'idempotency_key',
  ];
  checkAllowedKeys(input, allowed, issues);

  let taskId = null;
  if (input.task_id !== undefined && input.task_id !== null) {
    const tRes = validateUuid(input.task_id, 'task_id');
    if (!tRes.ok) issues.push(...tRes.issues);
    else taskId = tRes.data;
  }

  if (!isValidEnum(input.status, CHECK_IN_STATUSES)) {
    addIssue(issues, 'status', 'status done, partial yoki skipped bo‘lishi kerak');
  }

  let valueDelta = null;
  if (input.value_delta !== undefined && input.value_delta !== null) {
    const dRes = validateDecimalNumber(input.value_delta, 'value_delta', { positive: true });
    if (!dRes.ok) issues.push(...dRes.issues);
    else valueDelta = dRes.data;
  }

  let recordedValue = null;
  if (input.recorded_value !== undefined && input.recorded_value !== null) {
    const rRes = validateDecimalNumber(input.recorded_value, 'recorded_value');
    if (!rRes.ok) issues.push(...rRes.issues);
    else recordedValue = rRes.data;
  }

  let note = null;
  if (input.note !== undefined && input.note !== null) {
    const nRes = normalizeOptionalNullableText(input.note, 'note', TEXT_LIMITS.CHECK_IN_NOTE_MAX);
    if (!nRes.ok) issues.push(...nRes.issues);
    else note = nRes.data;
  }

  if (!isValidIsoDate(input.occurred_on)) {
    addIssue(issues, 'occurred_on', 'occurred_on YYYY-MM-DD haqiqiy sana bo‘lishi kerak');
  }

  const idempRes = validateUuid(input.idempotency_key, 'idempotency_key');
  if (!idempRes.ok) issues.push(...idempRes.issues);

  if (issues.length > 0) {
    return fail(issues);
  }

  if (valueDelta !== null && recordedValue !== null) {
    addIssue(issues, 'recorded_value', 'value_delta va recorded_value bir vaqtda yuborilishi mumkin emas');
  }

  if (input.status === 'skipped') {
    if (valueDelta !== null) addIssue(issues, 'value_delta', 'skipped holatida value_delta null bo‘lishi shart');
    if (recordedValue !== null) addIssue(issues, 'recorded_value', 'skipped holatida recorded_value null bo‘lishi shart');
  }

  if (input.status === 'partial' && recordedValue !== null) {
    addIssue(issues, 'status', 'measurement (recorded_value) uchun partial holati ruxsat etilmaydi');
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  return ok({
    task_id: taskId,
    status: input.status,
    value_delta: valueDelta,
    recorded_value: recordedValue,
    note,
    occurred_on: input.occurred_on,
    idempotency_key: idempRes.data,
  });
}

/**
 * Server goal/task konfiguratsiyasidan `serverEntryType` ni aniqlagandan keyin
 * check-in qiymatlari va statusini qat'iy tekshiradi.
 */
export function validateCheckInForMode(input, serverEntryType) {
  if (!isValidEnum(serverEntryType, METRIC_MODES)) {
    return fail([{ field: 'entry_type', message: 'Noto‘g‘ri server entry_type' }]);
  }

  const baseRes = validateCreateCheckInRequest(input);
  if (!baseRes.ok) {
    return baseRes;
  }

  const data = baseRes.data;
  const issues = [];

  if (serverEntryType === 'cumulative') {
    if (data.recorded_value !== null) {
      addIssue(issues, 'recorded_value', 'cumulative rejimida recorded_value null bo‘lishi shart');
    }
    if ((data.status === 'done' || data.status === 'partial') && (data.value_delta === null || data.value_delta <= 0)) {
      addIssue(issues, 'value_delta', 'cumulative done/partial holatida value_delta > 0 bo‘lishi shart');
    }
  } else if (serverEntryType === 'measurement') {
    if (data.value_delta !== null) {
      addIssue(issues, 'value_delta', 'measurement rejimida value_delta null bo‘lishi shart');
    }
    if (data.status === 'partial') {
      addIssue(issues, 'status', 'measurement rejimida partial holati ruxsat etilmaydi');
    } else if (data.status === 'done' && data.recorded_value === null) {
      addIssue(issues, 'recorded_value', 'measurement done holatida recorded_value majburiy');
    }
  } else if (serverEntryType === 'habit') {
    if (data.value_delta !== null) {
      addIssue(issues, 'value_delta', 'habit rejimida value_delta null bo‘lishi shart');
    }
    if (data.recorded_value !== null) {
      addIssue(issues, 'recorded_value', 'habit rejimida recorded_value null bo‘lishi shart');
    }
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  return ok({ ...data, entry_type: serverEntryType });
}

export function validateUpdateCheckInRequest(input) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'So‘rov tanasi obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  checkAllowedKeys(input, ['status', 'value_delta', 'recorded_value', 'note', 'occurred_on'], issues);

  const data = {};
  let hasField = false;

  if (input.status !== undefined) {
    hasField = true;
    if (!isValidEnum(input.status, CHECK_IN_STATUSES)) {
      addIssue(issues, 'status', 'status done, partial yoki skipped bo‘lishi kerak');
    } else {
      data.status = input.status;
    }
  }
  if (input.value_delta !== undefined) {
    hasField = true;
    if (input.value_delta === null) data.value_delta = null;
    else {
      const res = validateDecimalNumber(input.value_delta, 'value_delta', { positive: true });
      if (!res.ok) issues.push(...res.issues);
      else data.value_delta = res.data;
    }
  }
  if (input.recorded_value !== undefined) {
    hasField = true;
    if (input.recorded_value === null) data.recorded_value = null;
    else {
      const res = validateDecimalNumber(input.recorded_value, 'recorded_value');
      if (!res.ok) issues.push(...res.issues);
      else data.recorded_value = res.data;
    }
  }
  if (input.note !== undefined) {
    hasField = true;
    if (input.note === null) data.note = null;
    else {
      const res = normalizeOptionalNullableText(input.note, 'note', TEXT_LIMITS.CHECK_IN_NOTE_MAX);
      if (!res.ok) issues.push(...res.issues);
      else data.note = res.data;
    }
  }
  if (input.occurred_on !== undefined) {
    hasField = true;
    if (!isValidIsoDate(input.occurred_on)) {
      addIssue(issues, 'occurred_on', 'occurred_on YYYY-MM-DD haqiqiy sana bo‘lishi kerak');
    } else {
      data.occurred_on = input.occurred_on;
    }
  }

  if (!hasField) {
    addIssue(issues, '', 'Yangilash uchun kamida bitta maydon yuborilishi kerak');
  }
  if (
    data.value_delta !== undefined &&
    data.value_delta !== null &&
    data.recorded_value !== undefined &&
    data.recorded_value !== null
  ) {
    addIssue(issues, 'recorded_value', 'value_delta va recorded_value bir vaqtda yuborilishi mumkin emas');
  }
  if (data.status === 'skipped') {
    if (data.value_delta !== undefined && data.value_delta !== null) {
      addIssue(issues, 'value_delta', 'skipped holatida value_delta null bo‘lishi shart');
    }
    if (data.recorded_value !== undefined && data.recorded_value !== null) {
      addIssue(issues, 'recorded_value', 'skipped holatida recorded_value null bo‘lishi shart');
    }
  }
  if (
    data.status === 'partial' &&
    data.recorded_value !== undefined &&
    data.recorded_value !== null
  ) {
    addIssue(issues, 'status', 'measurement (recorded_value) uchun partial holati ruxsat etilmaydi');
  }

  return issues.length > 0 ? fail(issues) : ok(data);
}

export function validateStatsOverviewQuery(input = {}) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'Query obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  checkAllowedKeys(input, ['range'], issues);

  const range = input.range === undefined ? '30d' : input.range;
  if (!isValidEnum(range, STATS_RANGES)) {
    addIssue(issues, 'range', 'range 7d, 30d yoki 90d bo‘lishi kerak');
  }

  return issues.length > 0 ? fail(issues) : ok({ range });
}

export function validateCreateMilestone(input) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'So‘rov tanasi obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  checkAllowedKeys(input, ['goal_id', 'title', 'sort_order', 'target_value', 'target_date'], issues);

  const goalIdRes = validateUuid(input.goal_id, 'goal_id');
  if (!goalIdRes.ok) issues.push(...goalIdRes.issues);

  const titleRes = validateString(input.title, 'title', {
    min: 1,
    max: TEXT_LIMITS.MILESTONE_TITLE_MAX,
  });
  if (!titleRes.ok) issues.push(...titleRes.issues);

  const sortOrder = input.sort_order === undefined ? 0 : input.sort_order;
  if (
    typeof sortOrder !== 'number' ||
    !Number.isInteger(sortOrder) ||
    sortOrder < 0 ||
    sortOrder > TEXT_LIMITS.SORT_ORDER_MAX
  ) {
    addIssue(issues, 'sort_order', `sort_order 0–${TEXT_LIMITS.SORT_ORDER_MAX} butun son bo‘lishi kerak`);
  }

  let targetValue = null;
  if (input.target_value !== undefined && input.target_value !== null) {
    const valRes = validateDecimalNumber(input.target_value, 'target_value');
    if (!valRes.ok) issues.push(...valRes.issues);
    else targetValue = valRes.data;
  }

  let targetDate = null;
  if (input.target_date !== undefined && input.target_date !== null) {
    if (!isValidIsoDate(input.target_date)) {
      addIssue(issues, 'target_date', 'target_date YYYY-MM-DD haqiqiy sana bo‘lishi kerak');
    } else {
      targetDate = input.target_date;
    }
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  return ok({
    goal_id: goalIdRes.data,
    title: titleRes.data,
    sort_order: sortOrder,
    target_value: targetValue,
    target_date: targetDate,
  });
}

export function validateUpdateMilestone(input) {
  if (!isPlainObject(input)) {
    return fail([{ field: '', message: 'So‘rov tanasi obyekt bo‘lishi kerak' }]);
  }

  const issues = [];
  checkAllowedKeys(input, ['title', 'sort_order', 'target_value', 'target_date', 'status'], issues);

  const data = {};
  let hasField = false;

  if (input.title !== undefined) {
    hasField = true;
    const res = validateString(input.title, 'title', {
      min: 1,
      max: TEXT_LIMITS.MILESTONE_TITLE_MAX,
    });
    if (!res.ok) issues.push(...res.issues);
    else data.title = res.data;
  }

  if (input.sort_order !== undefined) {
    hasField = true;
    if (
      typeof input.sort_order !== 'number' ||
      !Number.isInteger(input.sort_order) ||
      input.sort_order < 0 ||
      input.sort_order > TEXT_LIMITS.SORT_ORDER_MAX
    ) {
      addIssue(issues, 'sort_order', `sort_order 0–${TEXT_LIMITS.SORT_ORDER_MAX} butun son bo‘lishi kerak`);
    } else {
      data.sort_order = input.sort_order;
    }
  }

  if (input.target_value !== undefined) {
    hasField = true;
    if (input.target_value === null) {
      data.target_value = null;
    } else {
      const res = validateDecimalNumber(input.target_value, 'target_value');
      if (!res.ok) issues.push(...res.issues);
      else data.target_value = res.data;
    }
  }

  if (input.target_date !== undefined) {
    hasField = true;
    if (input.target_date === null) {
      data.target_date = null;
    } else if (!isValidIsoDate(input.target_date)) {
      addIssue(issues, 'target_date', 'target_date YYYY-MM-DD haqiqiy sana bo‘lishi kerak');
    } else {
      data.target_date = input.target_date;
    }
  }

  if (input.status !== undefined) {
    hasField = true;
    if (!isValidEnum(input.status, MILESTONE_STATUSES)) {
      addIssue(issues, 'status', 'status pending, in_progress, completed yoki skipped bo‘lishi kerak');
    } else {
      data.status = input.status;
    }
  }

  if (!hasField) {
    addIssue(issues, '', 'Yangilash uchun kamida bitta maydon yuborilishi kerak');
  }

  return issues.length > 0 ? fail(issues) : ok(data);
}

/**
 * Maqsadni tahrirlashda mavjud DB qatori bilan birlashtirilgan invariantlarni tekshiradi.
 */
export function validateResolvedUpdateGoal(patchInput, existingGoal) {
  const baseRes = validateUpdateGoal(patchInput);
  if (!baseRes.ok) {
    return baseRes;
  }

  const patch = baseRes.data;
  const issues = [];

  const startValue =
    typeof existingGoal.start_value === 'number'
      ? existingGoal.start_value
      : fromScaledInt(existingGoal.start_value_x100);
  const currentTargetValue =
    typeof existingGoal.target_value === 'number'
      ? existingGoal.target_value
      : fromScaledInt(existingGoal.target_value_x100);

  const mergedTargetValue = patch.target_value !== undefined ? patch.target_value : currentTargetValue;
  const mergedDeadlineDate =
    patch.deadline_date !== undefined ? patch.deadline_date : existingGoal.deadline_date;

  if (mergedDeadlineDate < existingGoal.start_date) {
    addIssue(issues, 'deadline_date', 'deadline_date start_date dan oldin bo‘lishi mumkin emas');
  }

  if (existingGoal.metric_direction === 'increase' && mergedTargetValue <= startValue) {
    addIssue(issues, 'target_value', 'increase yo‘nalishida target_value start_value dan katta bo‘lishi kerak');
  }

  if (existingGoal.metric_direction === 'decrease' && mergedTargetValue >= startValue) {
    addIssue(issues, 'target_value', 'decrease yo‘nalishida target_value start_value dan kichik bo‘lishi kerak');
  }

  if (
    existingGoal.metric_mode === 'habit' &&
    (mergedTargetValue < 1 || !Number.isInteger(mergedTargetValue))
  ) {
    addIssue(issues, 'target_value', 'habit rejimida target_value 1 dan katta yoki teng butun son bo‘lishi kerak');
  }

  if (
    (existingGoal.goal_type === 'savings' || existingGoal.goal_type === 'business') &&
    mergedTargetValue < 0
  ) {
    addIssue(issues, 'target_value', `${existingGoal.goal_type} target_value manfiy bo‘lmasligi kerak`);
  }

  if (existingGoal.goal_type === 'weight') {
    const normalizedUnit = String(existingGoal.unit || '').toLowerCase();
    const limits = WEIGHT_LIMITS[normalizedUnit];
    if (limits && (mergedTargetValue < limits.min || mergedTargetValue > limits.max)) {
      addIssue(
        issues,
        'target_value',
        `weight target_value ${limits.min}–${limits.max} ${normalizedUnit} oralig‘ida bo‘lishi kerak`,
      );
    }
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  return ok({
    patch,
    merged: {
      target_value: mergedTargetValue,
      deadline_date: mergedDeadlineDate,
    },
  });
}

/**
 * Vazifani tahrirlashda mavjud DB qatori bilan birlashtirilgan jadval qoidalarini tekshiradi.
 */
export function validateResolvedUpdateTask(patchInput, existingTask) {
  const baseRes = validateUpdateTask(patchInput);
  if (!baseRes.ok) {
    return baseRes;
  }

  const patch = baseRes.data;
  const issues = [];

  const mergedWeekdays =
    patch.scheduled_weekdays !== undefined
      ? patch.scheduled_weekdays
      : (existingTask.scheduled_weekdays ?? null);
  const mergedWeeklyTarget =
    patch.weekly_target_count !== undefined
      ? patch.weekly_target_count
      : (existingTask.weekly_target_count ?? null);
  const mergedDueDate =
    patch.due_date !== undefined ? patch.due_date : (existingTask.due_date ?? null);

  const hasWeekdays = mergedWeekdays !== null;
  const hasWeeklyTarget = mergedWeeklyTarget !== null;
  const hasDueDate = mergedDueDate !== null;

  if (existingTask.recurrence_type === 'once') {
    if (hasWeekdays) {
      addIssue(issues, 'scheduled_weekdays', 'once vazifada scheduled_weekdays ishlatilmaydi');
    }
    if (hasWeeklyTarget) {
      addIssue(issues, 'weekly_target_count', 'once vazifada weekly_target_count ishlatilmaydi');
    }
  } else if (existingTask.recurrence_type === 'daily') {
    if (hasWeekdays) {
      addIssue(issues, 'scheduled_weekdays', 'daily vazifada scheduled_weekdays ishlatilmaydi');
    }
    if (hasWeeklyTarget) {
      addIssue(issues, 'weekly_target_count', 'daily vazifada weekly_target_count ishlatilmaydi');
    }
    if (hasDueDate) {
      addIssue(issues, 'due_date', 'daily vazifada due_date ishlatilmaydi');
    }
  } else if (existingTask.recurrence_type === 'weekly') {
    if (!hasWeekdays && !hasWeeklyTarget) {
      addIssue(
        issues,
        'scheduled_weekdays',
        'weekly vazifada scheduled_weekdays yoki weekly_target_count dan kamida biri bo‘lishi shart',
      );
    }
    if (hasWeekdays && hasWeeklyTarget && mergedWeekdays.length !== mergedWeeklyTarget) {
      addIssue(
        issues,
        'weekly_target_count',
        'weekly_target_count scheduled_weekdays uzunligiga teng bo‘lishi kerak',
      );
    }
    if (hasDueDate) {
      addIssue(issues, 'due_date', 'weekly vazifada due_date ishlatilmaydi');
    }
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  return ok({
    patch,
    merged: {
      scheduled_weekdays: mergedWeekdays,
      weekly_target_count: mergedWeeklyTarget,
      due_date: mergedDueDate,
    },
  });
}

/**
 * Check-in tahrirlashda mavjud qator va server aniqlagan entry_type bo'yicha to'liq
 * yakuniy holatni tekshiradi.
 */
export function validateResolvedUpdateCheckIn(patchInput, existingCheckIn, goalContext = null) {
  const baseRes = validateUpdateCheckInRequest(patchInput);
  if (!baseRes.ok) {
    return baseRes;
  }

  const patch = baseRes.data;
  const entryType = existingCheckIn.entry_type;
  if (!isValidEnum(entryType, METRIC_MODES)) {
    return fail([{ field: 'entry_type', message: 'Noto‘g‘ri server entry_type' }]);
  }

  const existingDelta =
    existingCheckIn.value_delta !== undefined
      ? existingCheckIn.value_delta
      : existingCheckIn.value_delta_x100 != null
        ? fromScaledInt(existingCheckIn.value_delta_x100)
        : null;
  const existingRecorded =
    existingCheckIn.recorded_value !== undefined
      ? existingCheckIn.recorded_value
      : existingCheckIn.recorded_value_x100 != null
        ? fromScaledInt(existingCheckIn.recorded_value_x100)
        : null;

  const resolvedStatus = patch.status !== undefined ? patch.status : existingCheckIn.status;
  let resolvedDelta = patch.value_delta !== undefined ? patch.value_delta : existingDelta;
  let resolvedRecorded =
    patch.recorded_value !== undefined ? patch.recorded_value : existingRecorded;
  const resolvedOccurredOn =
    patch.occurred_on !== undefined ? patch.occurred_on : existingCheckIn.occurred_on;
  const resolvedNote = patch.note !== undefined ? patch.note : (existingCheckIn.note ?? null);

  // Status 'skipped' ga o'tkazilganda va raqamli qiymatlar patchda berilmagan bo'lsa,
  // DB CHECK invariantiga mos holda avtomatik tozalanadi.
  if (
    patch.status === 'skipped' &&
    patch.value_delta === undefined &&
    patch.recorded_value === undefined
  ) {
    resolvedDelta = null;
    resolvedRecorded = null;
  }

  const issues = [];

  if (entryType === 'cumulative') {
    if (resolvedRecorded !== null) {
      addIssue(issues, 'recorded_value', 'cumulative rejimida recorded_value null bo‘lishi shart');
    }
    if (resolvedStatus === 'done' || resolvedStatus === 'partial') {
      if (resolvedDelta === null || resolvedDelta <= 0) {
        addIssue(issues, 'value_delta', 'cumulative done/partial holatida value_delta > 0 bo‘lishi shart');
      }
    } else if (resolvedDelta !== null) {
      addIssue(issues, 'value_delta', 'skipped holatida value_delta null bo‘lishi shart');
    }
  } else if (entryType === 'measurement') {
    if (resolvedDelta !== null) {
      addIssue(issues, 'value_delta', 'measurement rejimida value_delta null bo‘lishi shart');
    }
    if (resolvedStatus === 'partial') {
      addIssue(issues, 'status', 'measurement rejimida partial holati ruxsat etilmaydi');
    } else if (resolvedStatus === 'done') {
      if (resolvedRecorded === null) {
        addIssue(issues, 'recorded_value', 'measurement done holatida recorded_value majburiy');
      } else if (goalContext && goalContext.goal_type === 'weight') {
        const normalizedUnit = String(goalContext.unit || '').toLowerCase();
        const limits = WEIGHT_LIMITS[normalizedUnit];
        if (limits && (resolvedRecorded < limits.min || resolvedRecorded > limits.max)) {
          addIssue(
            issues,
            'recorded_value',
            `weight recorded_value ${limits.min}–${limits.max} ${normalizedUnit} oralig‘ida bo‘lishi kerak`,
          );
        }
      }
    } else if (resolvedRecorded !== null) {
      addIssue(issues, 'recorded_value', 'skipped holatida recorded_value null bo‘lishi shart');
    }
  } else if (entryType === 'habit') {
    if (resolvedDelta !== null) {
      addIssue(issues, 'value_delta', 'habit rejimida value_delta null bo‘lishi shart');
    }
    if (resolvedRecorded !== null) {
      addIssue(issues, 'recorded_value', 'habit rejimida recorded_value null bo‘lishi shart');
    }
  }

  if (issues.length > 0) {
    return fail(issues);
  }

  return ok({
    patch,
    resolved: {
      status: resolvedStatus,
      value_delta: resolvedDelta,
      recorded_value: resolvedRecorded,
      occurred_on: resolvedOccurredOn,
      note: resolvedNote,
    },
  });
}
