const { MongoClient } = require("mongodb");

// Vercel reuses the process between calls, so keep one connection instead of opening a new one every time.
let client;
let db;

// Set directly here so it works without configuring Vercel Environment Variables.
// WARNING: if this repo is public on GitHub, anyone can read this and use your database.
// Safer: delete this line and set MONGODB_URI in Vercel -> Settings -> Environment Variables instead.
const FALLBACK_MONGODB_URI = "mongodb+srv://Isanka:cL23C95CjnI9zqgF@suddha0.eme53og.mongodb.net/?appName=Suddha0";

async function getDb() {
  if (db) return db;
  const uri = process.env.MONGODB_URI || FALLBACK_MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  client = new MongoClient(uri);
  await client.connect();
  db = client.db("zeta_stats");
  await db.collection("devices").createIndex({ id: 1 }, { unique: true });
  await db.collection("events").createIndex({ ts: -1 });
  return db;
}

module.exports = { getDb };
