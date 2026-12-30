'use strict';
// Website only: the Telegram bot is not started
require('dotenv').config();
const db = require('./db');
const { start } = require('./webapp/server'); // load before connect so saved chats are restored

db.connect().then(() => start(Number(process.env.WEB_PORT || process.env.PORT || 8080)));
