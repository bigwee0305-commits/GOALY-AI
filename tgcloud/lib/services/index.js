import { createTgCloudAdapters } from '../adapters/index.js';
import { createServicesWithAdapters } from './container.js';

export { createAuthService, toPublicUser } from './auth-service.js';
export { createCheckInService } from './check-in-service.js';
export {
  createGoalService,
  toPublicCheckIn,
  toPublicGoal,
  toPublicMilestone,
  toPublicTask,
} from './goal-service.js';
export { createReminderService } from './reminder-service.js';
export { createStatsService } from './stats-service.js';
export { createTaskService } from './task-service.js';
export { createServicesWithAdapters } from './container.js';

/**
 * To'liq servis konteynerini yaratadi (adapterlar inject qilinadi — testlarda
 * real SQLite 3, Telegram Serverless cloud muhitida esa rasmiy SDK ishlatiladi).
 */
export function createServices(adapterOverrides = {}, { planningRegistry } = {}) {
  const adapters = createTgCloudAdapters(adapterOverrides);
  return createServicesWithAdapters(adapters, { planningRegistry });
}
