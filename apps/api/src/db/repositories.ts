import { decodeBoolean, decodeJson, encodeJson } from './codecs.js';
import { all, first, run, statement, type D1Database, type D1Row, type SqlValue } from './d1.js';

const userRow = (row: D1Row | null): D1Row | null =>
  row
    ? {
        ...row,
        full_name: row.full_name == null ? null : String(row.full_name),
        age: row.age == null ? null : Number(row.age),
        gender: row.gender == null ? null : String(row.gender),
        weight_kg: row.weight_kg == null ? null : Number(row.weight_kg),
        onboarding_completed: decodeBoolean(row.onboarding_completed),
        diary_pin_hash: row.diary_pin_hash == null ? null : String(row.diary_pin_hash),
        referral_code: row.referral_code == null ? null : String(row.referral_code),
        referred_by_user_id: row.referred_by_user_id == null ? null : String(row.referred_by_user_id),
        pro_until: row.pro_until == null ? null : String(row.pro_until),
        reminder_enabled: decodeBoolean(row.reminder_enabled),
        weekly_summary_enabled: decodeBoolean(row.weekly_summary_enabled),
        weekly_summary_weekday: Number(row.weekly_summary_weekday),
      }
    : null;
const goalRow = (row: D1Row | null): D1Row | null => row ? ({ ...row, planning_config: decodeJson(row.planning_config, {}), metadata: decodeJson(row.metadata, {}), version: Number(row.version ?? 0) }) : null;
const decodeTask = (row: D1Row | null): D1Row | null => row ? ({ ...row, scheduled_weekdays: decodeJson(row.scheduled_weekdays, null) }) : null;
const checkInRow = (row: D1Row | null): D1Row | null => row ? ({ ...row, value_delta: row.value_delta == null ? null : Number(row.value_delta), recorded_value: row.recorded_value == null ? null : Number(row.recorded_value) }) : null;
const reminderRow = (row: D1Row | null): D1Row | null => row ? ({ ...row, attempt_count: Number(row.attempt_count), max_attempts: Number(row.max_attempts) }) : null;
const decoded = <T extends D1Row>(rows: T[], map: (row: D1Row | null) => D1Row | null) => rows.map((row) => map(row)!);
const writeReturning = (db: D1Database, sql: string, values: readonly SqlValue[]) => first(db, sql, values);

const migratedUserProfileDbs = new WeakSet<D1Database>();

async function ensureUserProfileColumns(db: D1Database): Promise<void> {
  if (migratedUserProfileDbs.has(db)) return;
  const cols = await all(db, 'PRAGMA table_info(users)');
  const existing = new Set(cols.map((col) => String(col.name ?? '')));
  const additions: Array<[string, string]> = [
    ['full_name', 'ALTER TABLE users ADD COLUMN full_name TEXT'],
    ['age', 'ALTER TABLE users ADD COLUMN age INTEGER'],
    ['gender', 'ALTER TABLE users ADD COLUMN gender TEXT'],
    ['weight_kg', 'ALTER TABLE users ADD COLUMN weight_kg REAL'],
    ['onboarding_completed', 'ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0'],
    ['diary_pin_hash', 'ALTER TABLE users ADD COLUMN diary_pin_hash TEXT'],
    ['referral_code', 'ALTER TABLE users ADD COLUMN referral_code TEXT'],
    ['referred_by_user_id', 'ALTER TABLE users ADD COLUMN referred_by_user_id TEXT'],
    ['pro_until', 'ALTER TABLE users ADD COLUMN pro_until TEXT'],
  ];
  for (const [colName, ddl] of additions) {
    if (!existing.has(colName)) {
      try {
        await run(db, ddl);
      } catch {
        // Ignore race condition if another isolate added the column concurrently
      }
    }
  }
  migratedUserProfileDbs.add(db);
}

