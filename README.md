# Earl's Industry Finder — Deployment Guide

This project is pre-configured for **Cloudflare Workers (Auto Deploy)** (`wrangler.jsonc` + `worker/index.ts`) and **Netlify** (`netlify.toml` + `netlify/functions/`).

## Deploying to Cloudflare (Auto Deploy)

> **Important:** Do **not** use Cloudflare's browser drag-and-drop uploader ("Upload assets" / Direct Upload) with the downloaded source ZIP—Cloudflare's browser uploader rejects projects that need a build step (`npm run build`) or contain `wrangler.jsonc`.

1. **Git Auto Deploy (Recommended)**:
   - Push this folder to a **GitHub** or **GitLab** repository.
   - In the Cloudflare dashboard, go to **Workers & Pages → Create → Workers → Import a repository** and select your repo.
   - Cloudflare automatically reads `wrangler.jsonc`, builds the frontend (`npm run build` → `dist/`), and deploys `worker/index.ts` for `/api/*` routes on every push.
   - *(Or deploy directly from your computer's terminal with `npm install && npm run deploy`.)*

2. **Add Your API Key(s)**:
   - In your Cloudflare Worker dashboard, go to **Settings → Variables and Secrets → Add** (or run `npx wrangler secret put GEMINI_API_KEY`).
   - Add a **Secret** named `GEMINI_API_KEY` with your Google AI Studio API key.
   - *(Optional)* Add `GROQ_API_KEY` (free tier at `console.groq.com`, no credit card required) as an automatic backup if Gemini hits daily quota. On Cloudflare Workers, the built-in Workers AI binding (`10,000 free neurons/day`) is also pre-configured automatically via `wrangler.jsonc`.

## Deploying to Netlify

1. **Upload / Connect Project**:
   - Push this folder to a GitHub/GitLab/Bitbucket repository and choose **Add new site → Import an existing project** in Netlify, **or** deploy directly from your terminal with the Netlify CLI:
     ```bash
     npm install
     npx netlify-cli login
     npx netlify-cli deploy --prod
     ```
   - *(Note: Netlify's browser drag-and-drop only hosts static HTML/JS files and does not deploy `netlify/functions/`, so use Git import or Netlify CLI.)*

2. **Add Your Gemini API Key**:
   - In your Netlify site dashboard, open **Site configuration → Environment variables**.
   - Add a variable named `GEMINI_API_KEY` with your Google AI Studio API key.
   - Trigger a redeploy (**Deploys → Trigger deploy**) so the serverless functions pick up the variable.

## Local Development

```bash
npm install
npm run dev
```
