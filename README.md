# ZETA AI web

    npm install
    npm start
    npm test

Open http://localhost:8080. Settings: see .env.example.

## Smart model engine (engine/)

| File | Job |
|---|---|
| registry.js | The models that exist, their capabilities and configured rankings |
| classifier.js | Task category, by patterns (no extra AI call) |
| router.js | Auto / Fast / Balanced / Quality / Manual ordering |
| fallback.js | Tries each model once, within a time budget |
| health.js | Counts from real requests only, in memory |
| preferences.js | Each visitor's chosen mode (data/web_prefs.json or MongoDB) |
| index.js | Joins them; data for the dashboard |

Provider calls stay in ai.js, gemini.js, supun.js and images.js.

## API
- `GET /api/engine`: models, preference, recent choices for this visitor
- `POST /api/engine/prefs` `{ "mode": "auto|fast|balanced|quality|manual", "model": "kimi" }`
- `POST /api/chat`: unchanged request; the answer may also hold `route`

## Settings
- `SUPUN_API_KEY` (required for Claude, Kimi, DeepSeek, images, logos)
- `AI_ORDER`: chat models that may be used
- `MODEL_MAX_ATTEMPTS`: 1-10, default 5
- Optional, as before: `ROUTER_ORDER`, `AI_API_URL`, `SUPUN_API_URL`, `WEB_DEADLINE`
