import { tasks as sdkTasksDefault } from 'sdk';

/**
 * Telegram Serverless Background Tasks Adapter (`tgcloud/lib/adapters/tasks.js`).
 *
 * Rasmiy `tgcloud-sdk.md` cheklovlari:
 * - `delay` — butun soniya (`0..86400`, maksimal 24 soat);
 * - `at` — unix soniya (millisekund EMAS) yoki `Date` (maksimal 24 soat oldinga);
 * - `delay` va `at` bir vaqtda berilmaydi;
 * - Bitta modul ishga tushishida maksimal 10 ta enqueue;
 * - `input` — plain JSON obyekt;
 * - Task at-most-once bajariladi, avtomatik retry yo'q.
 */

const TASK_NAME_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_TASK_HORIZON_SECONDS = 86400;
const DEFAULT_MAX_ENQUEUES_PER_RUN = 10;

function isPlainObject(value) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function createTgCloudTasksAdapter(
  sdkTasks = sdkTasksDefault,
  { maxEnqueuesPerRun = DEFAULT_MAX_ENQUEUES_PER_RUN, nowUnixSeconds = () => Math.floor(Date.now() / 1000) } = {},
) {
  let enqueuedInRun = 0;

  return {
    get enqueuedCount() {
      return enqueuedInRun;
    },

    async enqueue(name, input = {}, options) {
      if (typeof name !== 'string' || !TASK_NAME_REGEX.test(name)) {
        throw new TypeError(`Noto‘g‘ri task nomi: ${String(name)}`);
      }
      if (!isPlainObject(input)) {
        throw new TypeError('Task input plain JSON obyekt bo‘lishi kerak');
      }
      if (enqueuedInRun >= maxEnqueuesPerRun) {
        throw new RangeError(`Bitta ishga tushishda maksimal ${maxEnqueuesPerRun} ta task enqueue qilinishi mumkin`);
      }

      let normalizedOptions;
      if (options !== undefined) {
        if (!isPlainObject(options)) {
          throw new TypeError('Task options plain obyekt bo‘lishi kerak');
        }
        const hasDelay = options.delay !== undefined;
        const hasAt = options.at !== undefined;
        if (hasDelay && hasAt) {
          throw new TypeError('delay va at bir vaqtda berilishi mumkin emas');
        }

        if (hasDelay) {
          if (
            typeof options.delay !== 'number' ||
            !Number.isInteger(options.delay) ||
            options.delay < 0 ||
            options.delay > MAX_TASK_HORIZON_SECONDS
          ) {
            throw new RangeError(`delay 0..${MAX_TASK_HORIZON_SECONDS} butun soniya bo‘lishi kerak`);
          }
          normalizedOptions = { delay: options.delay };
        } else if (hasAt) {
          let atSec;
          if (options.at instanceof Date) {
            if (Number.isNaN(options.at.getTime())) {
              throw new TypeError('at uchun haqiqiy Date talab qilinadi');
            }
            atSec = Math.floor(options.at.getTime() / 1000);
          } else if (typeof options.at === 'number' && Number.isInteger(options.at)) {
            if (options.at >= 1e12) {
              throw new TypeError('at millisekund emas, unix soniya bo‘lishi kerak (AT_MILLISECONDS)');
            }
            atSec = options.at;
          } else {
            throw new TypeError('at unix soniya yoki Date bo‘lishi kerak');
          }

          if (atSec - nowUnixSeconds() > MAX_TASK_HORIZON_SECONDS) {
            throw new RangeError('Task 24 soatdan ortiq oldinga rejalashtirilishi mumkin emas');
          }
          normalizedOptions = { at: atSec };
        }
      }

      if (normalizedOptions) {
        await sdkTasks.enqueue(name, input, normalizedOptions);
      } else {
        await sdkTasks.enqueue(name, input);
      }
      enqueuedInRun += 1;
    },
  };
}
