# Telegram Report Bot - Cloudflare Workers

Rewritten from Python (aiogram) to Node.js for Cloudflare Workers deployment.

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Install Wrangler CLI globally (if not installed)
```bash
npm install -g wrangler
```

### 3. Login to Cloudflare
```bash
wrangler login
```

### 4. Create D1 database
```bash
wrangler d1 create reportbot
```

Copy the `database_id` from output and paste it into `wrangler.toml` replacing `placeholder`.

### 5. Initialize database schema
```bash
wrangler d1 execute reportbot --file=schema.sql
```

### 6. Set secrets
```bash
wrangler secret put BOT_TOKEN
wrangler secret put ADMIN_ID
```

Paste your bot token and admin ID when prompted.

### 7. Deploy
```bash
npm run deploy
```

### 8. Set webhook
After deployment, Cloudflare gives you a URL like `https://reportbot.your-subdomain.workers.dev`

Set the webhook:
```bash
curl -X POST https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook \
  -H "Content-Type: application/json" \
  -d '{"url": "https://reportbot.your-subdomain.workers.dev"}'
```

## Local Development

```bash
npm run dev
```

This starts a local server. To test locally, you need to set up a tunnel (ngrok, cloudflared) and set webhook to the tunnel URL.

## Features

- `/ping` - health check
- `/flag` - flag a report (reply to message)
- `/invalidate` - admin invalidates a report (reply to message)
- `/status` - 7-day status grid
- Automatic report detection with `#bericht` tag (300+ chars)
- Copy detection (30-day window)
- ⭐ badge for members joined 30+ days ago
- Daily report at 00:00 Tehran time (via cron trigger)
- Multi-group support

## Cron Trigger

The bot runs scheduled tasks daily at 00:00 (UTC midnight by default in Cloudflare). To run at Tehran midnight:
- Cron runs at UTC 00:00 (which is Tehran 03:30)
- Adjust cron to `30 20 * * *` in `wrangler.toml` for Tehran 00:00

Actually, the code uses Tehran timezone internally so it posts yesterday's report correctly regardless of when cron fires. The current setting `0 0 * * *` fires at midnight UTC, which is 3:30 AM Tehran time, but it will post the previous day's report correctly.

## Database

Uses Cloudflare D1 (SQLite). Schema in `schema.sql`.

Tables:
- `groups` - registered chats
- `members` - chat members with join dates
- `reports` - daily reports with copy detection
- `flags` - report flags
- `excuses` - excused dates
- `settings` - per-chat settings
