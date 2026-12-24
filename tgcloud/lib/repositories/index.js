import { createCheckInRepository } from './check-in-repository.js';
import { createGoalRepository } from './goal-repository.js';
import { createMilestoneRepository } from './milestone-repository.js';
import { createReminderRepository } from './reminder-repository.js';
import { createTaskRepository } from './task-repository.js';
import { createUserRepository } from './user-repository.js';

export { createCheckInRepository, mapCheckInRow } from './check-in-repository.js';
export {
  createGoalRepository,
  decodeGoalCursor,
  encodeGoalCursor,
  mapGoalRow,
} from './goal-repository.js';
export { createMilestoneRepository, mapMilestoneRow } from './milestone-repository.js';
export { createReminderRepository, mapReminderRow } from './reminder-repository.js';
export { createTaskRepository, mapTaskRow } from './task-repository.js';
export { createUserRepository, mapUserRow } from './user-repository.js';

export function createRepositories(db) {
  return {
    users: createUserRepository(db),
    goals: createGoalRepository(db),
    milestones: createMilestoneRepository(db),
    tasks: createTaskRepository(db),
    checkIns: createCheckInRepository(db),
    reminders: createReminderRepository(db),
  };
}
