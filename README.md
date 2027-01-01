# zeta-stats

The server your Zeta Board app already reports to (see `Stats.kt` and `RemoteCfg.kt` in the app — no app changes needed).

## Deploy (Vercel, free)

1. Push this folder to its own GitHub repo (e.g. `zeta-stats`).
2. On vercel.com, **New Project** → import that repo → Deploy (no build settings needed).
3. Make a free MongoDB Atlas cluster (mongodb.com/atlas) → get its connection string.
4. In the Vercel project → Settings → Environment Variables, add:
   - `MONGODB_URI` = your Atlas connection string
   - `APP_KEY` = any long random text you choose (the app must send the same value)
   - `DASH_KEY` = a different long random text, only for you — this opens the dashboard
5. Redeploy (Deployments tab → ⋯ → Redeploy) so the new variables take effect.
6. Open `https://your-project.vercel.app` and enter your `DASH_KEY` to see the dashboard.

## Connect the app

In Firebase Console → Remote Config, set:
- `stats_url` = `https://your-project.vercel.app`
- `stats_key` = the same text as `APP_KEY` above

Publish changes. Phones pick it up the next time the app or keyboard opens (no new APK needed).

## What it shows

Online now (seen in the last 3 minutes), active today / this week, total devices, most-used tools, app
versions, and a table of devices with phone model, Android version, app version, language and last-seen time.

## What it never stores

No keystrokes, no typed text, no contacts — only a random install id, app/Android version, phone brand and
model, system language, and which tool/theme/wallpaper was used. This matches exactly what `Stats.kt` sends.