export function createUserRepository(db: D1Database) {
  return {
    async upsertFromTelegramUser(input: { id: string; telegram_id: number; first_name: string; full_name?: string | null; username?: string | null; language_code?: string; timezone?: string; now: string }) {
      await ensureUserProfileColumns(db);
      await run(db, `INSERT INTO users(id,telegram_id,first_name,full_name,username,language_code,timezone,reminder_enabled,reminder_time_local,weekly_summary_enabled,weekly_summary_weekday,onboarding_completed,last_active_at,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,1,'09:00',1,7,0,?,?,?) ON CONFLICT(telegram_id) DO UPDATE SET first_name=excluded.first_name,full_name=COALESCE(users.full_name,excluded.full_name),username=excluded.username,last_active_at=excluded.last_active_at,updated_at=excluded.updated_at`,
      [input.id,input.telegram_id,input.first_name,input.full_name??null,input.username??null,input.language_code??'uz',input.timezone??'Asia/Tashkent',input.now,input.now,input.now]);
      return userRow(await first(db,'SELECT * FROM users WHERE telegram_id=?',[input.telegram_id]));
    },
    async findById(id: string) { await ensureUserProfileColumns(db); return userRow(await first(db,'SELECT * FROM users WHERE id=?',[id])); },
    async findByTelegramId(id: number) { await ensureUserProfileColumns(db); return userRow(await first(db,'SELECT * FROM users WHERE telegram_id=?',[id])); },
    async updateSettings(id: string, patch: D1Row, now: string) {
      await ensureUserProfileColumns(db);
      const allowed = ['full_name','age','gender','weight_kg','onboarding_completed','language_code','timezone','reminder_enabled','reminder_time_local','weekly_summary_enabled','weekly_summary_weekday'] as const;
      const sets: string[]=[]; const args: SqlValue[]=[];
      for (const key of allowed) if (patch[key] !== undefined) {
        sets.push(`${key}=?`);
        const isBool = key.endsWith('_enabled') || key === 'onboarding_completed';
        args.push(isBool ? (patch[key] ? 1 : 0) : (patch[key] as SqlValue));
      }
      if (!sets.length) return this.findById(id);
      args.push(now,id); await run(db,`UPDATE users SET ${sets.join(',')},updated_at=? WHERE id=?`,args);
      return this.findById(id);
    },
    async disableAllReminders(id: string, now: string) { await run(db,'UPDATE users SET reminder_enabled=0,weekly_summary_enabled=0,updated_at=? WHERE id=?',[now,id]); return this.findById(id); },
    async setDiaryPinHash(id: string, pinHash: string | null, now: string) {
      await ensureUserProfileColumns(db);
      await run(db, 'UPDATE users SET diary_pin_hash=?,updated_at=? WHERE id=?', [pinHash, now, id]);
      return this.findById(id);
    },
    async ensureReferralCode(id: string, now: string): Promise<string> {
      await ensureUserProfileColumns(db);
      const existing = await first<{ referral_code: string | null }>(
        db,
        'SELECT referral_code FROM users WHERE id=?',
        [id],
      );
      if (existing?.referral_code) return String(existing.referral_code);
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let code = 'GOA';
      const bytes = new Uint8Array(5);
      crypto.getRandomValues(bytes);
      for (const b of bytes) code += alphabet[b % alphabet.length];
      await run(
        db,
        'UPDATE users SET referral_code=COALESCE(referral_code,?),updated_at=? WHERE id=?',
        [code, now, id],
      );
      const after = await first<{ referral_code: string | null }>(
        db,
        'SELECT referral_code FROM users WHERE id=?',
        [id],
      );
      return String(after?.referral_code ?? code);
    },
    async findByReferralCode(code: string) {
      await ensureUserProfileColumns(db);
      return userRow(await first(db, 'SELECT * FROM users WHERE UPPER(referral_code)=UPPER(?)', [code]));
    },
    async extendProDays(id: string, days: number, now: string) {
      await ensureUserProfileColumns(db);
      const current = await first<{ pro_until: string | null }>(
        db,
        'SELECT pro_until FROM users WHERE id=?',
        [id],
      );
      const nowMs = Date.parse(now);
      const currentMs = current?.pro_until ? Date.parse(current.pro_until) : 0;
      const baseMs = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
      const nextIso = new Date(baseMs + days * 86_400_000).toISOString();
      await run(db, 'UPDATE users SET pro_until=?,updated_at=? WHERE id=?', [nextIso, now, id]);
      return this.findById(id);
    },
    async revokePro(id: string, now: string) {
      await ensureUserProfileColumns(db);
      await run(db, 'UPDATE users SET pro_until=NULL,updated_at=? WHERE id=?', [now, id]);
      return this.findById(id);
    },
    async listReminderEnabledUsers({limit=200,offset=0}: {limit?:number;offset?:number}={}) { return decoded(await all(db,'SELECT * FROM users WHERE reminder_enabled=1 ORDER BY created_at,id LIMIT ? OFFSET ?',[limit,offset]),userRow); },
    async listWeeklySummaryEnabledUsers({limit=200,offset=0}: {limit?:number;offset?:number}={}) { return decoded(await all(db,'SELECT * FROM users WHERE weekly_summary_enabled=1 ORDER BY created_at,id LIMIT ? OFFSET ?',[limit,offset]),userRow); },
  };
}

export function createGoalRepository(db: D1Database) {
  return {
    async create(row: D1Row) {
      const cols=['id','user_id','title','description','goal_type','metric_mode','metric_direction','status','priority','unit','start_value','target_value','current_value','version','start_date','deadline_date','planning_mode','planning_config','metadata','created_at','updated_at'];
      const vals=cols.map((key) => key==='planning_config'||key==='metadata' ? encodeJson(row[key]??{}) : (key==='version' ? 0 : (row[key] as SqlValue|undefined)??null));
      await run(db,`INSERT INTO goals(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`,vals);
      return goalRow(await first(db,'SELECT * FROM goals WHERE id=? AND user_id=?',[row.id as string,row.user_id as string]));
    },
    async findByIdForUser(userId: string, id: string, {includeArchived=false}: {includeArchived?:boolean}={}) { return goalRow(await first(db,`SELECT * FROM goals WHERE id=? AND user_id=? ${includeArchived?'':'AND deleted_at IS NULL'}`,[id,userId])); },
    async listForUser(userId: string, options: {status?:string;goal_type?:string;priority?:string;limit?:number;cursor?:string}={}) {
      const limit=options.limit??20; const where=['user_id=?']; const args: SqlValue[]=[userId];
      if (options.status==='archived') where.push("status='archived' AND deleted_at IS NOT NULL"); else { where.push('deleted_at IS NULL'); if(options.status){where.push('status=?');args.push(options.status);} }
      if(options.goal_type){where.push('goal_type=?');args.push(options.goal_type);} if(options.priority){where.push('priority=?');args.push(options.priority);}
      if(options.cursor){const i=options.cursor.indexOf('|'); if(i>0&&i<options.cursor.length-1){where.push('(created_at<? OR (created_at=? AND id<?))');const date=options.cursor.slice(0,i);args.push(date,date,options.cursor.slice(i+1));}}
      const rows=await all(db,`SELECT * FROM goals WHERE ${where.join(' AND ')} ORDER BY created_at DESC,id DESC LIMIT ?`,[...args,limit+1]);
      const hasMore=rows.length>limit;const items=decoded(hasMore?rows.slice(0,limit):rows,goalRow);const last=items.at(-1);
      return {items,next_cursor:hasMore&&last?`${String(last.created_at)}|${String(last.id)}`:null};
    },
    async listAllNonArchivedForUser(userId: string) { return decoded(await all(db,'SELECT * FROM goals WHERE user_id=? AND deleted_at IS NULL ORDER BY created_at DESC,id DESC',[userId]),goalRow); },
    async updateForUser(userId: string, id: string, patch: D1Row, options: {expectedVersion?:number;now:string}) {
      const keys=['title','description','priority','status','completed_at','target_value','deadline_date','planning_mode','planning_config','metadata'] as const;
      const sets:string[]=[];const args:SqlValue[]=[];
      for(const key of keys) if(patch[key]!==undefined){sets.push(`${key}=?`);args.push(key==='planning_config'||key==='metadata'?encodeJson(patch[key]):patch[key] as SqlValue);}
      sets.push('version=version+1','updated_at=?');args.push(options.now,id,userId);
      const guard=options.expectedVersion===undefined?'':' AND version=?';if(options.expectedVersion!==undefined)args.push(options.expectedVersion);
      return goalRow(await writeReturning(db,`UPDATE goals SET ${sets.join(',')} WHERE id=? AND user_id=? AND deleted_at IS NULL${guard} RETURNING *`,args));
    },
    async recomputeCurrentValueAtomic(userId: string, id: string, options: {now:string;partialCountsForHabitProgress?:boolean}) {
      const statuses=options.partialCountsForHabitProgress===false?"'done'":"'done','partial'";
      return goalRow(await writeReturning(db,`UPDATE goals SET current_value=CASE
        WHEN metric_mode='cumulative' AND metric_direction='decrease' THEN start_value-COALESCE((SELECT SUM(value_delta) FROM check_ins c WHERE c.user_id=goals.user_id AND c.goal_id=goals.id AND c.entry_type='cumulative' AND c.status IN ('done','partial') AND c.voided_at IS NULL),0)
        WHEN metric_mode='cumulative' THEN start_value+COALESCE((SELECT SUM(value_delta) FROM check_ins c WHERE c.user_id=goals.user_id AND c.goal_id=goals.id AND c.entry_type='cumulative' AND c.status IN ('done','partial') AND c.voided_at IS NULL),0)
        WHEN metric_mode='measurement' THEN COALESCE((SELECT recorded_value FROM check_ins c WHERE c.user_id=goals.user_id AND c.goal_id=goals.id AND c.entry_type='measurement' AND c.status='done' AND c.voided_at IS NULL ORDER BY occurred_on DESC,created_at DESC,id DESC LIMIT 1),start_value)
        WHEN metric_mode='habit' THEN (SELECT COUNT(DISTINCT occurred_on) FROM check_ins c WHERE c.user_id=goals.user_id AND c.goal_id=goals.id AND c.entry_type='habit' AND c.status IN (${statuses}) AND c.voided_at IS NULL) ELSE current_value END,
        version=version+1,updated_at=? WHERE id=? AND user_id=? AND deleted_at IS NULL RETURNING *`,[options.now,id,userId]));
    },
    async archiveForUser(userId: string, id: string, now: string) { return goalRow(await writeReturning(db,"UPDATE goals SET status='archived',deleted_at=?,version=version+1,updated_at=? WHERE id=? AND user_id=? AND deleted_at IS NULL RETURNING *",[now,now,id,userId])); },
    async hardDeleteForCleanup(userId: string, id: string) { return db.batch([
      statement(db,'DELETE FROM check_ins WHERE user_id=? AND goal_id=?',[userId,id]), statement(db,'DELETE FROM tasks WHERE user_id=? AND goal_id=?',[userId,id]),
      statement(db,'DELETE FROM milestones WHERE user_id=? AND goal_id=?',[userId,id]), statement(db,'DELETE FROM reminder_deliveries WHERE user_id=? AND goal_id=?',[userId,id]), statement(db,'DELETE FROM goals WHERE user_id=? AND id=?',[userId,id]),
    ]); },
  };
}

