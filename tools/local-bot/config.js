export class LocalConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'LocalConfigError';
  }
}

export function readLocalBotConfig(env = process.env) {
  const token = typeof env.GOALY_LOCAL_BOT_TOKEN === 'string' ? env.GOALY_LOCAL_BOT_TOKEN.trim() : '';
  if (!token) {
    throw new LocalConfigError('GOALY_LOCAL_BOT_TOKEN is required in the local environment.');
  }

  const rawMiniAppUrl = typeof env.MINI_APP_URL === 'string' ? env.MINI_APP_URL.trim() : '';
  let miniAppUrl = null;
  if (rawMiniAppUrl) {
    let parsed;
    try {
      parsed = new URL(rawMiniAppUrl);
    } catch {
      throw new LocalConfigError('MINI_APP_URL must be a valid HTTPS URL without credentials.');
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
      throw new LocalConfigError('MINI_APP_URL must be a valid HTTPS URL without credentials.');
    }
    miniAppUrl = parsed.toString();
  }

  const dbPath = typeof env.GOALY_LOCAL_DB_PATH === 'string' && env.GOALY_LOCAL_DB_PATH.trim()
    ? env.GOALY_LOCAL_DB_PATH.trim()
    : '.local/goaly-bot.sqlite';

  return { token, miniAppUrl, dbPath };
}
