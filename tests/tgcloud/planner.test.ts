import { describe, expect, it } from 'vitest';
import {
  createPlanningEngineRegistry,
  generateRuleBasedPlan,
} from '../../tgcloud/lib/domain/planner.js';
import { isEndpointError } from '../../tgcloud/lib/errors.js';
import { validateCreateMilestone, validateCreateTask } from '../../tgcloud/lib/validation.js';

const GOAL_ID = '550e8400-e29b-41d4-a716-446655440000';

describe('tgcloud/lib/domain/planner.js — deterministic MVP planning engine', () => {
  it('generates valid, schema-compliant plans for all 7 goal types with required safety notices', () => {
    const goals = [
      {
        title: 'Zaxira jamg‘armasi',
        goal_type: 'savings',
        metric_mode: 'cumulative',
        metric_direction: 'increase',
        unit: 'UZS',
        start_value: 0,
        target_value: 12000000,
        start_date: '2026-12-25',
        deadline_date: '2027-06-25',
        planning_config: { cadence: 'weekly', preferred_weekdays: [5] },
      },
      {
        title: 'Kitob o‘qish',
        goal_type: 'reading',
        metric_mode: 'cumulative',
        metric_direction: 'increase',
        unit: 'pages',
        start_value: 0,
        target_value: 450,
        start_date: '2026-12-25',
        deadline_date: '2027-01-25',
        planning_config: { days_per_week: 6 },
      },
      {
        title: 'Vazn kuzatuvi',
        goal_type: 'weight',
        metric_mode: 'measurement',
        metric_direction: 'decrease',
        unit: 'kg',
        start_value: 88,
        target_value: 80,
        start_date: '2026-12-25',
        deadline_date: '2027-04-25',
      },
      {
        title: 'Ingliz tili',
        goal_type: 'language',
        metric_mode: 'cumulative',
        metric_direction: 'increase',
        unit: 'words',
        start_value: 0,
        target_value: 600,
        start_date: '2026-12-25',
        deadline_date: '2027-03-25',
        planning_config: { preferred_weekdays: [1, 2, 3, 4, 5], review_weekday: 7 },
      },
      {
        title: '10 km yugurish',
        goal_type: 'running',
        metric_mode: 'measurement',
        metric_direction: 'increase',
        unit: 'km',
        start_value: 2.5,
        target_value: 10,
        start_date: '2026-12-25',
        deadline_date: '2027-03-25',
        planning_config: { preferred_weekdays: [1, 3, 5], session_target: 4 },
      },
      {
        title: 'MVP ishga tushirish',
        goal_type: 'business',
        metric_mode: 'cumulative',
        metric_direction: 'increase',
        unit: 'tasks',
        start_value: 0,
        target_value: 10,
        start_date: '2026-12-25',
        deadline_date: '2027-02-25',
        planning_config: {
          initial_milestones: [{ title: 'Beta reliz', target_date: '2027-02-01' }],
          initial_tasks: [{ title: 'Landing sahifa', due_date: '2027-01-15', target_amount: 1 }],
        },
      },
      {
        title: '30 kunlik odat',
        goal_type: 'custom',
        metric_mode: 'habit',
        metric_direction: 'increase',
        unit: 'days',
        start_value: 0,
        target_value: 30,
        start_date: '2026-12-25',
        deadline_date: '2027-01-31',
      },
    ];

    for (const goal of goals) {
      const plan = generateRuleBasedPlan(goal);
      expect(plan.milestones.length).toBeGreaterThanOrEqual(1);
      expect(plan.tasks.length).toBeGreaterThanOrEqual(1);

      // Every generated milestone and task passes strict runtime validation
      for (const m of plan.milestones) {
        expect(validateCreateMilestone({ goal_id: GOAL_ID, ...m }).ok).toBe(true);
      }
      for (const t of plan.tasks) {
        expect(validateCreateTask({ goal_id: GOAL_ID, ...t }).ok).toBe(true);
      }

      if (goal.goal_type === 'weight') {
        expect(plan.notices.some((n) => /tibbiy tavsiya emas/i.test(n))).toBe(true);
      }
      if (goal.goal_type === 'running') {
        expect(plan.notices.some((n) => /shaxsiy holatingizga moslang/i.test(n))).toBe(true);
      }
    }
  });

  it('rejects planning_mode=ai in MVP registry while keeping pluggable adapter slot', () => {
    const registry = createPlanningEngineRegistry();
    expect(registry.resolve('rule-based').mode).toBe('rule-based');

    try {
      registry.resolve('ai');
      expect.unreachable('MVP registry must reject ai planning_mode');
    } catch (err) {
      expect(isEndpointError(err)).toBe(true);
    }

    const customAi = { mode: 'ai', generatePlan: () => ({ milestones: [], tasks: [], notices: [] }) };
    const withAi = createPlanningEngineRegistry({ aiEngine: customAi });
    expect(withAi.resolve('ai')).toBe(customAi);
  });
});
