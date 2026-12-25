import { createPlanningEngineRegistry } from '../domain/planner.js';
import { createRepositories } from '../repositories/index.js';
import { createAuthService } from './auth-service.js';
import { createCheckInService } from './check-in-service.js';
import { createGoalService } from './goal-service.js';
import { createReminderService } from './reminder-service.js';
import { createStatsService } from './stats-service.js';
import { createTaskService } from './task-service.js';

export function createServicesWithAdapters(adapters, { planningRegistry } = {}) {
  const repos = createRepositories(adapters.db);
  const registry = planningRegistry ?? createPlanningEngineRegistry();

  const auth = createAuthService({ repos, clock: adapters.clock, idGenerator: adapters.idGenerator });
  const goals = createGoalService({
    repos,
    clock: adapters.clock,
    idGenerator: adapters.idGenerator,
    planningRegistry: registry,
  });
  const tasks = createTaskService({ repos, clock: adapters.clock, idGenerator: adapters.idGenerator });
  const checkIns = createCheckInService({ repos, clock: adapters.clock, idGenerator: adapters.idGenerator });
  const stats = createStatsService({ repos, taskService: tasks, clock: adapters.clock });
  const reminders = createReminderService({
    repos,
    botApi: adapters.botApi,
    taskService: tasks,
    statsService: stats,
    clock: adapters.clock,
    idGenerator: adapters.idGenerator,
  });

  return { adapters, repos, auth, goals, tasks, checkIns, stats, reminders };
}
