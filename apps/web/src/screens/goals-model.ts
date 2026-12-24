import type { GoalSummary } from '@goaly/shared';

export function isGoalListEmpty(
  loading: boolean,
  error: string,
  goals: readonly GoalSummary[],
): boolean {
  return !loading && !error && goals.length === 0;
}

export function createSubmissionGuard() {
  let submitting = false;
  return async function run<T>(operation: () => Promise<T>): Promise<T | undefined> {
    if (submitting) return undefined;
    submitting = true;
    try {
      return await operation();
    } finally {
      submitting = false;
    }
  };
}

export function createRequestSequence() {
  let current = 0;
  return {
    next: () => ++current,
    isCurrent: (request: number) => request === current,
  };
}
