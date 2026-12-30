# BLOOD TikTok Multi Downloader — Node.js

Telegram bot: send a TikTok username / profile link / keyword, pick how many videos, get them as ZIP file(s).
Use only for videos you own or have permission to save.

## Requirements
- Linux VPS (or any machine that can run a long-lived process), **Node.js 18+**
- `ffmpeg`
- `yt-dlp` (installed by `npm run setup:ytdlp`, no Python needed)

## Install
```bash
sudo apt update && sudo apt install -y ffmpeg curl
# Node 18+ : https://nodejs.org  (or: sudo apt install -y nodejs npm)
npm install
npm run setup:ytdlp
cp .env.example .env
nano .env        # put TELEGRAM_BOT_TOKEN from @BotFather
npm start
```
Keep yt-dlp fresh (TikTok changes often): re-run `npm run setup:ytdlp` regularly.

## Run 24/7
```bash
sudo cp tiktok-bot.service /etc/systemd/system/     # edit paths/user first
sudo systemctl daemon-reload && sudo systemctl enable --now tiktok-bot
sudo journalctl -u tiktok-bot -f
```
Or with pm2: `npm i -g pm2 && pm2 start index.js --name tiktok-bot && pm2 save`

## Config (.env)
| Variable | Default | Meaning |
|---|---:|---|
| `TELEGRAM_BOT_TOKEN` | – | BotFather token (required) |
| `MAX_PROFILE_VIDEOS` | 1000 | Max videos listed per profile/search |
| `PROFILE_CACHE_SECONDS` | 1800 | Cache time for lists |
| `DOWNLOAD_TIMEOUT_SECONDS` | 240 | Per-video timeout |
| `PROGRESS_INTERVAL_SECONDS` | 3 | Progress message refresh |
| `MAX_CONCURRENT_JOBS` | 2 | Parallel user jobs |
| `DOWNLOAD_WORKERS` | 4 | Parallel videos per job |
| `FRAGMENT_WORKERS` | 8 | Parallel fragments per video |
| `MAX_PENDING_JOBS` | 100 | Safety limit |
| `MAX_ZIP_MB` | 45 | Max size per ZIP part (Telegram bot limit is 50 MB) |
| `YTDLP_BIN` | auto | Custom yt-dlp path |

## Pterodactyl / panel hosting (no sudo)
1. Files tab → **New File** → name it `.env` → add `TELEGRAM_BOT_TOKEN=<your token>` → Save.
2. Start the server. `npm install` automatically downloads yt-dlp (postinstall) and a bundled ffmpeg (`ffmpeg-static`).
3. To update yt-dlp later: delete the `bin/` folder and restart.

## Features
- **Single link:** send a TikTok video/photo link → buttons: VIDEO HD, VIDEO SD, MP3, PHOTOS (no watermark, via tikwm API with yt-dlp fallback).
- **Profile / keyword:** send `@user` or a search word → choose amount → ZIP parts.
- **Limits:** `DAILY_LIMIT` videos/user/day (resets at Sri Lanka midnight), `COOLDOWN_SECONDS` between requests, **CANCEL** button during bulk downloads, auto cleanup of old temp files.
- **Admin** (`ADMIN_IDS`): `/admin`, `/stats`, `/broadcast`, `/ban`, `/unban`, `/banned`, `/cleanup`. Admins have no limits.
- **Force-join:** set `FORCE_JOIN_CHANNEL=@yourchannel` (bot must be admin there).
- `/myid` shows your numeric Telegram ID.

## Hiru News
`/hiru` shows the top story with its photo. Buttons: ◀ ▶ to browse, 🔗 to open the full article, and category buttons
(Top, Most read, More, World, Sports, Business, Entertainment, TV bulletins).
Shortcuts: `/hiru sports`, `/hiru business`, `/hiru tv`, `/hiru world` ...
Set `HIRU_API_KEY` / `HIRU_API_URL` in `.env` if they change.

## Welcome message & owner button
`/start` shows a styled welcome message with buttons: **Hiru News**, **How to Use**, **Join Channel** (if `CHANNEL_URL` / force-join is set) and **Contact Owner**.
`/help` and `/owner` are also available. Set `OWNER_USERNAME` (recommended) so the Contact Owner button opens your Telegram chat; without it the bot uses `OWNER_PHONE`.
A banner (`assets/welcome.png`) is shown above the welcome text by default. To use your own: replace that file (PNG/JPG, ideally 1280×640), or set `WELCOME_IMAGE=<https URL or file path>` in `.env`. The image is uploaded to Telegram only once and then reused.