export function createMilestoneRepository(db: D1Database) {
  return {
    async createAtomicForUser(r:D1Row){return first(db,`INSERT INTO milestones(id,user_id,goal_id,title,sort_order,target_value,target_date,status,created_at,updated_at) SELECT ?,g.user_id,g.id,?,?,?,?,?,?,? FROM goals g WHERE g.id=? AND g.user_id=? AND g.deleted_at IS NULL RETURNING *`,[r.id as string,r.title as string,(r.sort_order as number|undefined)??0,(r.target_value as number|null|undefined)??null,(r.target_date as string|null|undefined)??null,(r.status as string|undefined)??'pending',r.created_at as string,r.updated_at as string,r.goal_id as string,r.user_id as string]);},
    async createBatch(rows:D1Row[]){if(!rows.length)return[];const results=await db.batch(rows.map((r,i)=>statement(db,`INSERT INTO milestones(id,user_id,goal_id,title,sort_order,target_value,target_date,status,created_at,updated_at) SELECT ?,g.user_id,g.id,?,?,?,?,?,?,? FROM goals g WHERE g.id=? AND g.user_id=? AND g.deleted_at IS NULL RETURNING *`,[r.id as string,r.title as string,(r.sort_order as number|undefined)??i,(r.target_value as number|null|undefined)??null,(r.target_date as string|null|undefined)??null,(r.status as string|undefined)??'pending',r.created_at as string,r.updated_at as string,r.goal_id as string,r.user_id as string])));return results.flatMap((r)=>r.results??[]);},
    async findByIdForUser(userId:string,id:string){return first(db,'SELECT * FROM milestones WHERE id=? AND user_id=?',[id,userId]);},
    async listByGoalForUser(userId:string,goalId:string){return all(db,'SELECT * FROM milestones WHERE user_id=? AND goal_id=? ORDER BY sort_order,created_at',[userId,goalId]);},
    async updateForUser(userId:string,id:string,patch:D1Row,now:string){const keys=['title','sort_order','target_value','target_date','status','completed_at'] as const;const sets:string[]=[];const args:SqlValue[]=[];for(const k of keys)if(patch[k]!==undefined){sets.push(`${k}=?`);args.push(patch[k] as SqlValue);}sets.push('updated_at=?');args.push(now,id,userId,userId);return first(db,`UPDATE milestones SET ${sets.join(',')} WHERE id=? AND user_id=? AND EXISTS(SELECT 1 FROM goals g WHERE g.id=milestones.goal_id AND g.user_id=? AND g.deleted_at IS NULL) RETURNING *`,args);},
    async deleteForUser(userId:string,id:string,now:string){const r=await db.batch([statement(db,'UPDATE tasks SET milestone_id=NULL,updated_at=? WHERE user_id=? AND milestone_id=?',[now,userId,id]),statement(db,'DELETE FROM milestones WHERE id=? AND user_id=? RETURNING *',[id,userId])]);return r[1]?.results?.[0]??null;},
    async deletePendingByGoalForUser(userId:string,goalId:string,now:string){return db.batch([statement(db,"UPDATE tasks SET milestone_id=NULL,updated_at=? WHERE user_id=? AND goal_id=? AND milestone_id IN(SELECT id FROM milestones WHERE user_id=? AND goal_id=? AND status='pending')",[now,userId,goalId,userId,goalId]),statement(db,"DELETE FROM milestones WHERE user_id=? AND goal_id=? AND status='pending'",[userId,goalId])]);},
  };
}

