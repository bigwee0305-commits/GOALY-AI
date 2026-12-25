/**
 * Official Gemini Interactions API v1 client for Cloudflare Workers.
 * Uses native `fetch` against `https://generativelanguage.googleapis.com/v1/interactions`
 * with `x-goog-api-key` and `store: false` for stateless, fast, structured JSON responses.
 */

export const DEFAULT_GEMINI_MODEL = 'gemini-helium';
const INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1/interactions';
const DEFAULT_TIMEOUT_MS = 20_000;

export class GeminiApiError extends Error {
  readonly status: number | null;
  readonly code: string;

  constructor(message: string, status: number | null = null, code = 'GEMINI_ERROR') {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
    this.code = code;
  }
}

interface InteractionContentPart {
  type?: string;
  text?: string;
}

interface InteractionStep {
  type?: string;
  content?: InteractionContentPart[];
}

interface InteractionResponseWire {
  id?: string;
  status?: string;
  steps?: InteractionStep[];
  error?: { code?: number; message?: string; status?: string };
}

export interface GeminiJsonRequest {
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface GeminiJsonResult<T> {
  data: T;
  model: string;
}

function redactKey(text: string, apiKey: string): string {
  const safe = text.slice(0, 400);
  return apiKey ? safe.split(apiKey).join('[REDACTED]') : safe;
}

/**
 * Mirrors `@google/genai` `output_text` extraction from `Interaction.steps`:
 * walks backwards across trailing `model_output` steps, skipping `thought` steps
 * and stopping at `user_input`.
 */
export function extractInteractionOutputText(interaction: InteractionResponseWire): string {
  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  const textParts: string[] = [];
  let collecting = false;

  outer: for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (!step) continue;
    if (step.type === 'user_input') break;
    if (step.type === 'thought') continue;
    if (step.type !== 'model_output') {
      if (collecting) break;
      continue;
    }
    if (!Array.isArray(step.content)) continue;

    for (let j = step.content.length - 1; j >= 0; j -= 1) {
      const part = step.content[j];
      if (part?.type === 'text') {
        collecting = true;
        textParts.push(typeof part.text === 'string' ? part.text : '');
      } else if (collecting) {
        break outer;
      }
    }
  }

  return textParts.reverse().join('').trim();
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1]!.trim() : trimmed;
}

export interface GeminiClient {
  readonly model: string;
  generateJson<T>(request: GeminiJsonRequest): Promise<GeminiJsonResult<T>>;
}

export function createGeminiClient(options: {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): GeminiClient {
  const apiKey = options.apiKey.trim();
  const model = (options.model ?? DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    model,
    async generateJson<T>(request: GeminiJsonRequest): Promise<GeminiJsonResult<T>> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      let response: Response;
      try {
        response = await fetchImpl(INTERACTIONS_ENDPOINT, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            model,
            system_instruction: request.systemInstruction,
            input: request.input,
            store: false,
            generation_config: {
              temperature: request.temperature ?? 0.35,
              max_output_tokens: request.maxOutputTokens ?? 1800,
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: request.schema,
            },
          }),
          signal: controller.signal,
        });
      } catch (err) {
        clearTimeout(timer);
        const aborted = err instanceof Error && err.name === 'AbortError';
        throw new GeminiApiError(
          aborted ? 'Gemini API request timed out.' : 'Gemini API network failure.',
          null,
          aborted ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK',
        );
      } finally {
        clearTimeout(timer);
      }

      let wire: InteractionResponseWire;
      try {
        wire = (await response.json()) as InteractionResponseWire;
      } catch {
        throw new GeminiApiError(
          `Gemini API returned non-JSON (HTTP ${response.status}).`,
          response.status,
          'GEMINI_BAD_RESPONSE',
        );
      }

      if (!response.ok) {
        const msg = redactKey(String(wire.error?.message ?? `HTTP ${response.status}`), apiKey);
        throw new GeminiApiError(
          `Gemini API error: ${msg}`,
          response.status,
          response.status === 429 ? 'GEMINI_RATE_LIMIT' : 'GEMINI_HTTP_ERROR',
        );
      }

      const rawText = extractInteractionOutputText(wire);
      if (!rawText) {
        throw new GeminiApiError('Gemini API returned empty output.', response.status, 'GEMINI_EMPTY');
      }

      try {
        const parsed = JSON.parse(stripJsonCodeFence(rawText)) as T;
        return { data: parsed, model };
      } catch {
        throw new GeminiApiError(
          'Gemini API returned invalid JSON payload.',
          response.status,
          'GEMINI_INVALID_JSON',
        );
      }
    },
  };
}
