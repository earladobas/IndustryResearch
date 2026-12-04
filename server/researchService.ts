import { GoogleGenAI, Type } from '@google/genai';
import {
  ALLOWED_INDUSTRIES,
  normalizeToAllowedIndustry,
} from '../src/data/allowedIndustries.ts';

const LITE_MODEL = 'gemini-3.1-flash-lite';
const GROQ_MODELS = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'] as const;
const CLOUDFLARE_AI_MODEL = '@cf/meta/llama-3.1-8b-instruct';

export type ResearchMode = 'fast' | 'grounded';

export interface WorkersAiBinding {
  run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
}

export interface ResearchRuntimeOptions {
  apiKey?: string;
  groqApiKey?: string;
  ai?: WorkersAiBinding;
}

function getAiClient(apiKeyOverride?: string): GoogleGenAI | null {
  const apiKey = apiKeyOverride?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const singleClassificationProperties = {
  officialName: {
    type: Type.STRING,
    description: 'Clean canonical company name.',
  },
  primaryIndustry: {
    type: Type.STRING,
    description:
      'Exact industry string chosen strictly from the Allowed Industries list in the system instruction.',
  },
  confidence: {
    type: Type.STRING,
    description: 'One of: High, Medium, Low.',
  },
  notes: {
    type: Type.STRING,
    description: 'Brief 1-sentence reason for the classification.',
  },
};

const classificationSchema = {
  type: Type.OBJECT,
  properties: singleClassificationProperties,
  required: ['officialName', 'primaryIndustry', 'confidence', 'notes'],
};

const batchClassificationSchema = {
  type: Type.OBJECT,
  properties: {
    results: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          itemIndex: {
            type: Type.INTEGER,
            description: 'Zero-based index matching the input company item.',
          },
          ...singleClassificationProperties,
        },
        required: ['itemIndex', 'officialName', 'primaryIndustry', 'confidence', 'notes'],
      },
    },
  },
  required: ['results'],
};

const ALLOWED_INDUSTRIES_PROMPT_LIST = ALLOWED_INDUSTRIES.join(' | ');

const SYSTEM_INSTRUCTION = `You are a fast, accurate company industry classifier.
Classify each company's primary revenue-generating industry using ONLY the exact strings from the Allowed Industries list below.

Rules:
1. Classify based on the company's actual core business (distinguish software/platform providers from the customer vertical they serve).
2. "primaryIndustry" MUST be an exact character-for-character match from the Allowed Industries list below. Never invent or alter category names.
3. Keep "notes" to one short sentence (under 15 words).
4. Set "confidence" to "High" for clear matches, "Medium" for diversified/broad fallback matches, or "Low" if ambiguous or unknown.

Allowed Industries:
${ALLOWED_INDUSTRIES_PROMPT_LIST}`;

function parseJsonSafely(raw: string | undefined): Record<string, unknown> {
  const text = (raw ?? '').trim();
  if (!text) {
    throw new Error('Model returned an empty response.');
  }
  const cleaned = text
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
    }
    throw new Error('Model returned invalid JSON.');
  }
}

function extractCleanErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { message?: string };
      };
      if (parsed?.error?.message) {
        return parsed.error.message;
      }
    }
  } catch {
    // Fall back to raw message
  }
  return raw;
}

function isQuotaOrRateError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
}

function isDailyOrHardQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('limit: 0') ||
    msg.includes('per day') ||
    msg.includes('PerDay') ||
    msg.includes('free_tier_requests')
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isHardQuota = isDailyOrHardQuotaError(err);
      const isRateOrTransient =
        !isHardQuota &&
        (isQuotaOrRateError(err) ||
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('DEADLINE_EXCEEDED'));
      if (!isRateOrTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  throw lastError;
}