export function createTaskRepository(db: D1Database) {
  return {
    async createAtomicForUser(r:D1Row){return first(db,`INSERT INTO tasks(id,user_id,goal_id,milestone_id,title,recurrence_type,scheduled_weekdays,weekly_target_count,due_date,target_amount,unit,progress_mode,status,sort_order,created_at,updated_at) SELECT ?,g.user_id,g.id,?,?,?,?,?,?,?,?,?,?,?, ?,? FROM goals g WHERE g.id=? AND g.user_id=? AND g.deleted_at IS NULL AND (? IS NULL OR EXISTS(SELECT 1 FROM milestones m WHERE m.id=? AND m.user_id=? AND m.goal_id=g.id)) RETURNING *`,[r.id as string,r.milestone_id as string|null??null,r.title as string,r.recurrence_type as string,r.scheduled_weekdays==null?null:encodeJson(r.scheduled_weekdays),r.weekly_target_count as number|null??null,r.due_date as string|null??null,r.target_amount as number|null??null,r.unit as string|null??null,r.progress_mode as string,(r.status as string|undefined)??'active',(r.sort_order as number|undefined)??0,r.created_at as string,r.updated_at as string,r.goal_id as string,r.user_id as string,r.milestone_id as string|null??null,r.milestone_id as string|null??null,r.user_id as string]);},
    async createBatch(rows:D1Row[]){if(!rows.length)return[];const rs=await db.batch(rows.map((r,i)=>statement(db,`INSERT INTO tasks(id,user_id,goal_id,milestone_id,title,recurrence_type,scheduled_weekdays,weekly_target_count,due_date,target_amount,unit,progress_mode,status,sort_order,created_at,updated_at) SELECT ?,g.user_id,g.id,?,?,?,?,?,?,?,?,?,?,?, ?,? FROM goals g WHERE g.id=? AND g.user_id=? AND g.deleted_at IS NULL AND (? IS NULL OR EXISTS(SELECT 1 FROM milestones m WHERE m.id=? AND m.user_id=? AND m.goal_id=g.id)) RETURNING *`,[r.id as string,r.milestone_id as string|null??null,r.title as string,r.recurrence_type as string,r.scheduled_weekdays==null?null:encodeJson(r.scheduled_weekdays),r.weekly_target_count as number|null??null,r.due_date as string|null??null,r.target_amount as number|null??null,r.unit as string|null??null,r.progress_mode as string,(r.status as string|undefined)??'active',(r.sort_order as number|undefined)??i,r.created_at as string,r.updated_at as string,r.goal_id as string,r.user_id as string,r.milestone_id as string|null??null,r.milestone_id as string|null??null,r.user_id as string])));return rs.flatMap((r)=>r.results??[]).map(decodeTask);},
    async findByIdForUser(userId:string,id:string,{includeArchived=false}:{includeArchived?:boolean}={}){return decodeTask(await first(db,`SELECT * FROM tasks WHERE id=? AND user_id=? ${includeArchived?'':'AND deleted_at IS NULL'}`,[id,userId]));},
    async listByGoalForUser(userId:string,goalId:string,{includeArchived=false}:{includeArchived?:boolean}={}){return decoded(await all(db,`SELECT * FROM tasks WHERE user_id=? AND goal_id=? ${includeArchived?'':'AND deleted_at IS NULL'} ORDER BY sort_order,created_at`,[userId,goalId]),decodeTask);},
    async listActiveWithGoalForUser(userId:string,{goalId}:{goalId?:string}={}){const clause=goalId?' AND t.goal_id=?':'';return all(db,`SELECT t.*,g.title AS goal_title FROM tasks t JOIN goals g ON g.id=t.goal_id AND g.user_id=t.user_id AND g.deleted_at IS NULL AND g.status='active' WHERE t.user_id=? AND t.deleted_at IS NULL AND t.status='active'${clause} ORDER BY t.sort_order,t.created_at`,goalId?[userId,goalId]:[userId]);},
    async countActiveByGoalForUser(userId:string){const rows=await all<{goal_id:string;cnt:number}>(db,"SELECT goal_id,COUNT(*) AS cnt FROM tasks WHERE user_id=? AND deleted_at IS NULL AND status='active' GROUP BY goal_id",[userId]);return new Map(rows.map((r)=>[r.goal_id,Number(r.cnt)]));},
    async updateForUser(userId:string,id:string,patch:D1Row,now:string){const keys=['milestone_id','title','scheduled_weekdays','weekly_target_count','due_date','target_amount','unit','status','sort_order'] as const;const sets:string[]=[];const args:SqlValue[]=[];for(const k of keys)if(patch[k]!==undefined){sets.push(`${k}=?`);args.push(k==='scheduled_weekdays'&&patch[k]!==null?encodeJson(patch[k]):patch[k] as SqlValue);}sets.push('updated_at=?');args.push(now,id,userId,userId);const guard=patch.milestone_id==null?'':' AND EXISTS(SELECT 1 FROM milestones m WHERE m.id=? AND m.user_id=? AND m.goal_id=tasks.goal_id)';if(patch.milestone_id!=null)args.push(patch.milestone_id as string,userId);return decodeTask(await writeReturning(db,`UPDATE tasks SET ${sets.join(',')} WHERE id=? AND user_id=? AND deleted_at IS NULL AND EXISTS(SELECT 1 FROM goals g WHERE g.id=tasks.goal_id AND g.user_id=? AND g.deleted_at IS NULL)${guard} RETURNING *`,args));},
    async archiveForUser(userId:string,id:string,now:string){return decodeTask(await writeReturning(db,"UPDATE tasks SET status='archived',deleted_at=?,updated_at=? WHERE id=? AND user_id=? AND deleted_at IS NULL RETURNING *",[now,now,id,userId]));},
    async archiveByGoalForUser(userId:string,goalId:string,now:string){return (await run(db,"UPDATE tasks SET status='archived',deleted_at=?,updated_at=? WHERE user_id=? AND goal_id=? AND deleted_at IS NULL RETURNING id",[now,now,userId,goalId])).length;},
  };
}

