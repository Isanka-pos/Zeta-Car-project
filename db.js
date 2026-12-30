'use strict';
// MongoDB keeps the bot's data safe across restarts. Without it the local files are still used.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, 'db.env') });

const URI = (process.env.MONGODB_URI || '').trim();
let database = null;
let queue = Promise.resolve(); // writes run one after another, so an older one never lands last
const loaders = [];

const hide = (e) => String(e.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '<mongodb>');

// Run once the database is connected
const onConnect = (load) => loaders.push(load);

function write(job) {
  if (!database) return;
  queue = queue.then(() => job(database)).catch((e) => console.error('MongoDB write failed:', hide(e)));
}

async function connect() {
  if (!URI) return console.warn('MONGODB_URI is missing: data is kept in local files only.');
  try {
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(URI, { serverSelectionTimeoutMS: 10000 });
    await client.connect();
    const found = client.db(process.env.MONGODB_DB || 'zeta_ai');
    for (const load of loaders) await load(found);
    database = found;
    console.log('MongoDB connected');
  } catch (e) {
    console.error('MongoDB not available, using local files:', hide(e));
  }
}

module.exports = { connect, onConnect, write };
