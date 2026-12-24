/**
 * Mini App endpoint ta'riflari (`tgcloud/lib/endpoints/definitions.js`).
 *
 * Har bir ta'rif faqat Phase 3 servislariga delegatsiya qiladi — biznes logika yo'q.
 * Autentifikatsiya `createEndpointRunner` ichida faqat `ctx.initData.user` orqali bajariladi;
 * client yuborgan `user_id` / `telegram_id` e'tiborga olinmaydi.
 * Validatsiya, ownership va xatolar (EndpointError) servis qatlamida.
 */

function splitId(input, key) {
  const { [key]: id, ...rest } = input;
  return { id, rest };
}

export const endpointDefinitions = Object.freeze({
  getProfile: ({ user, services }) => services.auth.getProfile(user.id),
  updateSettings: ({ input, user, services }) => services.auth.updateSettings(user.id, input),

  listGoals: ({ input, user, services }) => services.goals.listGoals(user, input),
  createGoal: ({ input, user, services }) => services.goals.createGoal(user, input),
  getGoal: ({ input, user, services }) => services.goals.getGoalDetail(user, input.goal_id),
  updateGoal: ({ input, user, services }) => {
    const { id, rest } = splitId(input, 'goal_id');
    return services.goals.updateGoal(user, id, rest);
  },
  deleteGoal: ({ input, user, services }) => services.goals.archiveGoal(user, input.goal_id),

  createMilestone: ({ input, user, services }) => services.goals.createMilestone(user, input),
  updateMilestone: ({ input, user, services }) => {
    const { id, rest } = splitId(input, 'milestone_id');
    return services.goals.updateMilestone(user, id, rest);
  },
  deleteMilestone: ({ input, user, services }) =>
    services.goals.deleteMilestone(user, input.milestone_id),

  getTodayTasks: ({ input, user, services }) => services.tasks.getTodayTasks(user, input),
  createTask: ({ input, user, services }) => services.tasks.createTask(user, input),
  updateTask: ({ input, user, services }) => {
    const { id, rest } = splitId(input, 'task_id');
    return services.tasks.updateTask(user, id, rest);
  },
  deleteTask: ({ input, user, services }) => services.tasks.archiveTask(user, input.task_id),

  createCheckIn: ({ input, user, services }) => {
    const { id, rest } = splitId(input, 'goal_id');
    return services.checkIns.createCheckIn(user, id, rest);
  },
  updateCheckIn: ({ input, user, services }) => {
    const { id, rest } = splitId(input, 'check_in_id');
    return services.checkIns.updateCheckIn(user, id, rest);
  },
  voidCheckIn: ({ input, user, services }) =>
    services.checkIns.voidCheckIn(user, input.check_in_id),

  getStats: ({ input, user, services }) => services.stats.getOverview(user, input),
});

export const ENDPOINT_NAMES = Object.freeze(Object.keys(endpointDefinitions));
