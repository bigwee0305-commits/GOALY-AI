import { createTaskRunner } from '../lib/entrypoint-runtime.js';
import { taskDefinitions } from '../lib/tasks/definitions.js';

// Background task (at-most-once, retry yo'q) - logika Phase 3 servislarida.
export default createTaskRunner(taskDefinitions.reminderDispatcher);
