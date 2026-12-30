'use strict';
// A Map that survives restarts: saved to a local file, and to MongoDB when connected
const fs = require('fs');
const path = require('path');
const db = require('./db');

const maps = []; // every saved map, so old users can be found from their keys

class SavedMap extends Map {
  constructor(name) {
    super();
    this.name = name;
    maps.push(this);
    this.file = path.join(__dirname, 'data', `${name}.json`);
    try {
      for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(this.file, 'utf8')))) super.set(k, v);
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('Saved data unreadable:', e.message);
    }
    db.onConnect(async (database) => {
      const rows = await database.collection(name).find().toArray();
      if (rows.length) {
        super.clear();
        for (const row of rows) super.set(row._id, row.value);
      } else { // first run: copy what the files already hold
        for (const [k, value] of this) await database.collection(name).replaceOne({ _id: k }, { value }, { upsert: true });
      }
    });
  }

  set(key, value) {
    super.set(key, value);
    this.save();
    db.write((database) => database.collection(this.name).replaceOne({ _id: key }, { value }, { upsert: true }));
    return this;
  }

  delete(key) {
    const had = super.delete(key);
    if (had) this.save();
    db.write((database) => database.collection(this.name).deleteOne({ _id: key }));
    return had;
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(Object.fromEntries(this)));
      fs.renameSync(`${this.file}.tmp`, this.file);
    } catch (e) {
      console.error('Save failed:', e.message);
    }
  }
}

// Keys are "chat:user"
const savedUsers = () => [...new Set(maps.flatMap((m) => [...m.keys()].map((k) => Number(String(k).split(':')[1]))))].filter((id) => id > 0);

module.exports = { SavedMap, savedUsers };
