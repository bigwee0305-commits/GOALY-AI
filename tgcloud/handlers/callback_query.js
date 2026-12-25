import { createCallbackQueryHandler } from '../lib/bot/command-router.js';

/**
 * Telegram `callback_query` update handleri (`goaly:today`, `goaly:goals`, `goaly:stats`,
 * `goaly:settings`, `goaly:done:<task_id>`, `goaly:toggle_reminder`, `goaly:toggle_weekly`, `goaly:help`).
 */
export { createCallbackQueryHandler };
export default createCallbackQueryHandler();
