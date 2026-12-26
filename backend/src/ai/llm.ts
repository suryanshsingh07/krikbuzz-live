import { config } from '../config.js';
import { hasDatabaseConfig, query } from '../db/client.js';

export type AiFeature = 'commentary' | 'ask' | 'moderation' | 'summary';
export type AiStatus = 'ok' | 'fallback' | 'error' | 'rate_limited';

export interface LlmGenerateOptions {
  feature: AiFeature;
  system: string;
  prompt: string;
  timeoutMs?: number;
  maxTokens?: number;
  jsonMode?: boolean;
}

export interface LlmResult {
  text: string;
  provider: string;
  model: string;
}

export function isLlmConfigured(): boolean {
  if (config.LLM_PROVIDER === 'gemini') return Boolean(config.GEMINI_API_KEY.trim());
  if (config.LLM_PROVIDER === 'groq') return Boolean(config.GROQ_API_KEY.trim());
  if (config.LLM_PROVIDER === 'auto') {
    return Boolean(config.GROQ_API_KEY.trim() || config.GEMINI_API_KEY.trim());
  }
  return false;
}

export function activeModelName(provider?: 'gemini' | 'groq'): string {
  const target = provider ?? (config.LLM_PROVIDER === 'gemini' ? 'gemini' : 'groq');
  if (config.LLM_PROVIDER !== 'auto' && config.LLM_MODEL.trim()) {
    return config.LLM_MODEL.trim();
  }
  if (target === 'gemini') return config.GEMINI_MODEL.trim() || 'gemini-2.0-flash';
  if (target === 'groq') return config.GROQ_MODEL.trim() || 'openai/gpt-oss-20b';
  return 'none';
}

export async function logAiUsage(entry: {
  provider: string;
  model: string;
  feature: AiFeature;
  status: AiStatus;
  latencyMs: number;
}): Promise<void> {
  if (!hasDatabaseConfig()) return;
  try {
    await query(
      `INSERT INTO ai_usage (provider, model, feature, status, latency_ms)
       VALUES ($1, $2, $3, $4, $5)`,
      [entry.provider, entry.model, entry.feature, entry.status, Math.max(0, Math.round(entry.latencyMs))]
    );
  } catch {
    // Usage logging must never break user flows.
  }
}

async function callGemini(opts: LlmGenerateOptions, model: string, timeoutMs: number): Promise<LlmResult> {
  const apiKey = config.GEMINI_API_KEY.trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: 'user', parts: [{ text: opts.prompt }] }],
        generationConfig: {
          maxOutputTokens: opts.maxTokens ?? 256,
          temperature: 0.2,
          ...(opts.jsonMode ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    });

    if (res.status === 429) {
      throw Object.assign(new Error('Gemini rate limited'), { status: 429 });
    }
    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
    if (!text) throw new Error('Gemini returned empty response');

    return { text, provider: 'gemini', model };
  } finally {
    clearTimeout(timer);
  }
}

async function callGroq(opts: LlmGenerateOptions, model: string, timeoutMs: number): Promise<LlmResult> {
  const apiKey = config.GROQ_API_KEY.trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: opts.system },
          { role: 'user', content: opts.prompt },
        ],
        max_tokens: opts.maxTokens ?? 256,
        temperature: 0.2,
        ...(opts.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });

    if (res.status === 429) {
      throw Object.assign(new Error('Groq rate limited'), { status: 429 });
    }
    if (!res.ok) {
      throw new Error(`Groq HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) throw new Error('Groq returned empty response');

    return { text, provider: 'groq', model };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Single provider-agnostic LLM entry point (Gemini, Groq, or `auto` = Groq -> Gemini fallback).
 * Returns null on missing config, timeout, quota limit, or error so callers always fall back cleanly.
 */
export async function generateText(opts: LlmGenerateOptions): Promise<LlmResult | null> {
  if (!isLlmConfigured()) {
    return null;
  }

  const order: Array<'gemini' | 'groq'> =
    config.LLM_PROVIDER === 'auto'
      ? (['groq', 'gemini'] as Array<'gemini' | 'groq'>).filter((p) =>
          p === 'groq' ? Boolean(config.GROQ_API_KEY.trim()) : Boolean(config.GEMINI_API_KEY.trim())
        )
      : [config.LLM_PROVIDER as 'gemini' | 'groq'];

  const timeoutMs = opts.timeoutMs ?? config.LLM_TIMEOUT_MS;

  for (const provider of order) {
    const model = activeModelName(provider);
    const started = Date.now();
    try {
      const result =
        provider === 'gemini'
          ? await callGemini(opts, model, timeoutMs)
          : await callGroq(opts, model, timeoutMs);
      void logAiUsage({
        provider,
        model,
        feature: opts.feature,
        status: 'ok',
        latencyMs: Date.now() - started,
      });
      return result;
    } catch (err) {
      const isRateLimit = Boolean(
        err && typeof err === 'object' && (err as { status?: number }).status === 429
      );
      void logAiUsage({
        provider,
        model,
        feature: opts.feature,
        status: isRateLimit ? 'rate_limited' : 'error',
        latencyMs: Date.now() - started,
      });
    }
  }

  return null;
}
