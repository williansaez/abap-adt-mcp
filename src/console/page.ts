/**
 * The console page: one self-contained HTML document (no external requests,
 * no framework). Data from the file is always inserted with textContent.
 */
import { MESSAGES } from './i18n.js';

const CSS = `
:root{color-scheme:light dark;--bg:#fafaf9;--fg:#1c1917;--mut:#57534e;--line:#d6d3d1;--card:#fff;--acc:#0b5cad;--bad:#b42318;--ok:#1a7f37;--warn:#9a6700}
@media (prefers-color-scheme:dark){:root{--bg:#1c1917;--fg:#f5f5f4;--mut:#a8a29e;--line:#44403c;--card:#292524;--acc:#6cb6ff;--bad:#ff8182;--ok:#4ac26b;--warn:#d4a72c}}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg)}
header{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:14px 20px;border-bottom:1px solid var(--line)}
h1{font-size:17px;margin:0}main{max-width:860px;margin:0 auto;padding:20px}
.muted{color:var(--mut);font-size:13px}.banner{padding:10px 12px;border:1px solid var(--line);border-radius:8px;margin:0 0 14px}
.banner.bad{border-color:var(--bad);color:var(--bad)}.banner.warn{border-color:var(--warn)}
.row{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--card);margin-bottom:8px}
.row .n{font-weight:600;min-width:80px}.row .u{flex:1 1 220px;overflow-wrap:anywhere;font-family:ui-monospace,monospace;font-size:13px}
.tag{font-size:12px;border:1px solid var(--line);border-radius:99px;padding:0 8px}
.res{flex-basis:100%;font-size:13px}.res.ok{color:var(--ok)}.res.fail{color:var(--bad)}.res.warn{color:var(--warn)}
button,select{font:inherit;padding:6px 12px;border:1px solid var(--line);border-radius:6px;background:var(--card);color:var(--fg);cursor:pointer}
button.primary{background:var(--acc);border-color:var(--acc);color:#fff}button:disabled{opacity:.5;cursor:default}
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
form{border:1px solid var(--line);border-radius:8px;padding:16px;background:var(--card);margin:14px 0;display:grid;gap:12px}
label{display:grid;gap:4px;font-weight:600}label small{font-weight:400;color:var(--mut)}
input[type=text]{font:inherit;padding:7px 9px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--fg);width:100%}
.check{display:flex;gap:8px;align-items:center;font-weight:400}fieldset{border:1px solid var(--line);border-radius:6px}
.actions{display:flex;gap:8px;flex-wrap:wrap}footer{color:var(--mut);font-size:13px;margin-top:20px}
`;