async function tryGroqClassification(params: {
  prompt: string;
  isBatch: boolean;
  groqApiKey?: string;
}): Promise<Record<string, unknown> | null> {
  const apiKey = params.groqApiKey?.trim() || process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  const jsonContract = params.isBatch
    ? 'Return ONLY a JSON object with shape {"results":[{"itemIndex":0,"officialName":"...","primaryIndustry":"...","confidence":"High|Medium|Low","notes":"..."}]}.'
    : 'Return ONLY a JSON object with shape {"officialName":"...","primaryIndustry":"...","confidence":"High|Medium|Low","notes":"..."}.';

  for (const model of GROQ_MODELS) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: `${SYSTEM_INSTRUCTION}\n\n${jsonContract}` },
            { role: 'user', content: params.prompt },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        if (res.status === 429) continue;
        console.warn(`[groq] HTTP ${res.status} for ${model}`);
        continue;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content;
      if (content) {
        return parseJsonSafely(content);
      }
    } catch (err) {
      console.warn(
        `[groq] Request failed for ${model}:`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  return null;
}

async function tryCloudflareAiClassification(params: {
  prompt: string;
  isBatch: boolean;
  ai?: WorkersAiBinding;
}): Promise<Record<string, unknown> | null> {
  if (!params.ai) {
    return null;
  }

  const jsonContract = params.isBatch
    ? 'Return ONLY valid JSON with shape {"results":[{"itemIndex":0,"officialName":"...","primaryIndustry":"...","confidence":"High|Medium|Low","notes":"..."}]}. Do not include markdown or extra text.'
    : 'Return ONLY valid JSON with shape {"officialName":"...","primaryIndustry":"...","confidence":"High|Medium|Low","notes":"..."}. Do not include markdown or extra text.';

  try {
    const result = (await params.ai.run(CLOUDFLARE_AI_MODEL, {
      messages: [
        { role: 'system', content: `${SYSTEM_INSTRUCTION}\n\n${jsonContract}` },
        { role: 'user', content: params.prompt },
      ],
      temperature: 0.1,
      max_tokens: params.isBatch ? 2200 : 350,
    })) as { response?: string } | string;

    const text = typeof result === 'string' ? result : result?.response;
    return parseJsonSafely(text);
  } catch (err) {
    console.warn(
      '[cloudflare-ai] Fallback failed:',
      err instanceof Error ? err.message : String(err),
    );
    return null;
  }
}

async function executeLightweightResearch(params: {
  prompt: string;
  schema: Record<string, unknown>;
  isBatch: boolean;
  options?: ResearchRuntimeOptions;
}): Promise<Record<string, unknown>> {
  const ai = getAiClient(params.options?.apiKey);
  let lastError: unknown = null;

  if (ai) {
    try {
      const response = await withTransientRetry(() =>
        ai.models.generateContent({
          model: LITE_MODEL,
          contents: params.prompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: params.schema,
          },
        }),
      );

      return parseJsonSafely(response.text);
    } catch (err) {
      lastError = err;
      if (!isQuotaOrRateError(err)) {
        const msg = err instanceof Error ? err.message : '';
        if (!msg.includes('NOT_FOUND') && !msg.includes('404')) {
          throw err;
        }
      }
    }
  }

  const groqParsed = await tryGroqClassification({
    prompt: params.prompt,
    isBatch: params.isBatch,
    groqApiKey: params.options?.groqApiKey,
  });
  if (groqParsed) {
    return groqParsed;
  }

  const cfParsed = await tryCloudflareAiClassification({
    prompt: params.prompt,
    isBatch: params.isBatch,
    ai: params.options?.ai,
  });
  if (cfParsed) {
    return cfParsed;
  }

  if (lastError) {
    throw lastError;
  }
  throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
}

function normalizeRecord(raw: Record<string, unknown>, inputCompany: string) {
  const validConfidence = new Set(['High', 'Medium', 'Low']);
  const confidenceRaw = String(raw.confidence ?? 'Medium');
  const confidence = validConfidence.has(confidenceRaw) ? confidenceRaw : 'Medium';
  const notes = String(raw.notes || '').trim();

  return {
    inputQuery: inputCompany,
    officialName: String(raw.officialName || inputCompany).trim(),
    primaryIndustry: normalizeToAllowedIndustry(String(raw.primaryIndustry || '')),
    confidence,
    notes,
    researchedAt: new Date().toISOString(),
  };
}

