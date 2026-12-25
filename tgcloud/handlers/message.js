import { createMessageHandler } from '../lib/bot/command-router.js';

/**
 * Telegram `message` update handleri (`/start`, `/app`, `/today`, `/goals`, `/stats`, `/settings`, `/help`).
 * Rasmiy Telegram Serverless qoidasiga ko'ra fayl nomi Bot API update turiga (`message`) mos.
 */
export { createMessageHandler };
export default createMessageHandler();
