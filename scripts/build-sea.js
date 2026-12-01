#!/usr/bin/env node
// Builds a Node single executable from dist/ (run `npm run build` first).
// Needs an official Node >= 25.5 build (--build-sea); distro and Homebrew builds lack SEA.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const out = path.join(__dirname, '..', 'build', 'sea');
const name = process.env.SEA_OUT || (process.platform === 'win32' ? 'abap-adt-mcp.exe' : 'abap-adt-mcp');

try { require('node:sea'); } catch { fail('this Node has no single executable support (use the official build from nodejs.org)'); }
fs.mkdirSync(out, { recursive: true });

require('esbuild').buildSync({
  entryPoints: [path.join(__dirname, '..', 'dist', 'index.js')],
  bundle: true, platform: 'node', target: 'node26', format: 'cjs',
  outfile: path.join(out, 'main.js'), logLevel: 'warning',
});

const config = path.join(out, 'sea-config.json');
fs.writeFileSync(config, JSON.stringify({
  main: path.join(out, 'main.js'), output: path.join(out, name),
  disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false,
}, null, 2));

const r = spawnSync(process.execPath, ['--build-sea', config], { stdio: 'inherit' });
if (r.status !== 0) fail('node --build-sea failed (needs Node 26 or newer, official build)');
console.log('built', path.join(out, name));

function fail(msg) { console.error('build-sea: ' + msg); process.exit(1); }
