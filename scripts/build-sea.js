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

// The server loads puppeteer-core (browser SSO, the default sign-in) by a dynamic import that esbuild cannot
// see, and a single executable has no node_modules. This entry bundles it and hands the server a loader.
const entry = path.join(out, 'entry.js');
fs.writeFileSync(entry, `globalThis.__ABAP_ADT_MCP_BUNDLED__ = true;\nglobalThis.__ABAP_ADT_MCP_PUPPETEER__ = () => import('puppeteer-core');\nrequire(${JSON.stringify(path.join(__dirname, '..', 'dist', 'index.js'))});\n`);

require('esbuild').buildSync({
  entryPoints: [entry],
  bundle: true, platform: 'node', target: 'node26', format: 'cjs',
  outfile: path.join(out, 'main.js'), logLevel: 'warning',
});

const config = path.join(out, 'sea-config.json');
fs.writeFileSync(config, JSON.stringify({
  main: path.join(out, 'main.js'), output: path.join(out, name),
  disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false,
  // shortcuts.ts reads these with node:sea getAsset
  assets: Object.fromEntries(['icon.icns', 'icon.ico'].map((f) => [f, path.join(__dirname, '..', 'assets', f)])),
}, null, 2));

const r = spawnSync(process.execPath, ['--build-sea', config], { stdio: 'inherit' });
if (r.status !== 0) fail('node --build-sea failed (needs Node 26 or newer, official build)');
console.log('built', path.join(out, name));

function fail(msg) { console.error('build-sea: ' + msg); process.exit(1); }