const SCRIPT = `
const M = __MESSAGES__;
let lang = (navigator.language || 'en').toLowerCase().startsWith('pt') ? 'pt-BR' : 'en';
const t = (k) => (M[lang] && M[lang][k]) || M.en[k] || k;
// Kept for this tab only, so a reload works after the fragment is cleared.
const token = new URLSearchParams(location.hash.slice(1)).get('token') || sessionStorage.getItem('adtConsoleToken');
if (token) sessionStorage.setItem('adtConsoleToken', token);
history.replaceState(null, '', location.pathname);
let state = null, editing = null, notice = null;
const $ = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, ''); else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
};
async function api(method, path, body) {
  const res = await fetch(path, { method, headers: { 'X-Console-Token': token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status });
  return data;
}
async function load() {
  try { state = await api('GET', '/api/state'); } catch (e) { notice = { cls: 'bad', text: e.message }; }
  render();
}
function fail(e) { notice = { cls: 'bad', text: e.status === 409 ? t('conflict') : e.message, reload: e.status === 409 }; render(); }
function render() {
  document.documentElement.lang = lang; document.title = t('title');
  document.getElementById('h').textContent = t('title');
  const main = document.getElementById('m'); main.replaceChildren();
  if (!token) { main.append($('p', { class: 'banner bad' }, t('tokenMissing'))); return; }
  if (notice) main.append($('div', { class: 'banner ' + (notice.cls || ''), role: 'status' }, notice.text, ' ', notice.reload ? $('button', { onclick: () => { notice = null; load(); } }, t('reload')) : null));
  if (!state) return;
  const locked = state.source === 'env';
  if (locked) main.append($('p', { class: 'banner warn' }, t('envSource')));
  if (state.parseError) main.append($('p', { class: 'banner bad' }, t('parseError'), ' ', state.parseError, ' ', $('button', { onclick: load }, t('reload'))));
  main.append($('h2', {}, t('systems')), $('p', { class: 'muted' }, t('file') + ': ' + state.file));
  if (!state.systems.length) main.append($('p', { class: 'muted' }, t('empty')));
  for (const s of state.systems) {
    const res = $('div', { class: 'res', 'aria-live': 'polite' });
    const e = s.entry || {};
    main.append($('div', { class: 'row' },
      $('span', { class: 'n' }, s.name),
      $('span', { class: 'u' }, e.url || ''),
      e.client ? $('span', { class: 'tag' }, 'client ' + e.client) : null,
      $('span', { class: 'tag' }, s.editable ? t('authSso') : String(e.authType || e.auth)),
      e.default ? $('span', { class: 'tag' }, t('default')) : null,
      $('button', { onclick: async (ev) => { ev.target.disabled = true; res.className = 'res'; res.textContent = t('testing');
        try { const r = await api('POST', '/api/systems/' + encodeURIComponent(s.name) + '/test'); res.className = 'res ' + r.level; res.textContent = r.text; }
        catch (err) { res.className = 'res fail'; res.textContent = err.message; } ev.target.disabled = false; } }, t('test')),
      s.editable && !locked ? $('button', { onclick: () => { editing = { name: s.name, entry: e }; render(); } }, t('edit')) : null,
      s.editable && !locked ? $('button', { onclick: async () => { if (!confirm(t('confirmDelete'))) return;
        try { state = await api('DELETE', '/api/systems/' + encodeURIComponent(s.name) + '?version=' + encodeURIComponent(state.version)); notice = { text: t('deleted') }; render(); } catch (err) { fail(err); } } }, t('delete')) : null,
      !s.editable ? $('span', { class: 'muted' }, t('byHandHint') + ' ' + state.file) : null,
      res));
  }
  if (!locked && !state.parseError) {
    if (editing) main.append(form()); else main.append($('button', { class: 'primary', onclick: () => { editing = { name: '', entry: {}, create: true }; render(); } }, t('add')));
  }
  main.append($('footer', {}, t('applies')));
}
function form() {
  const e = editing.entry || {};
  const f = $('form', { onsubmit: async (ev) => {
    ev.preventDefault();
    const d = new FormData(f);
    const entry = { ...e, url: d.get('url').trim() };
    for (const k of ['client', 'language']) { const v = String(d.get(k) || '').trim(); if (v) entry[k] = v; else delete entry[k]; }
    if (d.get('default')) entry.default = true; else delete entry.default;
    if (state.policyEditable) { const ro = !!d.get('readOnly'); entry.policy = { ...(e.policy || {}), readOnly: ro }; if (!ro && Object.keys(entry.policy).length === 1) delete entry.policy; }
    const name = d.get('name').trim();
    try {
      state = await api('PUT', '/api/systems/' + encodeURIComponent(name), { version: state.version, entry, create: editing.create, renameFrom: editing.create ? undefined : editing.name });
      editing = null; notice = { text: t('saved') }; render();
    } catch (err) { fail(err); }
  } },
    $('label', {}, t('name'), $('small', {}, t('nameHint')), $('input', { type: 'text', name: 'name', required: true, value: editing.name, pattern: '[A-Za-z0-9_.-]{1,40}', autocomplete: 'off' })),
    $('label', {}, t('url'), $('small', {}, t('urlHint')), $('input', { type: 'text', name: 'url', required: true, value: e.url || '', placeholder: 'https://my-sap-host:44300', inputmode: 'url', autocomplete: 'off' })),
    $('label', {}, t('client'), $('input', { type: 'text', name: 'client', value: e.client || '', pattern: '[0-9]{3}', inputmode: 'numeric' })),
    $('label', {}, t('language'), $('input', { type: 'text', name: 'language', value: e.language || '', maxlength: 2 })),
    $('label', { class: 'check' }, $('input', { type: 'checkbox', name: 'default', checked: !!e.default }), t('isDefault')),
    $('fieldset', {}, $('legend', {}, t('policy')),
      $('label', { class: 'check' }, $('input', { type: 'checkbox', name: 'readOnly', checked: !!(e.policy && e.policy.readOnly), disabled: !state.policyEditable }), t('readOnlySystem')),
      state.policyEditable ? null : $('p', { class: 'muted' }, t('policyReadOnly'))),
    $('div', { class: 'actions' }, $('button', { class: 'primary', type: 'submit' }, t('save')), $('button', { type: 'button', onclick: () => { editing = null; render(); } }, t('cancel'))));
  return f;
}
const sel = document.getElementById('lang');
sel.value = lang; sel.addEventListener('change', () => { lang = sel.value; render(); });
load();
`;

export const PAGE_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>abap-adt-mcp</title><style>${CSS}</style></head>
<body><header><h1 id="h">abap-adt-mcp</h1>
<select id="lang" aria-label="Language"><option value="en">English</option><option value="pt-BR">Português</option></select></header>
<main id="m"></main>
<script>${SCRIPT.replace('__MESSAGES__', JSON.stringify(MESSAGES))}</script></body></html>`;
