# Hosting on Vercel — Step by Step

## What was prepared in the code
- `vercel.json` — builds the React site (`client/dist`) served at `/` and runs the Express API as a serverless function at `/api/*`
- `api/index.js` — Vercel entry that reuses `server/app.js`
- `server/app.js` — Express app separated from `server/index.js` (local `app.listen` no longer runs on Vercel)
- `server/middleware/db.js` — cached MongoDB connection awaited per request
- `server/routes/upload.js` — in-memory uploads (Vercel disk is read-only)
- `client/vite.config.js` — local `/api` proxy so local and Vercel use the same relative API URLs

## Step 1: Fix MongoDB first (important)
The current `MONGO_URI` points to `cluster0.8wbglre.mongodb.net`, and **that hostname no longer resolves** — the cluster is deleted, paused with changed DNS, or replaced.

1. Open **MongoDB Atlas** → **Clusters**
2. Confirm your cluster exists and is **Active** (or create a free M0 cluster)
3. **Network Access** → **Add IP Address** → `0.0.0.0/0` (permanent, comment "Vercel access"). Delete temporary 5-day entries.
4. **Database Access** → create a user with read/write access to `lecturedb`
5. **Connect** → **Connect your application** → copy the `mongodb+srv://...` string (with the real password)
6. Save it as `MONGO_URI` — you will paste it into Vercel in Step 4

## Step 2: Push the latest code to GitHub
From the project root (`...\ai-lecture-summarizer\server\ai-lecture-summarizer\ai-lecture-summarizer`):
```bash
git add .
git commit -m "Editorial dark UI and Vercel serverless setup"
git push origin main
```

## Step 3: Import into Vercel
1. Go to **vercel.com** and sign in with GitHub
2. **Add New → Project** → import `mohit20678/ai-lecture-summarizer`
3. **Root Directory**: leave it as the default (repo root `/`) — the GitHub repo root already contains `client`, `server`, `api` and `vercel.json`. Do **not** change it.
4. Before deploying, add the Environment Variables below (Step 4), then click **Deploy**.

## Step 4: Add Environment Variables
In Vercel → **Project → Settings → Environment Variables**, add for Production (and Preview):

| Name | Value |
| --- | --- |
| `MONGO_URI` | Your working `mongodb+srv://...` string |
| `JWT_SECRET` | A long random secret (e.g. generated with `openssl rand -hex 32`) |
| `OPENAI_API_KEY` | Your OpenAI key (`sk-...`) — used only when no Groq key is set |
| `TRANSCRIBE_MODEL` | `gpt-transcribe` (or your working model) |
| `SUMMARY_MODEL` | `gpt-6-luna` (or your working model) |
| `GROQ_API_KEY` | **Recommended free option** from `console.groq.com` (`gsk_...`) — automatically switches the app to Groq |
| `AI_PROVIDER` | Optional: `groq` or `openai` to force a provider (`groq` is auto when the key exists) |
| `GROQ_MODEL` | Optional: defaults to `qwen/qwen3.8-27b` |
| `GROQ_TRANSCRIBE_MODEL` | Optional: defaults to `whisper-large-v3-turbo` |
| `GROQ_VISION_MODEL` | Optional: only if your Groq account includes a vision model; otherwise images use OpenAI vision |
| `GOOGLE_CLIENT_ID` | Optional, only for Google login |
| `GOOGLE_CLIENT_SECRET` | Optional, only for Google login |
| `GOOGLE_CALLBACK_URL` | Optional: `https://your-domain.vercel.app/api/google/callback` |
| `FRONTEND_URL` | Optional: `https://your-domain.vercel.app` (Google login redirect target) |

Never commit `.env` — `server/.env` is gitignored and Vercel uses its own variables.

## Step 5: Redeploy
**Deployments → ... → Redeploy** (or push any commit). Your site appears at `https://<project>.vercel.app`.

## Free-plan limits to know
| Limit | Vercel Hobby | What it means |
| --- | --- | --- |
| Request body | 4.5 MB | PDFs/audio larger than 4.5 MB are rejected on the free plan |
| Function duration | 60s (set in `vercel.json`) | Very long lectures may time out |
| OpenAI quota | Your API account | Vercel does not remove OpenAI rate limits |

For large files, upgrade Vercel or move uploads to a dedicated host later.

## Verify after deploy
- `https://<project>.vercel.app/api/health` → `{"status":"ok","db":"connected",...}`
- Open the site, register/login, upload a short PDF, and check that it appears in the sidebar
