// Development only: runs the local console with throwaway demo data, for the preview pane.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { startConsole } = require('../dist/console/server.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adt-console-demo-'));
const file = path.join(dir, 'systems.json');
const audit = path.join(dir, 'audit.jsonl');
const trace = path.join(dir, 'trace.jsonl');

fs.writeFileSync(file, JSON.stringify({
  ECC: { url: 'https://ecc.example:44300', client: '100', authType: 'basic', user: 'DEV', password: '${env:ECC_PW}', transport: 'rfc', rfc: { ashost: 'ecc-app.example', sysnr: '00' } },
  S4D: { url: 'https://s4d.example:44300', client: '100', default: true },
  BWP: { url: 'https://bwp.example:44320', client: '200', authType: 'sso', policy: { readOnly: true, allowDataPreview: true, deniedTables: ['PA0*', 'HRP*', 'USR02'], deniedTools: ['runSnippet', 'runClass'] } },
  CLD: { url: 'https://cld.example', authType: 'oauth', oauth: { tokenUrl: 'https://cld-auth.example/oauth/token', clientId: 'sb-abap-adt', clientSecret: '${env:SAP_CLD_CLIENTSECRET}' }, gitUser: 'octo-dev', gitPassword: 'stored-in-clear' },
}), { mode: 0o600 });

const now = Date.now();
const iso = (minutesAgo) => new Date(now - minutesAgo * 60000).toISOString();
const jsonl = (entries) => entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
fs.writeFileSync(audit, jsonl([
  { ts: iso(30), tool: 'getObjectSource', destination: 'S4D', outcome: 'ok', durationMs: 312 },
  { ts: iso(20), tool: 'debuggerListen', destination: 'BWP', outcome: 'unavailable', durationMs: 1, message: 'The debugger toolset is not available on this system' },
  { ts: iso(10), tool: 'runQuery', destination: 'ECC', outcome: 'denied', durationMs: 2, gate: 'dataAccess', message: 'Reading table data is closed on this system by policy' },
  { ts: iso(5), tool: 'setObjectSource', destination: 'S4D', outcome: 'error', durationMs: 1840, errorKind: 'lock', retried: false, message: 'Object ZCL_ORDER_API is locked in request S4DK900123', args: { objectUrl: '/sap/bc/adt/oo/classes/zcl_order_api', activate: true } },
]));
fs.writeFileSync(trace, jsonl([
  { ts: iso(6), destination: 'S4D', method: 'GET', uri: '/sap/bc/adt/oo/classes/zcl_order_api/source/main', status: 200, durationMs: 298, responseBody: 'CLASS zcl_order_api DEFINITION PUBLIC FINAL CREATE PUBLIC.\n  PUBLIC SECTION.\n    METHODS confirm IMPORTING order TYPE vbeln.\nENDCLASS.', requestHeaders: { accept: 'text/plain' }, responseHeaders: { 'content-type': 'text/plain' } },
  { ts: iso(5), destination: 'S4D', method: 'POST', uri: '/sap/bc/adt/oo/classes/zcl_order_api?_action=LOCK', status: 403, durationMs: 1210, error: 'Object ZCL_ORDER_API is locked', requestHeaders: {}, responseHeaders: {} },
]));

// One system has a saved browser sign-in, so its editor shows the two buttons of the sign-in cache in use.
fs.mkdirSync(path.join(dir, 'home', '.abap-adt-mcp', 'sso', 's4d.example:44300'), { recursive: true });

