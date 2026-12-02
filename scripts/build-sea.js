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

// Windows shows the icon stored inside the .exe, which is node's own unless the base binary gets ours
// before the blob is injected. Returns the path of that base binary.
async function nodeWithIcon() {
  const R = await import('resedit');
  const exe = R.NtExecutable.from(fs.readFileSync(process.execPath), { ignoreCert: true });
  const res = R.NtExecutableResource.from(exe);
  const group = R.Resource.IconGroupEntry.fromEntries(res.entries)[0];
  const icons = R.Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'assets', 'icon.ico'))).icons.map((i) => i.data);
  R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group ? group.id : 1, group ? group.lang : 1033, icons);
  res.outputResource(exe);
  const base = path.join(out, 'node-with-icon.exe');
  fs.writeFileSync(base, Buffer.from(exe.generate()));
  return base;
}

// macOS: the application that shows the console in a window of its own (packaging/macos/launcher.swift).
// Without the Swift compiler the build still works; the shortcut then opens a browser window.
function nativeLauncher() {
  if (process.platform !== 'darwin') return {};
  const bin = path.join(out, 'launcher');
  const c = spawnSync('swiftc', ['-O', path.join(__dirname, '..', 'packaging', 'macos', 'launcher.swift'), '-o', bin], { stdio: 'inherit' });
  if (c.status !== 0) { console.error('build-sea: swiftc failed, building without the native launcher'); return {}; }
  spawnSync('codesign', ['--sign', '-', '--force', bin], { stdio: 'inherit' });
  return { launcher: bin };
}

// macOS: the application people download. The server sits inside it, so it runs from anywhere
// (drag it to Applications). Signed ad hoc here; the release workflow signs it with the Developer ID.
function macApp() {
  const launcher = path.join(out, 'launcher');
  if (process.platform !== 'darwin' || !fs.existsSync(launcher)) return;
  const { macInfoPlist, SHORTCUT_NAME } = require('../dist/lib/shortcuts.js');
  const app = path.join(out, `${SHORTCUT_NAME}.app`);
  const contents = path.join(app, 'Contents');
  fs.rmSync(app, { recursive: true, force: true });
  fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
  fs.mkdirSync(path.join(contents, 'Resources'), { recursive: true });
  fs.writeFileSync(path.join(contents, 'Info.plist'), macInfoPlist(true, true, require('../package.json').version));
  fs.copyFileSync(launcher, path.join(contents, 'MacOS', 'launcher'));
  fs.copyFileSync(path.join(__dirname, '..', 'assets', 'icon.icns'), path.join(contents, 'Resources', 'icon.icns'));
  const server = path.join(contents, 'Resources', 'abap-adt-mcp');
  fs.copyFileSync(path.join(out, name), server);
  for (const f of [path.join(contents, 'MacOS', 'launcher'), server]) fs.chmodSync(f, 0o755);
  const sign = (...args) => spawnSync('codesign', ['--sign', '-', '--force', ...args], { stdio: 'inherit' });
  sign('--entitlements', path.join(__dirname, '..', 'packaging', 'macos', 'entitlements.plist'), server);
  sign(app);
  console.log('built', app);
}

(async () => {
  const config = path.join(out, 'sea-config.json');
  fs.writeFileSync(config, JSON.stringify({
    main: path.join(out, 'main.js'), output: path.join(out, name),
    ...(process.platform === 'win32' ? { executable: await nodeWithIcon() } : {}),
    disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false,
    // shortcuts.ts reads these with node:sea getAsset
    assets: {
      ...Object.fromEntries(['icon.icns', 'icon.ico'].map((f) => [f, path.join(__dirname, '..', 'assets', f)])),
      // lib/hosts.ts writes it as a personal skill when Claude Code is connected
      'SKILL.md': path.join(__dirname, '..', 'skills', 'abap-adt-mcp', 'SKILL.md'),
      ...nativeLauncher(),
    },
  }, null, 2));

  const r = spawnSync(process.execPath, ['--build-sea', config], { stdio: 'inherit' });
  if (r.status !== 0) fail('node --build-sea failed (needs Node 26 or newer, official build)');
  // Apple silicon runs no unsigned program: an ad hoc signature makes the build usable as it is.
  // The release workflow signs it again with the Developer ID.
  if (process.platform === 'darwin') {
    spawnSync('codesign', ['--sign', '-', '--force', '--entitlements', path.join(__dirname, '..', 'packaging', 'macos', 'entitlements.plist'), path.join(out, name)], { stdio: 'inherit' });
  }
  console.log('built', path.join(out, name));
  macApp();
})().catch((e) => fail(e.message));

function fail(msg) { console.error('build-sea: ' + msg); process.exit(1); }