export function createCheckInRepository(db: D1Database) {
  return {
    async insertAtomicForUser(r:D1Row){const row=await first(db,`INSERT INTO check_ins(id,user_id,goal_id,task_id,task_title_snapshot,entry_type,occurred_on,status,value_delta,recorded_value,note,idempotency_key,created_at,updated_at) SELECT ?,g.user_id,g.id,?,?,?,?,?,?,?,?,?,?,? FROM goals g WHERE g.id=? AND g.user_id=? AND g.deleted_at IS NULL AND (? IS NULL OR EXISTS(SELECT 1 FROM tasks t WHERE t.id=? AND t.user_id=? AND t.goal_id=g.id AND t.deleted_at IS NULL)) ON CONFLICT(user_id,idempotency_key) DO NOTHING RETURNING *`,[r.id as string,r.task_id as string|null??null,r.task_title_snapshot as string|null??null,r.entry_type as string,r.occurred_on as string,r.status as string,r.value_delta as number|null??null,r.recorded_value as number|null??null,r.note as string|null??null,r.idempotency_key as string,r.created_at as string,r.updated_at as string,r.goal_id as string,r.user_id as string,r.task_id as string|null??null,r.task_id as string|null??null,r.user_id as string]);return {inserted:row!==null,row:checkInRow(row)};},
    async findByIdempotencyKey(userId:string,key:string){return checkInRow(await first(db,'SELECT * FROM check_ins WHERE user_id=? AND idempotency_key=?',[userId,key]));},
    async findByIdForUser(userId:string,id:string){return checkInRow(await first(db,'SELECT * FROM check_ins WHERE id=? AND user_id=?',[id,userId]));},
    async listByGoalForUser(userId:string,goalId:string,{limit=50,includeVoided=false}:{limit?:number;includeVoided?:boolean}={}){return decoded(await all(db,`SELECT * FROM check_ins WHERE user_id=? AND goal_id=? ${includeVoided?'':'AND voided_at IS NULL'} ORDER BY occurred_on DESC,created_at DESC,id DESC LIMIT ?`,[userId,goalId,limit]),checkInRow);},
    async listAllActiveByGoalForUser(userId:string,goalId:string){return decoded(await all(db,'SELECT * FROM check_ins WHERE user_id=? AND goal_id=? AND voided_at IS NULL ORDER BY occurred_on DESC,created_at DESC,id DESC',[userId,goalId]),checkInRow);},
    async listActiveByUserDate(userId:string,date:string){return decoded(await all(db,'SELECT * FROM check_ins WHERE user_id=? AND occurred_on=? AND voided_at IS NULL ORDER BY created_at,id',[userId,date]),checkInRow);},
    async listActiveByUserDateRange(userId:string,start:string,end:string){return decoded(await all(db,'SELECT * FROM check_ins WHERE user_id=? AND occurred_on>=? AND occurred_on<=? AND voided_at IS NULL ORDER BY occurred_on,created_at,id',[userId,start,end]),checkInRow);},
    async listAllActiveByUser(userId:string){return decoded(await all(db,'SELECT * FROM check_ins WHERE user_id=? AND voided_at IS NULL ORDER BY occurred_on,created_at,id',[userId]),checkInRow);},
    async updateForUser(userId:string,id:string,resolved:D1Row,now:string){return checkInRow(await writeReturning(db,'UPDATE check_ins SET status=?,value_delta=?,recorded_value=?,occurred_on=?,note=?,updated_at=? WHERE id=? AND user_id=? AND voided_at IS NULL AND EXISTS(SELECT 1 FROM goals g WHERE g.id=check_ins.goal_id AND g.user_id=? AND g.deleted_at IS NULL) RETURNING *',[resolved.status as string,resolved.value_delta as number|null??null,resolved.recorded_value as number|null??null,resolved.occurred_on as string,resolved.note as string|null??null,now,id,userId,userId]));},
    async voidForUser(userId:string,id:string,now:string){return checkInRow(await writeReturning(db,'UPDATE check_ins SET voided_at=?,updated_at=? WHERE id=? AND user_id=? AND voided_at IS NULL AND EXISTS(SELECT 1 FROM goals g WHERE g.id=check_ins.goal_id AND g.user_id=? AND g.deleted_at IS NULL) RETURNING *',[now,now,id,userId,userId]));},
  };
}

export function createReminderRepository(db: D1Database) {
  return {
    async enqueueDeduplicated(r:D1Row){const row=await first(db,"INSERT INTO reminder_deliveries(id,user_id,goal_id,reminder_type,scheduled_for_date,slot_key,dedupe_key,max_attempts,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(dedupe_key) DO NOTHING RETURNING *",[r.id as string,r.user_id as string,r.goal_id as string|null??null,r.reminder_type as string,r.scheduled_for_date as string,r.slot_key as string,r.dedupe_key as string,(r.max_attempts as number|undefined)??3,r.now as string,r.now as string]);return {inserted:row!==null,row:reminderRow(row)};},
    async findById(id:string){return reminderRow(await first(db,'SELECT * FROM reminder_deliveries WHERE id=?',[id]));},
    async findByDedupeKey(key:string){return reminderRow(await first(db,'SELECT * FROM reminder_deliveries WHERE dedupe_key=?',[key]));},
    async findClaimablePending(now:string,limit=25){return decoded(await all(db,"SELECT * FROM reminder_deliveries WHERE status='pending' AND attempt_count<max_attempts AND (next_retry_at IS NULL OR next_retry_at<=?) ORDER BY created_at,id LIMIT ?",[now,limit]),reminderRow);},
    async claimAtomic(id:string,{workerId,leaseExpiresAt,now}:{workerId:string;leaseExpiresAt:string;now:string}){return reminderRow(await writeReturning(db,"UPDATE reminder_deliveries SET status='processing',locked_by=?,lease_expires_at=?,attempt_count=attempt_count+1,next_retry_at=NULL,updated_at=? WHERE id=? AND status='pending' AND attempt_count<max_attempts AND (next_retry_at IS NULL OR next_retry_at<=?) RETURNING *",[workerId,leaseExpiresAt,now,id,now]));},
    async markSentAtomic(id:string,{workerId,telegramMessageId=null,now}:{workerId:string;telegramMessageId?:number|null;now:string}){return reminderRow(await writeReturning(db,"UPDATE reminder_deliveries SET status='sent',locked_by=NULL,lease_expires_at=NULL,next_retry_at=NULL,telegram_message_id=?,error_code=NULL,error_message=NULL,sent_at=?,updated_at=? WHERE id=? AND status='processing' AND locked_by=? RETURNING *",[telegramMessageId,now,now,id,workerId]));},
    async scheduleRetryAtomic(id:string,r:{workerId:string;nextRetryAt:string;errorCode:string;errorMessage?:string|null;now:string}){return reminderRow(await writeReturning(db,"UPDATE reminder_deliveries SET status='pending',locked_by=NULL,lease_expires_at=NULL,next_retry_at=?,error_code=?,error_message=?,updated_at=? WHERE id=? AND status='processing' AND locked_by=? AND attempt_count<max_attempts RETURNING *",[r.nextRetryAt,r.errorCode,r.errorMessage??null,r.now,id,r.workerId]));},
    async markFailedAtomic(id:string,r:{workerId:string;errorCode:string;errorMessage?:string|null;now:string}){return reminderRow(await writeReturning(db,"UPDATE reminder_deliveries SET status='failed',locked_by=NULL,lease_expires_at=NULL,next_retry_at=NULL,error_code=?,error_message=?,updated_at=? WHERE id=? AND status='processing' AND locked_by=? RETURNING *",[r.errorCode,r.errorMessage??null,r.now,id,r.workerId]));},
    async markSkippedAtomic(id:string,r:{workerId:string;errorCode?:string|null;errorMessage?:string|null;now:string}){return reminderRow(await writeReturning(db,"UPDATE reminder_deliveries SET status='skipped',locked_by=NULL,lease_expires_at=NULL,next_retry_at=NULL,error_code=?,error_message=?,updated_at=? WHERE id=? AND status='processing' AND locked_by=? RETURNING *",[r.errorCode??null,r.errorMessage??null,r.now,id,r.workerId]));},
    async reapStaleLeasesAtomic(now:string){return run(db,"UPDATE reminder_deliveries SET status='failed',locked_by=NULL,lease_expires_at=NULL,next_retry_at=NULL,error_code='LEASE_EXPIRED_AMBIGUOUS',error_message='Lease expired before delivery confirmation; not retried under at-most-once policy',updated_at=? WHERE status='processing' AND lease_expires_at<=? RETURNING id,user_id,dedupe_key",[now,now]);},
  };
}

