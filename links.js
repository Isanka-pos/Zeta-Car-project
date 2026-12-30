'use strict';
// Checks that web addresses really open, before the user gets them
const http = require('http');
const https = require('https');
const dns = require('dns');
const net = require('net');

// Never let a link reach this server's own network
const blocked = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) blocked.addSubnet(ip, bits, 'ipv4');

function publicLookup(host, options, cb) {
  dns.lookup(host, { family: 4, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!list.length || list.some((a) => blocked.check(a.address))) return cb(new Error('Blocked address'));
    return options.all ? cb(null, list) : cb(null, list[0].address, 4);
  });
}

function request(url) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(url, {
      method: 'GET', lookup: publicLookup, signal: AbortSignal.timeout(8000),
      headers: { 'user-agent': 'Mozilla/5.0', accept: 'text/html,*/*' },
    }, (res) => {
      resolve({ status: res.statusCode, location: res.headers.location });
      req.destroy(); // the status is enough
    });
    req.on('error', reject);
    req.end();
  });
}

async function works(address) {
  try {
    let url = new URL(address);
    for (let hop = 0; hop < 5; hop++) {
      if (!['http:', 'https:'].includes(url.protocol) || url.port || net.isIP(url.hostname) || url.hostname.startsWith('[')) return false;
      const { status, location } = await request(url);
      if (status >= 300 && status < 400 && location) { url = new URL(location, url); continue; }
      // 401 / 403 / 429: the site exists but refuses automated checks
      return status < 400 || [401, 403, 405, 429].includes(status);
    }
    return false;
  } catch {
    return false;
  }
}

function findLinks(text) {
  const found = String(text).match(/\b(?:https?:\/\/|www\.)[^\s<>()\[\]"'`*]+/gi) || [];
  return [...new Set(found.map((u) => u.replace(/[.,;:!?_]+$/, '')))];
}

// Returns [{ link, ok }] for up to 8 links
function checkLinks(text) {
  return Promise.all(findLinks(text).slice(0, 8)
    .map(async (link) => ({ link, ok: await works(/^www\./i.test(link) ? `https://${link}` : link) })));
}

module.exports = { checkLinks, findLinks, works };
