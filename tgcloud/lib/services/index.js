import { createTgCloudAdapters } from '../adapters/index.js';
import { createPlanningEngineRegistry } from '../domain/planner.js';
import { createRepositories } from '../repositories/index.js';
import { createAuthService } from './auth-service.js';
import { createCheckInService } from './check-in-service.js';
import { createGoalService } from './goal-service.js';
import { createReminderService } from './reminder-service.js';
import { createStatsService } from './stats-service.js';
import { createTaskService } from './task-service.js';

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

/**
 * To'liq servis konteynerini yaratadi (adapterlar inject qilinadi — testlarda
 * real SQLite 3, Telegram Serverless cloud muhitida esa rasmiy SDK ishlatiladi).
 */
export function createServices(adapterOverrides = {}, { planningRegistry } = {}) {
  const adapters = createTgCloudAdapters(adapterOverrides);
  const repos = createRepositories(adapters.db);
  const registry = planningRegistry ?? createPlanningEngineRegistry();

  const auth = createAuthService({
    repos,
    clock: adapters.clock,
    idGenerator: adapters.idGenerator,
  });
  const goals = createGoalService({
    repos,
    clock: adapters.clock,
    idGenerator: adapters.idGenerator,
    planningRegistry: registry,
  });
  const tasks = createTaskService({
    repos,
    clock: adapters.clock,
    idGenerator: adapters.idGenerator,
  });
  const checkIns = createCheckInService({
    repos,
    clock: adapters.clock,
    idGenerator: adapters.idGenerator,
  });
  const stats = createStatsService({
    repos,
    taskService: tasks,
    clock: adapters.clock,
  });
  const reminders = createReminderService({
    repos,
    botApi: adapters.botApi,
    taskService: tasks,
    statsService: stats,
    clock: adapters.clock,
    idGenerator: adapters.idGenerator,
  });

  return {
    adapters,
    repos,
    auth,
    goals,
    tasks,
    checkIns,
    stats,
    reminders,
  };
}
