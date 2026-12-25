import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeBoolean, decodeJson, encodeBoolean, encodeJson } from './codecs.js';
import { first, run, type D1Database, type D1Result, type D1Statement, type SqlValue } from './d1.js';
import { createCheckInRepository, createGoalRepository, createMilestoneRepository, createReminderRepository, createTaskRepository, createUserRepository } from './repositories.js';

const root = resolve(import.meta.dirname, '../../migrations/d1/0001_initial.sql');
let db: D1Database;
let sqlite: DatabaseSync;
const now = '2026-12-25T10:00:00.000Z';

class LocalStatement implements D1Statement {
  private values: SqlValue[] = [];
  constructor(private readonly connection: DatabaseSync, private readonly sql: string) {}
  bind(...values: SqlValue[]): D1Statement { this.values = values; return this; }
  async all<T>(): Promise<D1Result<T>> {
    const results = this.connection.prepare(this.sql).all(...this.values) as T[];
    return { results, success: true };
  }
  async first<T>(): Promise<T | null> { return (this.connection.prepare(this.sql).get(...this.values) as T | undefined) ?? null; }
  async run<T>(): Promise<D1Result<T>> {
    const prepared = this.connection.prepare(this.sql);
    const results = /\bRETURNING\b/i.test(this.sql) ? prepared.all(...this.values) as T[] : [];
    if (!/\bRETURNING\b/i.test(this.sql)) prepared.run(...this.values);
    return { results, success: true };
  }
}
class LocalDatabase implements D1Database {
  constructor(private readonly connection: DatabaseSync) {}
  prepare(sql: string): D1Statement { return new LocalStatement(this.connection, sql); }
  async batch<T>(statements: D1Statement[]): Promise<D1Result<T>[]> {
    this.connection.exec('BEGIN');
    try {
      const results: D1Result<T>[] = [];
      for (const prepared of statements) results.push(await prepared.run<T>());
      this.connection.exec('COMMIT');
      return results;
    } catch (error) { this.connection.exec('ROLLBACK'); throw error; }
  }
}

beforeAll(async () => {
  sqlite = new DatabaseSync(':memory:');
  sqlite.exec(await readFile(root, 'utf8'));
  db = new LocalDatabase(sqlite);
});
afterAll(() => sqlite.close());

describe('local D1 schema and codecs', () => {
  it('creates all six canonical tables and indexes from the local migration', async () => {
    const rows = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all<{ name: string }>();
    expect(rows.results?.map((row) => row.name)).toEqual(['check_ins','goals','milestones','reminder_deliveries','tasks','users']);
    const indexes = await db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all<{ name: string }>();
    expect(indexes.results?.map((row) => row.name)).toContain('idx_checkins_user_date_active');
  });
  it('round trips JSON and SQLite boolean values', () => {
    expect(decodeBoolean(1)).toBe(true);
    expect(decodeBoolean(0)).toBe(false);
    expect(encodeBoolean(true)).toBe(1);
    expect(decodeJson(encodeJson({ a: 1 }), {})).toEqual({ a: 1 });
  });
});

