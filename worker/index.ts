import {
  handleBatchCompaniesRequest,
  handleSingleCompanyRequest,
  type WorkersAiBinding,
} from '../server/researchService.ts';

interface WorkerEnv {
  GEMINI_API_KEY?: string;
  GROQ_API_KEY?: string;
  AI?: WorkersAiBinding;
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return jsonResponse({ ok: true });
    }

    if (url.pathname === '/api/research-company') {
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, 405);
      }
      try {
        const body = (await request.json()) as Record<string, unknown>;
        const { status, payload } = await handleSingleCompanyRequest(body, {
          apiKey: env.GEMINI_API_KEY,
          groqApiKey: env.GROQ_API_KEY,
          ai: env.AI,
        });
        return jsonResponse(payload, status);
      } catch {
        return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
      }
    }

    if (url.pathname === '/api/research-batch') {
      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, 405);
      }
      try {
        const body = (await request.json()) as Record<string, unknown>;
        const { status, payload } = await handleBatchCompaniesRequest(body, {
          apiKey: env.GEMINI_API_KEY,
          groqApiKey: env.GROQ_API_KEY,
          ai: env.AI,
        });
        return jsonResponse(payload, status);
      } catch {
        return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'API endpoint not found' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