const diaryRow = (row: D1Row | null): D1Row | null =>
  row
    ? {
        ...row,
        title: String(row.title ?? ''),
        content: String(row.content ?? ''),
        mood: String(row.mood ?? 'calm'),
        gratitude: row.gratitude == null ? null : String(row.gratitude),
        tags: decodeJson<string[]>(row.tags, []),
        paper_style: String(row.paper_style ?? 'lined'),
        is_favorite: decodeBoolean(row.is_favorite),
      }
    : null;

const migratedDiaryDbs = new WeakSet<D1Database>();

async function ensureDiaryTable(db: D1Database): Promise<void> {
  if (migratedDiaryDbs.has(db)) return;
  await run(
    db,
    `CREATE TABLE IF NOT EXISTS diary_entries (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      mood TEXT NOT NULL DEFAULT 'calm',
      gratitude TEXT,
      tags TEXT NOT NULL DEFAULT '[]',
      paper_style TEXT NOT NULL DEFAULT 'lined',
      is_favorite INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, entry_date)
    )`,
  );
  await run(
    db,
    'CREATE INDEX IF NOT EXISTS idx_diary_entries_user_date ON diary_entries (user_id, entry_date DESC)',
  );
  migratedDiaryDbs.add(db);
}

export function createDiaryRepository(db: D1Database) {
  return {
    async listAllForUser(userId: string) {
      await ensureDiaryTable(db);
      return decoded(
        await all(
          db,
          'SELECT * FROM diary_entries WHERE user_id=? ORDER BY entry_date DESC, updated_at DESC',
          [userId],
        ),
        diaryRow,
      );
    },
    async listForUser(
      userId: string,
      options: { limit?: number; mood?: string; favorite?: boolean; search?: string } = {},
    ) {
      await ensureDiaryTable(db);
      const limit = options.limit ?? 60;
      const where = ['user_id=?'];
      const args: SqlValue[] = [userId];
      if (options.mood) {
        where.push('mood=?');
        args.push(options.mood);
      }
      if (options.favorite === true) {
        where.push('is_favorite=1');
      }
      if (options.search && options.search.trim()) {
        const pattern = `%${options.search.trim().toLowerCase()}%`;
        where.push('(LOWER(title) LIKE ? OR LOWER(content) LIKE ? OR LOWER(COALESCE(gratitude,\'\')) LIKE ? OR LOWER(tags) LIKE ?)');
        args.push(pattern, pattern, pattern, pattern);
      }
      return decoded(
        await all(
          db,
          `SELECT * FROM diary_entries WHERE ${where.join(' AND ')} ORDER BY entry_date DESC, updated_at DESC LIMIT ?`,
          [...args, limit],
        ),
        diaryRow,
      );
    },
    async upsertForUser(input: {
      id: string;
      user_id: string;
      entry_date: string;
      title: string;
      content: string;
      mood: string;
      gratitude: string | null;
      tags: string[];
      paper_style: string;
      is_favorite: boolean;
      now: string;
    }) {
      await ensureDiaryTable(db);
      await run(
        db,
        `INSERT INTO diary_entries(id,user_id,entry_date,title,content,mood,gratitude,tags,paper_style,is_favorite,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(user_id,entry_date) DO UPDATE SET
           title=excluded.title,
           content=excluded.content,
           mood=excluded.mood,
           gratitude=excluded.gratitude,
           tags=excluded.tags,
           paper_style=excluded.paper_style,
           is_favorite=excluded.is_favorite,
           updated_at=excluded.updated_at`,
        [
          input.id,
          input.user_id,
          input.entry_date,
          input.title,
          input.content,
          input.mood,
          input.gratitude,
          encodeJson(input.tags),
          input.paper_style,
          input.is_favorite ? 1 : 0,
          input.now,
          input.now,
        ],
      );
      return diaryRow(
        await first(
          db,
          'SELECT * FROM diary_entries WHERE user_id=? AND entry_date=?',
          [input.user_id, input.entry_date],
        ),
      );
    },
    async deleteForUser(userId: string, id: string) {
      await ensureDiaryTable(db);
      return diaryRow(
        await writeReturning(
          db,
          'DELETE FROM diary_entries WHERE id=? AND user_id=? RETURNING *',
          [id, userId],
        ),
      );
    },
  };
}

const migratedGrowthDbs = new WeakSet<D1Database>();

