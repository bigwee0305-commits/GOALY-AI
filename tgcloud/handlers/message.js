import { createMessageHandler } from '../lib/bot/command-router.js';

/**
 * Telegram `message` update handleri (`/start`, `/help`, `/app` va matnli murojaatlar).
 * Rasmiy Telegram Serverless qoidasiga ko'ra fayl nomi Bot API update turiga (`message`) mos.
 */
export { createMessageHandler };
export default createMessageHandler();
