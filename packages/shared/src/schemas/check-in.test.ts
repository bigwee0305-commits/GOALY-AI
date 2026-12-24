import { describe, expect, it } from 'vitest';
import {
  createCheckInRequestSchema,
  createModeScopedCheckInSchema,
  resolvedCheckInInputSchema,
  updateCheckInRequestSchema,
} from './check-in.js';

const TASK_ID = '550e8400-e29b-41d4-a716-446655440000';
const IDEMPOTENCY_KEY = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('check-in schemas', () => {
  describe('client request contract (createCheckInRequestSchema)', () => {
    it('accepts valid client payload without entry_type and enforces mandatory UUID idempotency_key', () => {
      const result = createCheckInRequestSchema.safeParse({
        task_id: TASK_ID,
        status: 'done',
        value_delta: 20,
        occurred_on: '2026-12-24',
        idempotency_key: IDEMPOTENCY_KEY,
        note: '2-bob tugadi',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.recorded_value).toBeNull();
      }

      // missing idempotency_key
      expect(
        createCheckInRequestSchema.safeParse({
          status: 'done',
          value_delta: 20,
          occurred_on: '2026-12-24',
        }).success,
      ).toBe(false);

      // non-UUID idempotency_key
      expect(
        createCheckInRequestSchema.safeParse({
          status: 'done',
          value_delta: 20,
          occurred_on: '2026-12-24',
          idempotency_key: 'not-a-uuid',
        }).success,
      ).toBe(false);
    });

    it('rejects client-supplied entry_type to prevent client spoofing', () => {
      expect(
        createCheckInRequestSchema.safeParse({
          entry_type: 'cumulative',
          status: 'done',
          value_delta: 10,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);
    });

    it('rejects both value_delta and recorded_value together, and numeric values on skipped', () => {
      expect(
        createCheckInRequestSchema.safeParse({
          status: 'done',
          value_delta: 10,
          recorded_value: 80,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);

      expect(
        createCheckInRequestSchema.safeParse({
          status: 'skipped',
          value_delta: 5,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);

      expect(
        createCheckInRequestSchema.safeParse({
          status: 'skipped',
          recorded_value: 80,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);
    });
  });

  describe('server-resolved mode validation (cumulative, measurement, habit)', () => {
    it('validates cumulative check-in rules', () => {
      const cumulativeSchema = createModeScopedCheckInSchema('cumulative');

      // done and partial require value_delta > 0 and recorded_value = null
      expect(
        cumulativeSchema.safeParse({
          status: 'done',
          value_delta: 18.5,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(true);

      expect(
        cumulativeSchema.safeParse({
          status: 'partial',
          value_delta: 5,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(true);

      expect(
        cumulativeSchema.safeParse({
          status: 'skipped',
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(true);

      // invalid cumulative cases
      expect(
        cumulativeSchema.safeParse({
          status: 'done',
          value_delta: null,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);

      expect(
        cumulativeSchema.safeParse({
          status: 'done',
          value_delta: 0,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);

      expect(
        cumulativeSchema.safeParse({
          status: 'done',
          value_delta: -10,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);

      expect(
        cumulativeSchema.safeParse({
          status: 'done',
          recorded_value: 20,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);
    });

    it('validates measurement check-in rules and rejects measurement + partial', () => {
      const measurementSchema = createModeScopedCheckInSchema('measurement');

      expect(
        measurementSchema.safeParse({
          status: 'done',
          recorded_value: 84.25,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(true);

      expect(
        measurementSchema.safeParse({
          status: 'skipped',
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(true);

      // measurement + partial must be rejected even with null values
      expect(
        measurementSchema.safeParse({
          status: 'partial',
          recorded_value: 84.25,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);

      expect(
        measurementSchema.safeParse({
          status: 'partial',
          recorded_value: null,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);

      // measurement + done requires recorded_value
      expect(
        measurementSchema.safeParse({
          status: 'done',
          recorded_value: null,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);

      // measurement forbids value_delta
      expect(
        measurementSchema.safeParse({
          status: 'done',
          value_delta: 2,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);
    });

    it('validates habit check-in rules (numeric values must always be null)', () => {
      const habitSchema = createModeScopedCheckInSchema('habit');

      for (const status of ['done', 'partial', 'skipped'] as const) {
        expect(
          habitSchema.safeParse({
            status,
            occurred_on: '2026-12-24',
            idempotency_key: IDEMPOTENCY_KEY,
          }).success,
        ).toBe(true);
      }

      expect(
        habitSchema.safeParse({
          status: 'done',
          value_delta: 1,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);

      expect(
        habitSchema.safeParse({
          status: 'done',
          recorded_value: 1,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(false);
    });

    it('validates resolvedCheckInInputSchema directly', () => {
      expect(
        resolvedCheckInInputSchema.safeParse({
          entry_type: 'measurement',
          task_id: null,
          status: 'done',
          value_delta: null,
          recorded_value: 79.8,
          occurred_on: '2026-12-24',
          idempotency_key: IDEMPOTENCY_KEY,
        }).success,
      ).toBe(true);
    });
  });

  describe('updateCheckInRequestSchema', () => {
    it('accepts valid partial edits and rejects invalid combinations', () => {
      expect(updateCheckInRequestSchema.safeParse({ value_delta: 15, note: 'Tuzatildi' }).success).toBe(
        true,
      );
      expect(updateCheckInRequestSchema.safeParse({ status: 'skipped', value_delta: null }).success).toBe(
        true,
      );
      expect(updateCheckInRequestSchema.safeParse({}).success).toBe(false);
      expect(
        updateCheckInRequestSchema.safeParse({ value_delta: 10, recorded_value: 80 }).success,
      ).toBe(false);
      expect(
        updateCheckInRequestSchema.safeParse({ status: 'partial', recorded_value: 80 }).success,
      ).toBe(false);
      expect(
        updateCheckInRequestSchema.safeParse({ status: 'skipped', value_delta: 5 }).success,
      ).toBe(false);
    });
  });
});
