import { describe, expect, it, vi } from 'vitest';
import {
  readSetupConfig,
  runBotWebhookSetup,
  TELEGRAM_BOT_COMMANDS,
} from '../../tools/setup-cloudflare-bot.mjs';

const VALID_ENV = {
  BOT_TOKEN: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefg',
  WORKER_URL: 'https://goaly-api.example.workers.dev/',
  TELEGRAM_WEBHOOK_SECRET: 'goaly_webhook_secret_token_2026',
  MINI_APP_URL: 'https://goaly-ai.pages.dev/',
};

describe('tools/setup-cloudflare-bot', () => {
  it('validates HTTPS URLs, secret format, and strips trailing slashes', () => {
    const cfg = readSetupConfig(VALID_ENV, ['--dry-run']);
    expect(cfg.dryRun).toBe(true);
    expect(cfg.webhookUrl).toBe('https://goaly-api.example.workers.dev/api/v1/telegram/webhook');
    expect(cfg.miniAppUrl).toBe('https://goaly-ai.pages.dev');
  });

  it('rejects non-HTTPS worker URLs and invalid webhook secrets', () => {
    expect(() =>
      readSetupConfig({ ...VALID_ENV, WORKER_URL: 'http://goaly-api.example.workers.dev' }),
    ).toThrow(/https:\/\//);

    expect(() =>
      readSetupConfig({ ...VALID_ENV, TELEGRAM_WEBHOOK_SECRET: 'short' }),
    ).toThrow(/kamida 16/);

    expect(() =>
      readSetupConfig({ ...VALID_ENV, TELEGRAM_WEBHOOK_SECRET: 'bad secret with spaces!!' }),
    ).toThrow(/A-Z, a-z, 0-9/);
  });

  it('supports --dry-run without calling network or leaking secrets', async () => {
    const logs: string[] = [];
    const fetchImpl = vi.fn();
    const cfg = readSetupConfig(VALID_ENV, ['--dry-run']);
    const result = await runBotWebhookSetup(cfg, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      log: (msg: string) => logs.push(msg),
    });

    expect(result.dryRun).toBe(true);
    expect(result.steps).toEqual(['setWebhook', 'setMyCommands', 'setChatMenuButton']);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(logs.join('\n')).not.toContain(VALID_ENV.BOT_TOKEN);
    expect(logs.join('\n')).not.toContain(VALID_ENV.TELEGRAM_WEBHOOK_SECRET);
  });

  it('registers webhook, commands, menu button, and verifies getWebhookInfo', async () => {
    const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = url.split('/').pop() ?? '';
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      calls.push({ method, body });

      if (method === 'getWebhookInfo') {
        return new Response(
          JSON.stringify({
            ok: true,
            result: {
              url: 'https://goaly-api.example.workers.dev/api/v1/telegram/webhook',
              pending_update_count: 0,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify({ ok: true, result: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const cfg = readSetupConfig(VALID_ENV);
    const logs: string[] = [];
    const result = await runBotWebhookSetup(cfg, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
      log: (msg: string) => logs.push(msg),
    });

    expect(result.dryRun).toBe(false);
    expect(calls.map((c) => c.method)).toEqual([
      'setWebhook',
      'setMyCommands',
      'setChatMenuButton',
      'getWebhookInfo',
    ]);
    expect(calls[0]?.body).toEqual({
      url: 'https://goaly-api.example.workers.dev/api/v1/telegram/webhook',
      secret_token: VALID_ENV.TELEGRAM_WEBHOOK_SECRET,
      allowed_updates: ['message', 'callback_query', 'pre_checkout_query'],
      drop_pending_updates: false,
    });
    expect(calls[1]?.body).toEqual({ commands: TELEGRAM_BOT_COMMANDS });
    expect(calls[2]?.body).toEqual({
      menu_button: {
        type: 'web_app',
        text: 'GOALY AI',
        web_app: { url: 'https://goaly-ai.pages.dev' },
      },
    });
  });

  it('redacts BOT_TOKEN when network fails', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error(`connect failed to https://api.telegram.org/bot${VALID_ENV.BOT_TOKEN}/setWebhook`);
    });
    const cfg = readSetupConfig(VALID_ENV);

    await expect(
      runBotWebhookSetup(cfg, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
        log: () => {},
      }),
    ).rejects.toThrow(/\[REDACTED_BOT_TOKEN\]/);
  });
});
