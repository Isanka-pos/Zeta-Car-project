'use strict';
// Downloads the standalone yt-dlp binary (no Python needed) into ./bin
const fs = require('fs');
const path = require('path');

const assets = {
  'linux-x64': 'yt-dlp_linux',
  'linux-arm64': 'yt-dlp_linux_aarch64',
  'darwin-x64': 'yt-dlp_macos',
  'darwin-arm64': 'yt-dlp_macos',
  'win32-x64': 'yt-dlp.exe',
};

(async () => {
  const asset = assets[`${process.platform}-${process.arch}`];
  if (!asset) throw new Error(`Unsupported platform ${process.platform}-${process.arch}; install yt-dlp manually.`);
  const dir = path.join(__dirname, '..', 'bin');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  const url = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`;
  if (fs.existsSync(target) && !process.argv.includes('--force')) {
    console.log('yt-dlp already present (use --force to update).');
    return;
  }
  console.log(`Downloading ${url}`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  fs.writeFileSync(target, Buffer.from(await res.arrayBuffer()));
  fs.chmodSync(target, 0o755);
  console.log(`Saved to ${target}`);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
