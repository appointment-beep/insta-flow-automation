# InstaFlow — Instagram DM & Comment Automation on Cloudflare Workers

A full-stack Instagram DM, Post/Reel Comment, and Story Reply automation platform with a live dashboard, built on **Cloudflare Workers**, **Workers Static Assets**, **Cloudflare D1 (SQLite)**, **Hono**, and **React + Tailwind CSS**.

## Features

- **Meta Webhook Verification & Signature Security**: Handles `GET /api/webhooks/instagram` challenge verification and verifies `X-Hub-Signature-256` HMAC-SHA256 payloads with constant-time comparisons.
- **Comment-to-DM & DM Keyword Rules Engine**:
  - Trigger on **Post/Reel Comments**, **Direct Messages**, or **Story Replies**.
  - Target specific Media IDs or wildcard (`*`) across all posts.
  - Match modes: `contains`, `exact`, `regex`, or `any` (catch-all), plus exclude keywords.
  - Randomized public comment reply variants + private DM response with optional **CTA URL button**.
  - Per-user rule cooldowns to prevent duplicate replies.
- **Live Webhook Simulator**: Test rules, template variables (`{{username}}`, `{{keyword}}`), cooldowns, and D1 logging safely in Dry Run mode before connecting Meta.
- **Activity Logs & Contact CRM**: Filterable webhook audit trail and automatic contact capture in Cloudflare D1.

## Quick Start (Local Development)

```bash
npm install
npm run db:migrate:local
npm run dev
```

## Deploy to Cloudflare Workers

1. Authenticate Wrangler:
   ```bash
   npx wrangler login
   ```
2. Create the remote D1 database and update `database_id` in `wrangler.jsonc`:
   ```bash
   npx wrangler d1 create insta_flow_db
   ```
3. Apply migrations to remote D1:
   ```bash
   npm run db:migrate:remote
   ```
4. Set production secrets (recommended):
   ```bash
   npx wrangler secret put META_VERIFY_TOKEN
   npx wrangler secret put META_APP_SECRET
   npx wrangler secret put IG_ACCESS_TOKEN
   npx wrangler secret put DASHBOARD_ADMIN_KEY
   ```
5. Build and deploy:
   ```bash
   npm run deploy
   ```