// Developer mode: two calls already recorded by the Eclipse capture.
const cap = path.join(dir, 'home', '.abap-adt-mcp', 'capture');
fs.mkdirSync(cap, { recursive: true });
fs.writeFileSync(path.join(cap, '0001_GET_oo_classes_zcl_order_api_source_main.txt'), 'GET https://cld-api.s4hana.cloud.sap/sap/bc/adt/oo/classes/zcl_order_api/source/main\n\nAccept: text/plain\nCookie: <redacted>\n\n(empty)\n\n=== RESPONSE 200 OK\n\ncontent-type: text/plain\n\nCLASS zcl_order_api DEFINITION PUBLIC FINAL CREATE PUBLIC.\nENDCLASS.\n');
fs.writeFileSync(path.join(cap, '0002_POST_checkruns.txt'), 'POST https://cld-api.s4hana.cloud.sap/sap/bc/adt/checkruns?reporters=abapCheckRun\n\nContent-Type: application/vnd.sap.adt.checkobjects+xml\nX-CSRF-Token: <redacted>\n\n<chkrun:checkObjectList/>\n\n=== RESPONSE 200 OK\n\ncontent-type: application/vnd.sap.adt.checkmessages+xml\n\n<chkrun:checkRunReports/>\n');
fs.writeFileSync(path.join(cap, 'index.jsonl'), jsonl([
  { file: '0001_GET_oo_classes_zcl_order_api_source_main.txt', time: iso(4), method: 'GET', url: 'https://cld-api.s4hana.cloud.sap/sap/bc/adt/oo/classes/zcl_order_api/source/main', status: 200, reqType: '', resType: 'text/plain' },
  { file: '0002_POST_checkruns.txt', time: iso(3), method: 'POST', url: 'https://cld-api.s4hana.cloud.sap/sap/bc/adt/checkruns?reporters=abapCheckRun', status: 200, reqType: 'application/vnd.sap.adt.checkobjects+xml', resType: 'application/vnd.sap.adt.checkmessages+xml' },
]));

startConsole({
  systemsFile: file,
  // The demo starts no Eclipse.
  openEclipse: async () => {},
  // The About screen: a version, a build, and a newer release to offer, without asking the network.
  about: { version: '3.0.0', build: '5d1c9a02f7e3', program: path.join(dir, 'home', '.abap-adt-mcp', 'bin', 'abap-adt-mcp') },
  latestVersion: async () => 'v3.0.1',
  // The demo opens no window of the file manager.
  openFolder: () => {},
  policyEditable: true,
  // An in-memory store: the demo never touches the real Keychain.
  secrets: (() => { const m = new Map(); return { label: 'Keychain (demo)', set: (n, v) => { m.set(n, v); }, get: (n) => m.get(n), remove: (n) => { m.delete(n); } }; })(),
  env: { SAP_SYSTEMS_FILE: file },
  // Tools kept in memory: the demo shows the first-run offer and the switches without touching a real configuration.
  hosts: (() => {
    const tools = [
      { id: 'claude-desktop', name: 'Claude Desktop', installed: true, connected: false, other: true, moved: true, target: '/Users/me/Library/Application Support/Claude/claude_desktop_config.json' },
      { id: 'claude-code', name: 'Claude Code', installed: true, connected: false, other: false, target: '/Users/me/.claude.json', skill: '/Users/me/.claude/skills/abap-adt-mcp' },
      { id: 'codex', name: 'Codex', installed: true, connected: false, other: false, target: '/Users/me/.codex/config.toml', skill: '/Users/me/.agents/skills/abap-adt-mcp' },
    ];
    return { states: async () => tools, set: async (id, on) => { const t = tools.find((x) => x.id === id); t.connected = on; t.other = false; return t; } };
  })(),
  // Nothing is uninstalled in the demo: the button and its question are shown, and the answer is accepted.
  uninstall: async () => {},
  // The Settings screen writes its file here, never into the real home folder.
  home: path.join(dir, 'home'),
  sapLogonFiles: [path.join(__dirname, '..', 'src', 'lib', '__tests__', 'fixtures', 'SAPUILandscape.xml')],
  logFiles: { audit, trace },
  port: Number(process.env.PORT) || 4317,
}).then((h) => console.log(`Console demo: ${h.url}\nDemo data: ${dir}`));