describe('D1 repositories', () => {
  it('uses positional values, checks ownership, and keeps check-in idempotency', async () => {
    await run(db, 'INSERT INTO users(id,telegram_id,first_name,created_at,updated_at) VALUES(?,?,?,?,?)', ['u1',11,'Owner',now,now]);
    await run(db, `INSERT INTO goals(id,user_id,title,goal_type,metric_mode,unit,start_value,target_value,start_date,deadline_date,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, ['g1','u1','Read','reading','cumulative','pages',0,100,'2026-01-01','2027-01-01',now,now]);
    await run(db, 'INSERT INTO users(id,telegram_id,first_name,created_at,updated_at) VALUES(?,?,?,?,?)', ['u2',22,'Other',now,now]);
    const checks = createCheckInRepository(db);
    const payload = { id:'c1',user_id:'u1',goal_id:'g1',entry_type:'cumulative',occurred_on:'2026-12-25',status:'done',value_delta:10,idempotency_key:'same-key',created_at:now,updated_at:now };
    expect((await checks.insertAtomicForUser(payload)).inserted).toBe(true);
    expect((await checks.insertAtomicForUser({ ...payload,id:'c2' })).inserted).toBe(false);
    expect(await checks.insertAtomicForUser({ ...payload,id:'c3',user_id:'u2',idempotency_key:'foreign' })).toEqual({inserted:false,row:null});
    expect((await first(db,'SELECT COUNT(*) AS count FROM check_ins'))?.count).toBe(1);
  });

  it('rejects a task linked to another user goal and deduplicates reminder enqueue', async () => {
    const tasks = createTaskRepository(db);
    const task = await tasks.createAtomicForUser({id:'t1',user_id:'u2',goal_id:'g1',title:'Nope',recurrence_type:'once',progress_mode:'cumulative',created_at:now,updated_at:now});
    expect(task).toBeNull();
    const reminders = createReminderRepository(db);
    const item = {id:'r1',user_id:'u1',reminder_type:'daily_digest',scheduled_for_date:'2026-12-25',slot_key:'09:00',dedupe_key:'u1:daily:2026-12-25',now};
    expect((await reminders.enqueueDeduplicated(item)).inserted).toBe(true);
    expect((await reminders.enqueueDeduplicated({...item,id:'r2'})).inserted).toBe(false);
  });

  it('covers user settings, goal versioning, milestone/task CRUD, check-in reads and reminder lifecycle', async () => {
    const users = createUserRepository(db);
    const user = await users.upsertFromTelegramUser({id:'u3',telegram_id:33,first_name:'Weekly',now});
    expect(user?.weekly_summary_enabled).toBe(true);
    const changed = await users.updateSettings('u3',{weekly_summary_enabled:false,weekly_summary_weekday:2,reminder_enabled:false},now);
    expect(changed).toMatchObject({weekly_summary_enabled:false,weekly_summary_weekday:2,reminder_enabled:false});
    expect(await users.listWeeklySummaryEnabledUsers()).not.toContainEqual(expect.objectContaining({id:'u3'}));
    await users.disableAllReminders('u3',now);
    expect((await users.findById('u3'))?.reminder_enabled).toBe(false);

    const goals = createGoalRepository(db);
    const goal = await goals.create({id:'g3',user_id:'u3',title:'Versioned goal',goal_type:'reading',metric_mode:'cumulative',metric_direction:'increase',status:'active',priority:'medium',unit:'pages',start_value:0,target_value:50,current_value:0,start_date:'2026-12-01',deadline_date:'2027-01-01',planning_mode:'rule-based',planning_config:{cadence:'daily'},metadata:{tag:'test'},created_at:now,updated_at:now});
    expect(goal).toMatchObject({version:0,planning_config:{cadence:'daily'}});
    const edited = await goals.updateForUser('u3','g3',{title:'Edited goal'},{expectedVersion:0,now});
    expect(edited).toMatchObject({title:'Edited goal',version:1});
    expect(await goals.updateForUser('u3','g3',{title:'stale edit'},{expectedVersion:0,now})).toBeNull();
    expect((await goals.listForUser('u3',{limit:1})).items).toHaveLength(1);
    expect(await goals.listAllNonArchivedForUser('u3')).toHaveLength(1);

    const milestones = createMilestoneRepository(db);
    const milestone = await milestones.createAtomicForUser({id:'m3',user_id:'u3',goal_id:'g3',title:'Checkpoint',created_at:now,updated_at:now});
    expect(milestone?.id).toBe('m3');
    expect(await milestones.createAtomicForUser({id:'m4',user_id:'u1',goal_id:'g3',title:'Foreign',created_at:now,updated_at:now})).toBeNull();
    expect(await milestones.updateForUser('u3','m3',{title:'Updated checkpoint'},now)).toMatchObject({title:'Updated checkpoint'});
    expect(await milestones.listByGoalForUser('u3','g3')).toHaveLength(1);
    expect(await milestones.createBatch([{id:'m5',user_id:'u3',goal_id:'g3',title:'Batch checkpoint',status:'in_progress',created_at:now,updated_at:now}])).toHaveLength(1);

    const tasks = createTaskRepository(db);
    const madeTasks = await tasks.createBatch([{id:'t3',user_id:'u3',goal_id:'g3',milestone_id:'m3',title:'Read',recurrence_type:'daily',progress_mode:'cumulative',scheduled_weekdays:[1,3],created_at:now,updated_at:now}]);
    expect(madeTasks).toHaveLength(1);
    expect(await tasks.listActiveWithGoalForUser('u3')).toHaveLength(1);
    expect((await tasks.countActiveByGoalForUser('u3')).get('g3')).toBe(1);
    expect(await tasks.updateForUser('u3','t3',{title:'Read pages',scheduled_weekdays:[2,4]},now)).toMatchObject({title:'Read pages',scheduled_weekdays:[2,4]});

    const checks = createCheckInRepository(db);
    const check = await checks.insertAtomicForUser({id:'c3',user_id:'u3',goal_id:'g3',task_id:'t3',entry_type:'cumulative',occurred_on:'2026-12-25',status:'done',value_delta:5,idempotency_key:'u3-check',created_at:now,updated_at:now});
    expect(check.inserted).toBe(true);
    expect(await checks.listActiveByUserDate('u3','2026-12-25')).toHaveLength(1);
    expect(await checks.listActiveByUserDateRange('u3','2026-12-24','2026-12-26')).toHaveLength(1);
    expect(await checks.updateForUser('u3','c3',{status:'partial',value_delta:7,recorded_value:null,occurred_on:'2026-12-25',note:'updated'},now)).toMatchObject({status:'partial',value_delta:7});
    expect((await goals.recomputeCurrentValueAtomic('u3','g3',{now}))?.current_value).toBe(7);
    expect((await goals.findByIdForUser('u3','g3'))?.version).toBe(2);
    expect(await checks.voidForUser('u3','c3',now)).toMatchObject({voided_at:now});
    expect((await checks.listAllActiveByGoalForUser('u3','g3'))).toHaveLength(0);

    const reminders = createReminderRepository(db);
    expect((await reminders.enqueueDeduplicated({id:'r3',user_id:'u3',reminder_type:'daily_digest',scheduled_for_date:'2026-12-25',slot_key:'09:00',dedupe_key:'u3:daily:25',now})).inserted).toBe(true);
    expect((await reminders.findClaimablePending(now)).some((row) => row.id === 'r3')).toBe(true);
    expect((await reminders.claimAtomic('r3',{workerId:'worker-a',leaseExpiresAt:'2026-12-25T10:10:00.000Z',now}))?.status).toBe('processing');
    expect(await reminders.markSentAtomic('r3',{workerId:'wrong-worker',now})).toBeNull();
    expect((await reminders.scheduleRetryAtomic('r3',{workerId:'worker-a',nextRetryAt:now,errorCode:'429',now}))?.status).toBe('pending');
    expect((await reminders.claimAtomic('r3',{workerId:'worker-b',leaseExpiresAt:'2026-12-25T10:10:00.000Z',now}))?.attempt_count).toBe(2);
    expect((await reminders.markSentAtomic('r3',{workerId:'worker-b',telegramMessageId:9,now}))?.telegram_message_id).toBe(9);
    expect(await reminders.findByDedupeKey('u3:daily:25')).toMatchObject({status:'sent',attempt_count:2});

    expect(await reminders.findById('r3')).toMatchObject({status:'sent'});
    await reminders.enqueueDeduplicated({id:'r4',user_id:'u3',reminder_type:'daily_digest',scheduled_for_date:'2026-12-26',slot_key:'09:00',dedupe_key:'u3:daily:26',now});
    await reminders.claimAtomic('r4',{workerId:'worker-c',leaseExpiresAt:'2026-12-25T10:10:00.000Z',now});
    expect((await reminders.markFailedAtomic('r4',{workerId:'worker-c',errorCode:'FAIL',now}))?.status).toBe('failed');
    await reminders.enqueueDeduplicated({id:'r5',user_id:'u3',reminder_type:'daily_digest',scheduled_for_date:'2026-12-27',slot_key:'09:00',dedupe_key:'u3:daily:27',now});
    await reminders.claimAtomic('r5',{workerId:'worker-d',leaseExpiresAt:'2026-12-25T10:10:00.000Z',now});
    expect((await reminders.markSkippedAtomic('r5',{workerId:'worker-d',errorCode:'USER_DISABLED',now}))?.status).toBe('skipped');
    await reminders.enqueueDeduplicated({id:'r6',user_id:'u3',reminder_type:'daily_digest',scheduled_for_date:'2026-12-28',slot_key:'09:00',dedupe_key:'u3:daily:28',now});
    await reminders.claimAtomic('r6',{workerId:'worker-e',leaseExpiresAt:'2026-12-25T09:59:00.000Z',now});
    expect(await reminders.reapStaleLeasesAtomic(now)).toContainEqual(expect.objectContaining({id:'r6'}));
    expect((await reminders.findById('r6'))?.error_code).toBe('LEASE_EXPIRED_AMBIGUOUS');

    expect((await tasks.archiveForUser('u3','t3',now))?.status).toBe('archived');
    expect(await tasks.archiveByGoalForUser('u3','g3',now)).toBe(0);
    const pendingMilestone = await milestones.createAtomicForUser({id:'m6',user_id:'u3',goal_id:'g3',title:'Pending delete',created_at:now,updated_at:now});
    expect(pendingMilestone?.id).toBe('m6');
    expect(await tasks.createAtomicForUser({id:'t6',user_id:'u3',goal_id:'g3',milestone_id:'m6',title:'Linked',recurrence_type:'once',progress_mode:'cumulative',created_at:now,updated_at:now})).toMatchObject({id:'t6'});
    await milestones.deletePendingByGoalForUser('u3','g3',now);
    expect(await milestones.findByIdForUser('u3','m6')).toBeNull();
    expect(await tasks.findByIdForUser('u3','t6')).toMatchObject({milestone_id:null});
    expect((await milestones.deleteForUser('u3','m5',now))?.id).toBe('m5');
    expect(await goals.archiveForUser('u3','g3',now)).toMatchObject({status:'archived',version:3});
    await goals.hardDeleteForCleanup('u3','g3');
    expect(await goals.findByIdForUser('u3','g3',{includeArchived:true})).toBeNull();
  });
});