export function formatResearchError(err: unknown, contextLabel: string): {
  status: number;
  error: string;
} {
  const rawMessage = err instanceof Error ? err.message : 'Failed to classify company.';
  const cleanMessage = extractCleanErrorMessage(err);
  console.error(`[research] Error for ${contextLabel}:`, rawMessage);

  if (rawMessage.includes('GEMINI_API_KEY')) {
    return {
      status: 500,
      error: 'Server Gemini API key is not configured. Please check your GEMINI_API_KEY environment variable.',
    };
  }
  if (rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('403')) {
    return {
      status: 403,
      error: 'API key permission denied. Please verify your GEMINI_API_KEY configuration.',
    };
  }
  if (rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 400,
      error: 'Invalid Gemini API key. Please check your GEMINI_API_KEY configuration.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      error: `Gemini API quota exceeded. Check your API plan or retry shortly. (${cleanMessage})`,
    };
  }
  return { status: 500, error: cleanMessage };
}

export async function handleSingleCompanyRequest(
  body: {
    company?: unknown;
    hint?: unknown;
    mode?: unknown;
  },
  options?: ResearchRuntimeOptions,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const company = typeof body?.company === 'string' ? body.company.trim() : '';
  const hint = typeof body?.hint === 'string' ? body.hint.trim() : '';

  if (!company) {
    return { status: 400, payload: { error: 'Company name is required.' } };
  }
  if (company.length > 200) {
    return { status: 400, payload: { error: 'Company name must be under 200 characters.' } };
  }

  const prompt = `Classify: ${company}${hint ? ` (Hint: ${hint})` : ''}`;

  try {
    const parsed = await executeLightweightResearch({
      prompt,
      schema: classificationSchema,
      isBatch: false,
      options,
    });

    return {
      status: 200,
      payload: normalizeRecord(parsed, company),
    };
  } catch (err) {
    const formatted = formatResearchError(err, `"${company}"`);
    return { status: formatted.status, payload: { error: formatted.error } };
  }
}

export async function handleBatchCompaniesRequest(
  body: {
    companies?: Array<{ company?: unknown; hint?: unknown }>;
    mode?: unknown;
  },
  options?: ResearchRuntimeOptions,
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const rawList = Array.isArray(body?.companies) ? body.companies : [];

  if (rawList.length === 0 || rawList.length > 25) {
    return {
      status: 400,
      payload: { error: 'Batch must contain between 1 and 25 companies.' },
    };
  }

  const items = rawList.map((entry, idx) => ({
    itemIndex: idx,
    company: typeof entry?.company === 'string' ? entry.company.trim() : '',
    hint: typeof entry?.hint === 'string' ? entry.hint.trim() : '',
  }));

  if (items.some((i) => !i.company || i.company.length > 200)) {
    return {
      status: 400,
      payload: { error: 'Each company name must be 1 to 200 characters.' },
    };
  }

  const listText = items
    .map((i) => (i.hint ? `[${i.itemIndex}] ${i.company} (${i.hint})` : `[${i.itemIndex}] ${i.company}`))
    .join('\n');

  const prompt = `Classify each of these ${items.length} companies. Return one item per itemIndex:\n${listText}`;

  try {
    const parsed = await executeLightweightResearch({
      prompt,
      schema: batchClassificationSchema,
      isBatch: true,
      options,
    });

    const rawResults = Array.isArray(parsed.results)
      ? (parsed.results as Array<Record<string, unknown>>)
      : [];

    const byIndex = new Map<number, Record<string, unknown>>();
    rawResults.forEach((r, fallbackIdx) => {
      const idx = typeof r.itemIndex === 'number' ? r.itemIndex : fallbackIdx;
      byIndex.set(idx, r);
    });

    const normalized = items.map((item) => {
      const raw = byIndex.get(item.itemIndex);
      if (!raw) {
        return {
          itemIndex: item.itemIndex,
          error: 'Entity omitted from batch response.',
          classification: null,
        };
      }
      return {
        itemIndex: item.itemIndex,
        error: null,
        classification: normalizeRecord(raw, item.company),
      };
    });

    return { status: 200, payload: { results: normalized } };
  } catch (err) {
    const formatted = formatResearchError(
      err,
      `batch(${items.map((i) => i.company).join(', ')})`,
    );
    return { status: formatted.status, payload: { error: formatted.error } };
  }
}