async function ensureGrowthTables(db: D1Database): Promise<void> {
  if (migratedGrowthDbs.has(db)) return;
  await ensureUserProfileColumns(db);
  await run(
    db,
    `CREATE TABLE IF NOT EXISTS referrals (
      id TEXT PRIMARY KEY NOT NULL,
      referrer_user_id TEXT NOT NULL,
      referred_user_id TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL
    )`,
  );
  await run(
    db,
    'CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals (referrer_user_id, created_at DESC)',
  );
  await run(
    db,
    `CREATE TABLE IF NOT EXISTS challenges (
      id TEXT PRIMARY KEY NOT NULL,
      code TEXT NOT NULL UNIQUE,
      creator_user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      target_days INTEGER NOT NULL DEFAULT 21,
      unit TEXT NOT NULL DEFAULT 'kun',
      daily_target REAL NOT NULL DEFAULT 1,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  );
  await run(
    db,
    `CREATE TABLE IF NOT EXISTS challenge_members (
      id TEXT PRIMARY KEY NOT NULL,
      challenge_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      completed_days INTEGER NOT NULL DEFAULT 0,
      streak_days INTEGER NOT NULL DEFAULT 0,
      last_completed_date TEXT,
      last_nudged_at TEXT,
      joined_at TEXT NOT NULL,
      UNIQUE (challenge_id, user_id)
    )`,
  );
  await run(
    db,
    'CREATE INDEX IF NOT EXISTS idx_challenge_members_user ON challenge_members (user_id, joined_at DESC)',
  );
  migratedGrowthDbs.add(db);
}

export function createGrowthRepository(db: D1Database) {
  return {
    async recordReferralAtomic(input: {
      id: string;
      referrerUserId: string;
      referredUserId: string;
      now: string;
    }): Promise<boolean> {
      await ensureGrowthTables(db);
      const row = await first(
        db,
        `INSERT INTO referrals(id,referrer_user_id,referred_user_id,created_at)
         VALUES(?,?,?,?)
         ON CONFLICT(referred_user_id) DO NOTHING RETURNING id`,
        [input.id, input.referrerUserId, input.referredUserId, input.now],
      );
      if (!row) return false;
      await run(
        db,
        'UPDATE users SET referred_by_user_id=?,updated_at=? WHERE id=? AND referred_by_user_id IS NULL',
        [input.referrerUserId, input.now, input.referredUserId],
      );
      return true;
    },
    async countReferrals(referrerUserId: string): Promise<number> {
      await ensureGrowthTables(db);
      const row = await first<{ cnt: number }>(
        db,
        'SELECT COUNT(*) AS cnt FROM referrals WHERE referrer_user_id=?',
        [referrerUserId],
      );
      return Number(row?.cnt ?? 0);
    },
  };
}

export function createChallengeRepository(db: D1Database) {
  return {
    async createWithCreator(input: {
      id: string;
      code: string;
      creatorUserId: string;
      creatorDisplayName: string;
      title: string;
      targetDays: number;
      unit: string;
      dailyTarget: number;
      startDate: string;
      endDate: string;
      now: string;
    }) {
      await ensureGrowthTables(db);
      await run(
        db,
        `INSERT INTO challenges(id,code,creator_user_id,title,target_days,unit,daily_target,start_date,end_date,status,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,'active',?,?)`,
        [
          input.id,
          input.code,
          input.creatorUserId,
          input.title,
          input.targetDays,
          input.unit,
          input.dailyTarget,
          input.startDate,
          input.endDate,
          input.now,
          input.now,
        ],
      );
      await run(
        db,
        `INSERT INTO challenge_members(id,challenge_id,user_id,display_name,completed_days,streak_days,joined_at)
         VALUES(?,?,?,?,0,0,?)`,
        [crypto.randomUUID(), input.id, input.creatorUserId, input.creatorDisplayName, input.now],
      );
      return this.findByIdWithMembers(input.id);
    },
    async findByCode(code: string) {
      await ensureGrowthTables(db);
      return first(db, 'SELECT * FROM challenges WHERE UPPER(code)=UPPER(?)', [code]);
    },
    async findByIdWithMembers(challengeId: string) {
      await ensureGrowthTables(db);
      const challenge = await first(db, 'SELECT * FROM challenges WHERE id=?', [challengeId]);
      if (!challenge) return null;
      const members = await all(
        db,
        'SELECT * FROM challenge_members WHERE challenge_id=? ORDER BY completed_days DESC, joined_at ASC',
        [challengeId],
      );
      return { challenge, members };
    },
    async joinChallenge(input: {
      challengeId: string;
      userId: string;
      displayName: string;
      now: string;
    }): Promise<{ joined: boolean }> {
      await ensureGrowthTables(db);
      const row = await first(
        db,
        `INSERT INTO challenge_members(id,challenge_id,user_id,display_name,completed_days,streak_days,joined_at)
         VALUES(?,?,?,?,0,0,?)
         ON CONFLICT(challenge_id,user_id) DO NOTHING RETURNING id`,
        [crypto.randomUUID(), input.challengeId, input.userId, input.displayName, input.now],
      );
      return { joined: row !== null };
    },
    async listForUser(userId: string) {
      await ensureGrowthTables(db);
      const challenges = await all(
        db,
        `SELECT c.* FROM challenges c
         JOIN challenge_members m ON m.challenge_id = c.id
         WHERE m.user_id=?
         ORDER BY c.created_at DESC`,
        [userId],
      );
      const results = [];
      for (const ch of challenges) {
        const members = await all(
          db,
          'SELECT * FROM challenge_members WHERE challenge_id=? ORDER BY completed_days DESC, joined_at ASC',
          [String(ch.id)],
        );
        results.push({ challenge: ch, members });
      }
      return results;
    },
    async checkInToday(input: {
      challengeId: string;
      userId: string;
      todayDate: string;
      yesterdayDate: string;
    }) {
      await ensureGrowthTables(db);
      const member = await first(
        db,
        'SELECT * FROM challenge_members WHERE challenge_id=? AND user_id=?',
        [input.challengeId, input.userId],
      );
      if (!member) return null;
      if (String(member.last_completed_date ?? '') === input.todayDate) {
        return this.findByIdWithMembers(input.challengeId);
      }
      const prevStreak = Number(member.streak_days ?? 0);
      const nextStreak =
        String(member.last_completed_date ?? '') === input.yesterdayDate ? prevStreak + 1 : 1;
      const nextCompleted = Number(member.completed_days ?? 0) + 1;
      await run(
        db,
        'UPDATE challenge_members SET completed_days=?,streak_days=?,last_completed_date=? WHERE id=?',
        [nextCompleted, nextStreak, input.todayDate, String(member.id)],
      );
      return this.findByIdWithMembers(input.challengeId);
    },
    async recordNudge(input: {
      challengeId: string;
      targetUserId: string;
      now: string;
    }) {
      await ensureGrowthTables(db);
      await run(
        db,
        'UPDATE challenge_members SET last_nudged_at=? WHERE challenge_id=? AND user_id=?',
        [input.now, input.challengeId, input.targetUserId],
      );
    },
    async leaveChallenge(challengeId: string, userId: string): Promise<boolean> {
      await ensureGrowthTables(db);
      const deleted = await writeReturning(
        db,
        'DELETE FROM challenge_members WHERE challenge_id=? AND user_id=? RETURNING id',
        [challengeId, userId],
      );
      return deleted !== null;
    },
  };
}

const migratedBillingDbs = new WeakSet<D1Database>();

async function ensureBillingTables(db: D1Database): Promise<void> {
  if (migratedBillingDbs.has(db)) return;
  await ensureUserProfileColumns(db);
  await run(
    db,
    `CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      plan_id TEXT NOT NULL,
      currency TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      days_granted INTEGER NOT NULL DEFAULT 30,
      telegram_payment_charge_id TEXT UNIQUE,
      invoice_payload TEXT,
      created_at TEXT NOT NULL
    )`,
  );
  await run(
    db,
    'CREATE INDEX IF NOT EXISTS idx_payments_user ON payments (user_id, created_at DESC)',
  );
  await run(
    db,
    `CREATE TABLE IF NOT EXISTS ai_usage_daily (
      user_id TEXT NOT NULL,
      usage_date TEXT NOT NULL,
      request_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, usage_date)
    )`,
  );
  migratedBillingDbs.add(db);
}

export function createBillingRepository(db: D1Database) {
  return {
    async recordPaymentIdempotent(input: {
      id: string;
      userId: string;
      provider: 'telegram_stars' | 'manual_admin';
      planId: string;
      currency: string;
      amount: number;
      daysGranted: number;
      telegramChargeId: string | null;
      invoicePayload: string | null;
      now: string;
    }): Promise<boolean> {
      await ensureBillingTables(db);
      const row = await first(
        db,
        `INSERT INTO payments(id,user_id,provider,plan_id,currency,amount,days_granted,telegram_payment_charge_id,invoice_payload,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(telegram_payment_charge_id) DO NOTHING RETURNING id`,
        [
          input.id,
          input.userId,
          input.provider,
          input.planId,
          input.currency,
          input.amount,
          input.daysGranted,
          input.telegramChargeId,
          input.invoicePayload,
          input.now,
        ],
      );
      return row !== null;
    },
    async getAiUsageToday(userId: string, usageDate: string): Promise<number> {
      await ensureBillingTables(db);
      const row = await first<{ request_count: number }>(
        db,
        'SELECT request_count FROM ai_usage_daily WHERE user_id=? AND usage_date=?',
        [userId, usageDate],
      );
      return Number(row?.request_count ?? 0);
    },
    async incrementAiUsageToday(userId: string, usageDate: string, now: string): Promise<number> {
      await ensureBillingTables(db);
      await run(
        db,
        `INSERT INTO ai_usage_daily(user_id,usage_date,request_count,updated_at)
         VALUES(?,?,1,?)
         ON CONFLICT(user_id,usage_date) DO UPDATE SET
           request_count=request_count+1,
           updated_at=excluded.updated_at`,
        [userId, usageDate, now],
      );
      return this.getAiUsageToday(userId, usageDate);
    },
    async getAdminDashboardStats(todayDate: string, nowIso: string) {
      await ensureBillingTables(db);
      await ensureDiaryTable(db);
      await ensureGrowthTables(db);

      const [
        totalUsersRow,
        newTodayRow,
        proUsersRow,
        dauRow,
        activeGoalsRow,
        diaryRowCount,
        challengesRow,
        referralsRow,
        paymentsRow,
        topGoalsRows,
      ] = await Promise.all([
        first<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM users'),
        first<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM users WHERE substr(created_at,1,10)=?', [todayDate]),
        first<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM users WHERE pro_until IS NOT NULL AND pro_until>?', [nowIso]),
        first<{ cnt: number }>(
          db,
          `SELECT COUNT(DISTINCT uid) AS cnt FROM (
             SELECT user_id AS uid FROM check_ins WHERE occurred_on=? AND voided_at IS NULL
             UNION
             SELECT user_id AS uid FROM diary_entries WHERE entry_date=?
             UNION
             SELECT user_id AS uid FROM challenge_members WHERE last_completed_date=?
           )`,
          [todayDate, todayDate, todayDate],
        ),
        first<{ cnt: number }>(db, "SELECT COUNT(*) AS cnt FROM goals WHERE status='active' AND deleted_at IS NULL"),
        first<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM diary_entries'),
        first<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM challenges'),
        first<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM referrals'),
        first<{ cnt: number; stars: number }>(
          db,
          "SELECT COUNT(*) AS cnt, COALESCE(SUM(CASE WHEN currency='XTR' THEN amount ELSE 0 END),0) AS stars FROM payments",
        ),
        all<{ title: string; cnt: number }>(
          db,
          "SELECT title, COUNT(*) AS cnt FROM goals WHERE deleted_at IS NULL GROUP BY title ORDER BY cnt DESC LIMIT 5",
        ),
      ]);

      return {
        total_users: Number(totalUsersRow?.cnt ?? 0),
        new_today: Number(newTodayRow?.cnt ?? 0),
        pro_users: Number(proUsersRow?.cnt ?? 0),
        dau_today: Number(dauRow?.cnt ?? 0),
        active_goals: Number(activeGoalsRow?.cnt ?? 0),
        diary_entries: Number(diaryRowCount?.cnt ?? 0),
        challenges: Number(challengesRow?.cnt ?? 0),
        referrals: Number(referralsRow?.cnt ?? 0),
        payments_count: Number(paymentsRow?.cnt ?? 0),
        total_stars: Number(paymentsRow?.stars ?? 0),
        top_goals: topGoalsRows.map((r) => ({ title: String(r.title), count: Number(r.cnt) })),
      };
    },
  };
}
