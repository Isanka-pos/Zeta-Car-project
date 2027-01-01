const { getDb } = require("./_db");

// WARNING: if this repo is public on GitHub, anyone who has this key can open your dashboard.
// Safer: delete this line and set DASH_KEY in Vercel -> Settings -> Environment Variables instead.
const FALLBACK_DASH_KEY = "Isanka#000";

const TOOL_NAMES = {
  0: "Sticker Maker", 1: "Clipboard", 2: "Quick Text", 3: "Translate", 4: "Theme",
  5: "Text Style", 6: "Emoji", 7: "Settings", 8: "Voice Typing", 9: "Status Saver",
  10: "Singlish", 11: "Emoji Mix", 12: "Typing Speed", 13: "Layout", 14: "Text Editor", 15: "Protect",
};

function checkKey(req, res) {
  const key = process.env.DASH_KEY || FALLBACK_DASH_KEY;
  if (key && req.query.key !== key) {
    res.status(401).json({ ok: false, error: "bad key" });
    return false;
  }
  return true;
}

module.exports = async (req, res) => {
  if (!checkKey(req, res)) return;
  try {
    const db = await getDb();
    const now = Date.now();
    const onlineCutoff = new Date(now - 3 * 60 * 1000);
    const todayCutoff = new Date(now - 24 * 3600 * 1000);
    const weekCutoff = new Date(now - 7 * 24 * 3600 * 1000);

    const devices = db.collection("devices");
    const events = db.collection("events");

    const [totalDevices, onlineNow, activeToday, activeWeek, recentDevices, toolAgg, brandAgg, versionAgg] = await Promise.all([
      devices.countDocuments(),
      devices.countDocuments({ lastSeen: { $gte: onlineCutoff } }),
      devices.countDocuments({ lastSeen: { $gte: todayCutoff } }),
      devices.countDocuments({ lastSeen: { $gte: weekCutoff } }),
      devices.find({}, { projection: { _id: 0 } }).sort({ lastSeen: -1 }).limit(200).toArray(),
      events.aggregate([
        { $match: { e: "tool", ts: { $gte: weekCutoff } } },
        { $group: { _id: "$p", n: { $sum: 1 } } },
        { $sort: { n: -1 } },
      ]).toArray(),
      devices.aggregate([{ $group: { _id: "$br", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]).toArray(),
      devices.aggregate([{ $group: { _id: "$vn", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 8 }]).toArray(),
    ]);

    res.status(200).json({
      ok: true,
      totalDevices,
      onlineNow,
      activeToday,
      activeWeek,
      tools: toolAgg.map((t) => ({ name: TOOL_NAMES[t._id] || (t._id || "unknown"), n: t.n })),
      brands: brandAgg.map((b) => ({ name: b._id || "unknown", n: b.n })),
      versions: versionAgg.map((v) => ({ name: v._id || "unknown", n: v.n })),
      devices: recentDevices.map((d) => ({
        model: d.md || "unknown", brand: d.br || "", version: d.vn || "", sdk: d.sdk || 0,
        lang: d.lg || "", opens: d.opens || 0, lastSeen: d.lastSeen, firstSeen: d.firstSeen,
        online: d.lastSeen && new Date(d.lastSeen) >= onlineCutoff,
      })),
    });
  } catch (e) {
    console.error("stats failed", e);
    res.status(500).json({ ok: false });
  }
};
