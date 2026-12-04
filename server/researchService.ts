import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  ALLOWED_INDUSTRIES,
  normalizeToAllowedIndustry,
} from '../src/data/allowedIndustries.ts';

const LITE_MODEL = 'gemini-3.1-flash-lite';
const HYDROGEN_MODEL = 'gemini-4-hydrogen';

export type ResearchMode = 'fast' | 'grounded';

function getAiClient(apiKeyOverride?: string): GoogleGenAI {
  const apiKey = apiKeyOverride?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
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
2. When Google Search grounding is enabled, perform thorough web verification across the company's official website, business registries, and corporate profiles to resolve its exact primary industry.
3. "primaryIndustry" MUST be an exact character-for-character match from the Allowed Industries list below. Never invent or alter category names.
4. Keep "notes" to one short sentence (under 15 words).
5. Set "confidence" to "High" for clear matches, "Medium" for diversified/broad fallback matches, or "Low" if ambiguous or unknown.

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
  return JSON.parse(cleaned) as Record<string, unknown>;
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

function isSchemaToolConflictError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('400') ||
    msg.includes('INVALID_ARGUMENT') ||
    msg.includes('controlled generation') ||
    msg.includes('JSON')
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
      const isHardQuota = msg.includes('limit: 0') || msg.includes('exceeded your current quota');
      const isTransient =
        !isHardQuota &&
        (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('DEADLINE_EXCEEDED'));
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
    }
  }
  throw lastError;
}

interface ExecutionTier {
  model: string;
  useSearch: boolean;
}

function getExecutionTiers(mode: ResearchMode): ExecutionTier[] {
  if (mode === 'grounded') {
    return [
      { model: HYDROGEN_MODEL, useSearch: true },
      { model: LITE_MODEL, useSearch: true },
      { model: LITE_MODEL, useSearch: false },
      { model: HYDROGEN_MODEL, useSearch: false },
    ];
  }
  return [
    { model: LITE_MODEL, useSearch: false },
    { model: HYDROGEN_MODEL, useSearch: false },
  ];
}

async function executeLightweightResearch(params: {
  prompt: string;
  schema: Record<string, unknown>;
  mode: ResearchMode;
  apiKey?: string;
}): Promise<{
  parsed: Record<string, unknown>;
  usedSearch: boolean;
}> {
  const ai = getAiClient(params.apiKey);
  const tiers = getExecutionTiers(params.mode);
  let lastError: unknown;

  for (const tier of tiers) {
    const thinkingConfig =
      tier.model === HYDROGEN_MODEL
        ? {
            thinkingLevel:
              params.mode === 'grounded' ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
          }
        : undefined;

    try {
      const response = await withTransientRetry(() =>
        ai.models.generateContent({
          model: tier.model,
          contents: params.prompt,
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            ...(tier.useSearch ? { tools: [{ googleSearch: {} }] } : {}),
            responseMimeType: 'application/json',
            responseSchema: params.schema,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        }),
      );

      const parsed = parseJsonSafely(response.text);
      return { parsed, usedSearch: tier.useSearch };
    } catch (err) {
      lastError = err;

      if (tier.useSearch && isSchemaToolConflictError(err)) {
        try {
          const grounded = await withTransientRetry(() =>
            ai.models.generateContent({
              model: tier.model,
              contents: params.prompt,
              config: {
                systemInstruction: SYSTEM_INSTRUCTION,
                tools: [{ googleSearch: {} }],
                ...(thinkingConfig ? { thinkingConfig } : {}),
              },
            }),
          );
          const structured = await withTransientRetry(() =>
            ai.models.generateContent({
              model: LITE_MODEL,
              contents: `Extract the JSON result from this classification:\n\n${grounded.text ?? ''}`,
              config: {
                responseMimeType: 'application/json',
                responseSchema: params.schema,
              },
            }),
          );
          const parsed = parseJsonSafely(structured.text);
          return { parsed, usedSearch: true };
        } catch (twoStepErr) {
          lastError = twoStepErr;
          if (isQuotaOrRateError(twoStepErr)) continue;
          throw twoStepErr;
        }
      }

      if (isQuotaOrRateError(err)) {
        continue;
      }

      throw err;
    }
  }

  throw lastError;
}

function normalizeRecord(
  raw: Record<string, unknown>,
  inputCompany: string,
  mode: ResearchMode,
  usedSearch: boolean,
) {
  const validConfidence = new Set(['High', 'Medium', 'Low']);
  const confidenceRaw = String(raw.confidence ?? 'Medium');
  let confidence = validConfidence.has(confidenceRaw) ? confidenceRaw : 'Medium';
  let notes = String(raw.notes || '').trim();

  if (mode === 'grounded' && !usedSearch) {
    if (confidence === 'High') confidence = 'Medium';
    const note = 'Classified without web search due to search quota limits.';
    notes = notes ? `${notes} (${note})` : note;
  }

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
  options?: { apiKey?: string },
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const company = typeof body?.company === 'string' ? body.company.trim() : '';
  const hint = typeof body?.hint === 'string' ? body.hint.trim() : '';
  const mode: ResearchMode = body?.mode === 'grounded' ? 'grounded' : 'fast';

  if (!company) {
    return { status: 400, payload: { error: 'Company name is required.' } };
  }
  if (company.length > 200) {
    return { status: 400, payload: { error: 'Company name must be under 200 characters.' } };
  }

  const prompt =
    mode === 'grounded'
      ? `Perform in-depth Google Search verification of official website, business descriptions, and core revenue operations to classify: ${company}${hint ? ` (Hint: ${hint})` : ''}`
      : `Classify: ${company}${hint ? ` (Hint: ${hint})` : ''}`;

  try {
    const { parsed, usedSearch } = await executeLightweightResearch({
      prompt,
      schema: classificationSchema,
      mode,
      apiKey: options?.apiKey,
    });

    return {
      status: 200,
      payload: normalizeRecord(parsed, company, mode, usedSearch),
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
  options?: { apiKey?: string },
): Promise<{ status: number; payload: Record<string, unknown> }> {
  const rawList = Array.isArray(body?.companies) ? body.companies : [];
  const mode: ResearchMode = body?.mode === 'grounded' ? 'grounded' : 'fast';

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

  const prompt =
    mode === 'grounded'
      ? `Perform in-depth Google Search verification for each of these ${items.length} companies and return one item per itemIndex:\n${listText}`
      : `Classify each of these ${items.length} companies. Return one item per itemIndex:\n${listText}`;

  try {
    const { parsed, usedSearch } = await executeLightweightResearch({
      prompt,
      schema: batchClassificationSchema,
      mode,
      apiKey: options?.apiKey,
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
        classification: normalizeRecord(raw, item.company, mode, usedSearch),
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
