const { getDb } = require("./_db");

// WARNING: if this repo is public on GitHub, anyone can read this key and send fake data as your app.
// Safer: delete this line and set APP_KEY in Vercel -> Settings -> Environment Variables instead.
const FALLBACK_APP_KEY = "Isanka#000";

// What the keyboard app sends: see Stats.kt. Never keystrokes or text, only these fields.
const STR = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const NUM = (v) => (typeof v === "number" && isFinite(v) ? v : 0);

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ ok: false });

  const appKey = process.env.APP_KEY || FALLBACK_APP_KEY;
  if (appKey && req.headers["x-app-key"] !== appKey) {
    return res.status(401).json({ ok: false });
  }

  let body = req.body;
  if (!body || typeof body === "string") {
    try {
      body = JSON.parse(body || "{}");
    } catch (e) {
      return res.status(400).json({ ok: false });
    }
  }

  const id = STR(body.id, 36);
  if (!id) return res.status(400).json({ ok: false });

  const doc = {
    id,
    e: STR(body.e, 40) || "open",
    p: STR(body.p, 40),
    v: NUM(body.v),
    vn: STR(body.vn, 20),
    sdk: NUM(body.sdk),
    br: STR(body.br, 24),
    md: STR(body.md, 40),
    lg: STR(body.lg, 8),
  };

  try {
    const db = await getDb();
    const now = new Date();

    await db.collection("events").insertOne({ ...doc, ts: now });

    await db.collection("devices").updateOne(
      { id },
      {
        $set: { lastSeen: now, ...doc },
        $setOnInsert: { firstSeen: now },
        $inc: { events: 1, [`opens.${doc.e === "open" ? 1 : 0}`]: 0 },
      },
      { upsert: true }
    );
    if (doc.e === "open") {
      await db.collection("devices").updateOne({ id }, { $inc: { opens: 1 } });
    }

    // keep the events collection from growing forever: about 60 days of history is enough for the dashboard
    const cutoff = new Date(now.getTime() - 60 * 24 * 3600 * 1000);
    db.collection("events").deleteMany({ ts: { $lt: cutoff } }).catch(() => {});

    res.status(200).json({ ok: true });
  } catch (e) {
    console.error("track failed", e);
    res.status(500).json({ ok: false });
  }
};
