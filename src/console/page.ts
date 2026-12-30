/**
 * The console page: one self-contained HTML document (no external requests,
 * no framework). Data from the file is always inserted with textContent.
 */
import { MESSAGES } from './i18n.js';

const CSS = `
/* ===== CONSOLE CSS: BEGIN (copy verbatim) ===== */
:root{color-scheme:light dark;
--ground:#f2f4f7;--surface:#ffffff;--raised:#e9ecf1;--border:#dde1e7;--rule:#ebeef2;--control:#c5cad3;--field:#868e9a;
--text:#101418;--muted:#555e6b;--primary:#15191e;--primary-hover:#2c333c;--on-primary:#ffffff;--focus:#1d5fbf;
--ok:#1f7a3d;--warn:#9a5b00;--fail:#b3261e;
--ok-bg:#e6f5ea;--ok-line:#b7dfc2;--ok-ink:#0f4a25;
--warn-bg:#fff6e0;--warn-line:#f1d48c;--warn-ink:#6f3d00;
--fail-bg:#fdecea;--fail-line:#f2b8b3;--fail-ink:#8a1c16;
--chip-bg:#e9ecf1;--chip-ink:#333b47;
--font:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
--mono:ui-monospace,"SF Mono","Cascadia Mono",Consolas,Menlo,"Liberation Mono",monospace;
--r-card:8px;--r-ctl:6px;--r-in:4px;--h:36px;--gut:24px;--ease:cubic-bezier(.2,0,0,1)}
@media (prefers-color-scheme:dark){:root{
--ground:#111111;--surface:#1b1b1b;--raised:#262626;--border:#2e2e2e;--rule:#262626;--control:#4a4a4a;--field:#858585;
--text:#f4f4f4;--muted:#b4b4b4;--primary:#f4f4f4;--primary-hover:#d9d9d9;--on-primary:#111111;--focus:#8ab4ff;
--ok:#4cc27a;--warn:#e3ad3e;--fail:#f47c7c;
--ok-bg:#14281b;--ok-line:#25492f;--ok-ink:#9be3b5;
--warn-bg:#2b2210;--warn-line:#5a4516;--warn-ink:#f2cd7a;
--fail-bg:#2d1718;--fail-line:#5e2b2d;--fail-ink:#ffb1b1;
--chip-bg:#2a2a2a;--chip-ink:#d6d6d6}}

*,*::before,*::after{box-sizing:border-box}
html{scroll-padding:128px 0 80px}
body{margin:0;min-width:1024px;min-height:100vh;display:flex;flex-direction:column;background:var(--ground);color:var(--text);font:15px/22px var(--font)}
h1,h2,h3,p,ul,ol,dl,dd,pre,fieldset{margin:0}
ul{padding:0;list-style:none}
fieldset{padding:0;border:0;min-width:0}
legend{padding:0}
button,input,select{font:inherit;color:inherit}
h1,h2{text-wrap:balance}
[hidden]{display:none!important}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
h1:focus{outline:none}
.sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.skip{position:absolute;left:8px;top:-48px;z-index:3;padding:8px 12px;border-radius:var(--r-ctl);background:var(--primary);color:var(--on-primary)}
.skip:focus{top:8px}
.wrap{width:100%;max-width:1400px;margin:0 auto;padding:0 var(--gut)}
.num{font-variant-numeric:tabular-nums}
.mono{font-family:var(--mono)}
.sprite{position:absolute;width:0;height:0}

/* icons: 16px outline set, 1.5px stroke; the three lamps carry their own fill in the sprite */
.ic{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.lamp{width:18px;height:18px}
.lamp.idle{color:var(--field)}
.lamp.ok,.t-ok{color:var(--ok)}
.lamp.warn,.t-warn{color:var(--warn)}
.lamp.fail,.t-fail{color:var(--fail)}
.lamp.quiet{color:var(--muted)}
.lamp.busy{color:var(--muted);animation:spin .8s linear infinite}
.lamp.pop{animation:pop .16s var(--ease)}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes pop{from{transform:scale(.6);opacity:0}}
@keyframes rise{from{transform:translateY(-4px);opacity:0}}
@keyframes flash{from{background-color:var(--ok-bg)}}

/* top bar */
.bar{position:sticky;top:0;z-index:3;border-bottom:1px solid var(--border);background:var(--ground)}
.bar .wrap{display:flex;align-items:center;gap:0 24px;min-height:48px}
.brand{display:inline-flex;align-items:center;gap:8px;font-size:13px;line-height:18px;font-weight:600;letter-spacing:.02em;white-space:nowrap}
.brand img{width:20px;height:20px;display:block}
.nav{display:flex;gap:4px;flex:1}
.nav a{display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 12px;border-radius:var(--r-ctl);color:var(--muted);font-weight:500;text-decoration:none;transition:background-color .12s ease-out,color .12s ease-out}
.nav a:hover{color:var(--text);background:var(--raised)}
.nav a[aria-current=page]{color:var(--text);background:var(--raised)}
.select{position:relative;display:inline-flex;flex:none}
.bar .select{margin-left:auto}
.select select{-webkit-appearance:none;appearance:none;height:32px;padding:0 30px 0 10px;border:1px solid var(--control);border-radius:var(--r-ctl);background-color:var(--surface);color:var(--text);cursor:pointer}
.select select:hover{background-color:var(--raised)}
.select .ic{position:absolute;right:9px;top:50%;margin-top:-8px;pointer-events:none;color:var(--muted)}
.filters .select select,.tools .select select{height:var(--h)}

/* page frame */
main{flex:1;display:block}
.page{padding-top:24px;padding-bottom:32px}
.head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 8px;min-height:36px}
.head h1{margin-right:auto;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-.01em}
.sub{margin-top:4px;max-width:76ch;color:var(--muted);font-size:13px;line-height:18px}
.tabs+.sub{margin-top:12px}
.card+.sub{margin-top:8px}
.fileline{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin-top:4px;color:var(--muted);font-size:13px;line-height:18px}
.fileline .btn{margin-left:auto}
.path{font-family:var(--mono);overflow-wrap:anywhere;-webkit-user-select:all;user-select:all}
h2{font-size:17px;line-height:24px;font-weight:600}

/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:none;height:var(--h);padding:0 14px;border:1px solid var(--control);border-radius:var(--r-ctl);background:var(--surface);color:var(--text);font-weight:500;white-space:nowrap;text-decoration:none;cursor:pointer;transition:background-color .12s ease-out,border-color .12s ease-out}
.btn:hover{background:var(--raised)}
.btn:active{background:var(--border)}
.btn.primary{background:var(--primary);border-color:var(--primary);color:var(--on-primary)}
.btn.primary:hover,.btn.primary:active{background:var(--primary-hover);border-color:var(--primary-hover)}
.btn.ghost{border-color:transparent;background:transparent}
.btn.ghost:hover{background:var(--raised)}
.btn.danger{color:var(--fail)}
.btn.danger.solid{background:var(--fail);border-color:var(--fail);color:var(--surface)}
.btn.danger.solid:hover{filter:brightness(.92)}
.btn.small{height:32px;padding:0 12px}
.btn:disabled,.btn:disabled:hover,.btn[aria-disabled=true],.btn[aria-disabled=true]:hover{background:var(--raised);border-color:var(--border);color:var(--muted);cursor:default;filter:none}

/* banners */
.banner{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px 10px;margin-bottom:16px;padding:12px 14px;border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface)}
.banner .ic{margin-top:3px}
.banner .txt{flex:1 1 220px;min-width:0;overflow-wrap:anywhere}
.banner .detail{display:block;margin-top:4px;font:13px/18px var(--mono)}
.banner.ok{background:var(--ok-bg);border-color:var(--ok-line);color:var(--ok-ink)}
.banner.warn{background:var(--warn-bg);border-color:var(--warn-line);color:var(--warn-ink)}
.banner.fail{background:var(--fail-bg);border-color:var(--fail-line);color:var(--fail-ink)}
.banner .btn{color:var(--text)}

/* cards and the systems list */
.card{margin-top:16px;border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface)}
.card.dashed{border-style:dashed;border-color:var(--control);background:transparent}
.row{display:grid;grid-template-columns:18px minmax(0,1fr) auto;column-gap:12px;row-gap:4px;padding:8px 16px;border-top:1px solid var(--rule)}
.card>:first-child{border-top:0}
.row.saved{animation:flash 1.2s ease-out}
.row .lamp{grid-column:1;margin-top:7px}
.row .body{grid-column:2;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:0 24px;min-height:32px}
.row .acts{grid-column:3;display:flex;gap:4px;align-items:flex-start}
.row .acts .btn{height:32px;padding:0 12px}
.line1{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;flex:0 1 440px}
.name{font:600 15px/22px var(--mono);overflow-wrap:anywhere}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:2px 16px;color:var(--muted);font-size:13px;line-height:18px}
.row .meta{flex:1 1 360px}
.meta .url{font-family:var(--mono);overflow-wrap:anywhere}
.meta .note{display:inline-flex;align-items:center;gap:6px}
.chip{display:inline-flex;align-items:center;gap:4px;flex:none;height:20px;padding:0 8px;border-radius:999px;background:var(--chip-bg);color:var(--chip-ink);font-size:12px;line-height:20px;font-weight:500;white-space:nowrap}
.chip .ic{width:12px;height:12px}
.chip.warn{background:var(--warn-bg);color:var(--warn-ink)}
.result{grid-column:2/-1;font-size:13px;line-height:18px;color:var(--muted)}
.result:empty{display:none}
.result b{font-weight:600;color:var(--text)}
.result .d{display:block;margin-top:2px;overflow-wrap:anywhere}
.confirm{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 14px;border-radius:var(--r-ctl);background:var(--raised);animation:rise .14s var(--ease)}
.confirm p{flex:1 1 260px;min-width:0}
.confirm p span{display:block;color:var(--muted);font-size:13px;line-height:18px}

/* forms: the add and edit dialog keeps its title and its buttons in place; only the body scrolls */
.form{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;animation:rise .14s var(--ease)}
dialog.modal{width:min(1100px,92vw);max-width:none;max-height:calc(100vh - 48px);margin:auto;padding:0;overflow:hidden;border:1px solid var(--border);border-radius:var(--r-card);background:var(--surface);color:var(--text);box-shadow:0 12px 40px rgba(0,0,0,.28)}
dialog.modal[open]{display:flex;flex-direction:column}
dialog.modal::backdrop{background:rgba(0,0,0,.45)}
html:has(dialog.modal[open]){overflow:hidden}
.fhead{display:flex;align-items:center;gap:12px;flex:none;padding:14px 24px;border-bottom:1px solid var(--rule)}
.fhead h2{flex:1;min-width:0;overflow-wrap:anywhere}
.fhead .btn{width:var(--h);padding:0}
.fbody{display:grid;gap:16px;flex:1 1 auto;min-height:0;align-content:start;overflow:auto;padding:20px 24px}
.ffoot{display:grid;gap:12px;flex:none;padding:12px 24px;border-top:1px solid var(--rule);background:var(--surface)}
.ffoot .acts{justify-content:flex-end}
.fields{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px}
.field{display:grid;gap:6px;align-content:start;min-width:0}
.field.s3{grid-column:span 3}.field.s4{grid-column:span 4}.field.s6{grid-column:span 6}.field.s8{grid-column:span 8}.field.s9{grid-column:span 9}.field.s12{grid-column:span 12}
.switches{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.switches>:only-child{grid-column:1/-1}
.field label,.field .lbl,legend{font-weight:500}
.req{margin-left:3px;color:var(--fail)}
.legend{margin-right:auto;align-self:center}
.field label .ic{margin-left:4px;vertical-align:-2px;color:var(--muted)}
legend{margin-bottom:6px}
.hint{color:var(--muted);font-size:13px;line-height:18px}
.err{display:flex;gap:6px;color:var(--fail);font-size:13px;line-height:18px}
.err .ic{margin-top:1px}
.input{width:100%;height:var(--h);padding:0 10px;border:1px solid var(--field);border-radius:var(--r-ctl);background:var(--surface);color:var(--text)}
.input.mono{font-size:14px}
.input::placeholder,.tags input::placeholder{color:var(--field);opacity:1}
.input[aria-invalid=true]{border-color:var(--fail);box-shadow:inset 0 0 0 1px var(--fail)}
.input:disabled{border-color:var(--border);background:var(--raised);color:var(--muted)}
.check{display:flex;align-items:flex-start;gap:10px;cursor:pointer}
.check input,.pick{flex:none;width:18px;height:18px;margin:2px 0 0;accent-color:var(--primary);cursor:pointer}
.check input:disabled{cursor:default}
.check input:disabled+span{color:var(--muted)}
.locked{display:flex;gap:8px;margin-top:6px;color:var(--muted);font-size:13px;line-height:18px}
.gbody>.locked,.fgroup>.locked{margin-top:0}
.locked .ic{margin-top:1px}
.trsw{margin-top:16px;padding:12px 16px;border:1px solid var(--rule);border-radius:var(--r-ctl);max-width:720px}
.trsw .locked{margin-top:8px}
.trrow{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:2px 16px;align-items:center}
.trrow .sw{display:contents}
.trrow .sw input{grid-column:3;grid-row:1}
.trp{grid-column:2;grid-row:1;display:inline-flex;align-items:center;gap:8px;color:var(--muted);cursor:pointer}
.trp[hidden]{display:none}
.trt{margin-left:10px;font-weight:400;font-variant-numeric:tabular-nums;color:var(--muted)}
.form .acts{display:flex;flex-wrap:wrap;gap:8px}
.form .banner{margin:0}

/* form groups: fixed sections, folding sections, "more options" */
.fgroup{display:grid;gap:16px;padding-top:16px;border-top:1px solid var(--rule)}
.fbody>.fgroup:first-child{padding-top:0;border-top:0}
.fgroup h3,.fold>summary .gt{font-size:15px;line-height:22px;font-weight:600}
.fold{display:block;padding-top:0}
.fold>summary,.more>summary{list-style:none;cursor:pointer}
.fold>summary::-webkit-details-marker,.more>summary::-webkit-details-marker{display:none}
.fold>summary{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;min-height:40px;padding:9px 0}
.fold>summary{position:relative;padding-right:28px}
.fold>summary .chev{position:absolute;right:0;top:12px}
.fold>summary>.ic{color:var(--muted)}
.fold>summary .gs{display:flex;flex-wrap:wrap;gap:6px;flex:1 1 160px;min-width:0;color:var(--muted);font-size:13px;line-height:18px}
.fold>summary .chev,.more>summary .chev{transition:transform .12s ease-out}
.fold[open]>summary .chev,.more[open]>summary .chev{transform:rotate(90deg)}
.fold>.gbody{display:grid;gap:16px;padding-bottom:8px;animation:rise .14s var(--ease)}
.more>summary{display:inline-flex;align-items:center;gap:6px;min-height:32px;color:var(--muted);font-weight:500}
.more>summary:hover{color:var(--text)}
.more[open]>summary{margin-bottom:12px}
.intro,.cap{max-width:76ch;color:var(--muted);font-size:13px;line-height:18px}
.cap{font-weight:600;color:var(--text)}
.learn{color:var(--text);text-decoration:underline;text-underline-offset:2px;white-space:nowrap}
.learn:hover{text-decoration-thickness:2px}
.select.block{display:flex;max-width:420px}
.field .seg{justify-self:start}
.select.block select{width:100%;height:var(--h)}

/* switch: a native checkbox with role="switch" */
.sw{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 16px;align-items:start;cursor:pointer}
.sw .st{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-weight:500}
.sw .st>.ic{color:var(--muted)}
.sw .sd{grid-column:1;max-width:64ch;color:var(--muted);font-size:13px;line-height:18px}
.sw input{grid-column:2;grid-row:1/3;-webkit-appearance:none;appearance:none;position:relative;flex:none;width:36px;height:20px;margin:1px 0 0;border-radius:999px;background:var(--fail);cursor:pointer;transition:background-color .12s ease-out}
.sw input::before{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--surface);transition:transform .12s ease-out}
.sw input:checked{background:var(--ok)}
.sw input:checked::before{transform:translateX(16px)}
.sw input:disabled{opacity:.45;cursor:default}

/* list field: tags with an input, example patterns, tool picker */
.tags{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-height:var(--h);padding:5px 8px;border:1px solid var(--field);border-radius:var(--r-ctl);background:var(--surface);cursor:text}
.tags:focus-within{outline:2px solid var(--focus);outline-offset:2px}
.tags.off{border-color:var(--border);background:var(--raised);cursor:default}
.tags input{flex:1 1 140px;min-width:80px;height:24px;padding:0 2px;border:0;background:none;font:14px/24px var(--mono);outline:none}
.tag{display:inline-flex;align-items:center;gap:2px;height:24px;padding:0 2px 0 8px;border-radius:var(--r-in);background:var(--chip-bg);color:var(--chip-ink);font:13px/24px var(--mono);white-space:nowrap}
.tags.off .tag{padding-right:8px}
.tag button{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:var(--r-in);background:none;color:inherit;cursor:pointer}
.tag button:hover{background:var(--control)}
.tag button .ic{width:12px;height:12px}
.eg{display:flex;flex-wrap:wrap;align-items:center;gap:6px;color:var(--muted);font-size:13px;line-height:18px}
.eg button{height:24px;padding:0 8px;border:1px dashed var(--control);border-radius:var(--r-in);background:none;color:var(--text);font:13px/22px var(--mono);cursor:pointer}
.eg button:hover{background:var(--raised)}
.eg button[aria-pressed=true]{border-style:solid;border-color:var(--field);background:var(--chip-bg)}
.picker{display:grid;gap:8px}
.picker .eg{position:relative;padding-left:176px}
.picker .eg>span{position:absolute;left:0;top:3px}

/* secret field, policy summary, presets */
.sline{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;color:var(--muted);font-size:13px;line-height:18px}
.sline>span{flex:1 1 220px;min-width:0}
.sline.stored{min-height:var(--h);padding:6px 10px;border:1px solid var(--border);border-radius:var(--r-ctl);background:var(--raised);color:var(--text)}
.presets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.presets button{display:grid;gap:2px;align-content:start;padding:10px 12px;border:1px solid var(--control);border-radius:var(--r-ctl);background:var(--surface);text-align:left;cursor:pointer;transition:background-color .12s ease-out}
.presets button:hover{background:var(--raised)}
.presets b{font-weight:500}
.presets span{color:var(--muted);font-size:13px;line-height:18px}

/* empty frames */
.empty{display:grid;gap:12px;justify-items:start;padding:32px 24px}
.empty h1{font-size:17px;line-height:24px;font-weight:600;letter-spacing:0}
.empty p{max-width:64ch;color:var(--muted)}
.empty ol{display:grid;gap:4px;margin:0;padding-left:22px;max-width:64ch}
.empty .acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:4px}
.loading{display:flex;align-items:center;gap:10px;padding:20px 16px;color:var(--muted)}

/* status bar */
.status{position:sticky;bottom:0;z-index:2;border-top:1px solid var(--border);background:var(--ground)}
.status .wrap{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;min-height:40px;padding-top:8px;padding-bottom:8px;color:var(--muted);font-size:13px;line-height:18px}
.status .msg{display:flex;align-items:flex-start;gap:8px;flex:1 1 220px;min-width:0}
.status .msg .ic{margin-top:1px}
.status.done .msg{color:var(--text)}
.status progress{flex:none;width:160px;height:6px;border:0;border-radius:999px;background:var(--raised);accent-color:var(--primary);overflow:hidden}
.status progress::-webkit-progress-bar{background:var(--raised)}
.status progress::-webkit-progress-value{background:var(--primary)}
.status progress::-moz-progress-bar{background:var(--primary)}

/* toolbars, segmented controls, tabs */
.tools{position:sticky;top:49px;z-index:1;display:grid;gap:10px;padding:12px 16px;border-bottom:1px solid var(--border);border-radius:var(--r-card) var(--r-card) 0 0;background:var(--surface)}
.toolrow,.filters{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.filters{margin-top:16px}
.search{position:relative;flex:1 1 220px;min-width:0}
.search .ic{position:absolute;left:11px;top:50%;margin-top:-8px;color:var(--muted);pointer-events:none}
.search .input{padding-left:34px}
.seg{display:inline-flex;flex:none;padding:2px;border-radius:var(--r-ctl);background:var(--raised)}
.seg button{padding:5px 12px;border:0;line-height:22px;border-radius:var(--r-in);background:transparent;color:var(--muted);font-weight:500;white-space:nowrap;cursor:pointer}
.seg button:hover{color:var(--text)}
.seg button[aria-pressed=true]{background:var(--surface);color:var(--text)}
.seg .n{margin-left:6px;font-weight:400;color:var(--muted);font-variant-numeric:tabular-nums}
.tabs{display:flex;gap:20px;margin-top:16px;border-bottom:1px solid var(--border)}
.tabs button{margin-bottom:-1px;padding:9px 0 7px;border:0;line-height:22px;border-bottom:2px solid transparent;background:none;color:var(--muted);font-weight:500;cursor:pointer}
.tabs button:hover{color:var(--text)}
.tabs button[aria-pressed=true]{color:var(--text);border-bottom-color:var(--text)}
.bulk{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;font-size:13px;line-height:18px}
.bulk .check{align-items:center;margin-right:auto}
.bulk .check input{margin:0}
.bulk .input{width:96px}

/* import rows */
.irow,.log li{content-visibility:auto;contain-intrinsic-size:auto 68px}
.log li{contain-intrinsic-size:auto 45px}
.irow{display:grid;grid-template-columns:18px minmax(0,1fr) auto;column-gap:12px;row-gap:10px;padding:12px 16px;border-top:1px solid var(--rule)}
.irow .pick{grid-column:1}
.irow .body{grid-column:2;min-width:0}
.irow .desc{font-weight:500;cursor:pointer;overflow-wrap:anywhere}
.irow.added .desc{color:var(--muted);cursor:default}
.irow .state{grid-column:3;display:inline-flex;align-items:center;gap:6px;font-size:13px;line-height:18px;color:var(--muted)}
.irow .edit{grid-column:2/-1;display:grid;grid-template-columns:minmax(0,180px) minmax(0,1fr) 96px;gap:8px 12px}
.irow .edit label{font-size:13px;line-height:18px}
.irow .rowerr{grid-column:2/-1}

/* log rows */
.lhead,.lbtn{display:grid;grid-template-columns:var(--lcols);column-gap:12px;align-items:center;padding:0 16px}
.log.audit{--lcols:18px 150px minmax(0,5fr) minmax(110px,1fr) 112px 80px 16px}
.log.trace{--lcols:18px 150px minmax(0,5fr) minmax(110px,1fr) 80px 80px 16px}
.lhead{padding-top:9px;padding-bottom:9px;color:var(--muted);font-size:13px;line-height:18px}
.lhead .r,.lbtn .dur{text-align:right}
.lbtn{width:100%;min-height:40px;padding-top:6px;padding-bottom:6px;border:0;border-top:1px solid var(--rule);background:none;text-align:left;cursor:pointer}
.lbtn:hover{background:var(--ground)}
.lbtn:focus-visible{outline-offset:-2px}
.lbtn .lamp{grid-column:1;grid-row:1;width:16px;height:16px}
.lbtn .when{grid-column:2;grid-row:1;color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
.lbtn .what{grid-column:3;grid-row:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:14px/20px var(--mono)}
.lbtn .what i{font-style:normal;color:var(--muted);margin-right:8px}
.lbtn .sys{grid-column:4;grid-row:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:13px/18px var(--mono);color:var(--muted)}
.lbtn .out{grid-column:5;grid-row:1;font-size:13px;white-space:nowrap}
.lbtn .out.fine{color:var(--muted)}
.lbtn .dur{grid-column:6;grid-row:1;font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
.lbtn .dur small{font-size:inherit;color:var(--muted)}
.lbtn .chev{grid-column:7;grid-row:1;color:var(--muted);transition:transform .12s ease-out}
.lbtn[aria-expanded=true] .chev{transform:rotate(90deg)}
.ldet{padding:2px 16px 16px 46px;animation:rise .14s var(--ease)}
.ldet dl{display:grid;grid-template-columns:128px minmax(0,1fr);gap:6px 12px;font-size:13px;line-height:18px}
.ldet dt{color:var(--muted)}
.ldet dd{min-width:0;overflow-wrap:anywhere}
.ldet pre{max-height:220px;padding:10px 12px;border-radius:var(--r-ctl);background:var(--ground);font:13px/18px var(--mono);white-space:pre-wrap;overflow-wrap:anywhere;overflow:auto}
.lfoot{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 16px;border-top:1px solid var(--rule);color:var(--muted);font-size:13px;line-height:18px}
.lfoot span{flex:1 1 220px}
.panel{display:grid;gap:12px;margin-top:16px;padding:16px;border-radius:var(--r-card);background:var(--raised);animation:rise .14s var(--ease)}
.panel dl{display:grid;grid-template-columns:96px minmax(0,1fr);gap:6px 12px;font-size:13px;line-height:18px}
.panel dt{font-weight:600}
.panel .acts{display:flex;flex-wrap:wrap;gap:8px}
.panel .hint{max-width:76ch}
.panel p>.hint{display:block}
.page>.locked{margin-top:16px}

@media (prefers-reduced-motion:reduce){
*,*::before,*::after{animation:none!important;transition:none!important}
}
/* ===== CONSOLE CSS: END ===== */
/* additions beyond the mockup: wrappers that take no box of their own */
.sbody,.sbelow{display:contents}
/* the Settings button in the top bar, and the Settings screen: a title column and a column of controls per section */
.gear{display:inline-flex;align-items:center;gap:6px;flex:none;height:32px;padding:0 12px;border-radius:var(--r-ctl);color:var(--muted);font-weight:500;text-decoration:none;white-space:nowrap;transition:background-color .12s ease-out,color .12s ease-out}
.gear:hover,.gear[aria-current=page]{color:var(--text);background:var(--raised)}
.setsec{display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr);gap:16px 48px;padding:20px 24px}
.sethead .sub{margin-top:4px}
.setbody{display:grid;gap:20px;align-content:start;min-width:0}
.setbody .switches{gap:20px 32px}
.setbody .frlist{margin-top:0}
.setsec.dangerzone{border-color:var(--fail);background:var(--fail-bg)}
.setsec.dangerzone h2{color:var(--fail-ink)}
.setitem .locked{margin-top:6px}
.setfield{max-width:640px}
.setbody .trsw{margin-top:0;padding:0;border:0;max-width:none}
.setbody .trsw+.hint{margin-top:-8px}
.confirm.top{margin-top:16px}
.setup{width:min(560px,92vw)}
dialog.setup::backdrop{background:rgba(20,24,32,.28);-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px)}
.setup .fbody{padding:4px 20px 16px}
.setup .ffoot{display:flex;flex-wrap:nowrap;align-items:center;justify-content:flex-end;gap:12px}
.setup .ffoot .btn{flex:none;width:auto;min-width:120px}
.frlist{margin-top:12px;border:1px solid var(--border);border-radius:var(--r-ctl)}
.frrow{display:grid;grid-template-columns:1fr auto auto;align-items:center;gap:4px 8px;padding:10px 12px}
.frrow+.frrow{border-top:1px solid var(--border)}
.frrow.logincache{border:1px solid var(--border);border-radius:var(--r-ctl)}
.abid{display:flex;flex-wrap:wrap;align-items:center;gap:16px 20px;padding:20px 24px}
.abid img{border-radius:13px;flex:none}
.abwho{flex:1 1 260px;min-width:0}
.abwho h2{font-size:18px;line-height:24px;font-weight:600}
.abupd{display:grid;gap:8px;justify-items:end}
.abnote{display:inline-flex;align-items:center;gap:6px;font-size:13px;line-height:18px}
.mono{font-family:var(--mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12px}
.ablist{display:grid}
.abface{border-radius:50%}
.abline{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 16px;padding:10px 0;border-top:1px solid var(--border)}
.abline:first-child{border-top:0;padding-top:0}
.abline .k{color:var(--muted)}
.abline .v{display:inline-flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px 10px;min-width:0;overflow-wrap:anywhere;text-align:right}
.ablinks{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px 24px}
.abreport{margin:0;padding:12px 14px;border-radius:var(--r-ctl);background:var(--raised);color:var(--muted);font-family:var(--mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);font-size:12px;line-height:19px;white-space:pre-wrap;overflow-wrap:anywhere}
.abact{display:flex;justify-content:flex-end;margin-top:-8px}
.dvsteps{margin:0;padding-left:20px;display:grid;gap:12px}
.dvlist{list-style:none;margin:0;padding:0}
.dvrow{display:grid;grid-template-columns:84px 64px minmax(0,1fr) 44px;column-gap:12px;width:100%;min-height:36px;padding:6px 0;border:0;border-top:1px solid var(--rule);background:none;color:inherit;font-size:13px;text-align:left;cursor:pointer;overflow-wrap:anywhere}
.dvrow:hover{background:var(--raised)}
.dvtext{max-height:420px;overflow:auto;margin-bottom:8px}
.frrow.logincache .sd.bad{color:var(--fail)}
.frrow .st{font-weight:600}
.frrow .sd{grid-column:1/-1;margin:0;color:var(--muted);font-size:13px;line-height:18px;overflow-wrap:anywhere}
.frrow .sd.todo{color:var(--fail)}
.ibtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:none;color:var(--muted);cursor:pointer}
.ibtn:hover{background:var(--raised);color:var(--text)}
.btn.go{min-width:96px;border-color:var(--ok);color:var(--ok);background:var(--surface)}
.btn.go:hover{background:var(--ok-bg)}
.btn.on{min-width:96px;border-color:var(--ok);background:var(--ok);color:#fff}
.btn.on:hover{background:var(--ok);filter:brightness(.94)}
.field .lbl .ic{margin-left:4px;vertical-align:-2px;color:var(--muted)}
.btn .lamp{width:16px;height:16px}
`;

const SPRITE = `<svg class="sprite" aria-hidden="true">
    <symbol id="i-plus" viewBox="0 0 16 16"><path d="M8 3.5v9M3.5 8h9"/></symbol>
  <symbol id="i-lock" viewBox="0 0 16 16"><rect x="3.25" y="7" width="9.5" height="6.5" rx="1.5"/><path d="M5.5 7V5.25a2.5 2.5 0 0 1 5 0V7"/></symbol>
  <symbol id="i-chev" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></symbol>
  <symbol id="i-chev-r" viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></symbol>
  <symbol id="i-search" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.25"/><path d="M10.25 10.25l3.25 3.25"/></symbol>
  <symbol id="i-refresh" viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.67"/><path d="M13 2.5V5h-2.5"/></symbol>
  <symbol id="i-download" viewBox="0 0 16 16"><path d="M8 2.5v8M4.75 7.5L8 10.75l3.25-3.25M3 13.5h10"/></symbol>
  <symbol id="i-import" viewBox="0 0 16 16"><path d="M8 2.5v7.5M5 7l3 3 3-3"/><path d="M2.75 9.5v2.25a1.5 1.5 0 0 0 1.5 1.5h7.5a1.5 1.5 0 0 0 1.5-1.5V9.5"/></symbol>
  <symbol id="i-gear" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/><circle cx="8" cy="8" r="2"/><path d="M8 3V1.25M8 13v1.75M3 8H1.25M13 8h1.75M4.46 4.46L3.23 3.23M11.54 4.46l1.23-1.23M4.46 11.54l-1.23 1.23M11.54 11.54l1.23 1.23"/></symbol>
  <symbol id="i-x" viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></symbol>
<symbol id="i-info" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.25"/><path d="M8 7.25v3.75"/><circle cx="8" cy="4.9" r=".6" fill="currentColor" stroke="none"/></symbol>
  <symbol id="i-check" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-6.5"/></symbol>
  <symbol id="i-idle" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.25"/></symbol>
  <symbol id="i-spin" viewBox="0 0 16 16"><path d="M8 1.75A6.25 6.25 0 1 0 14.25 8"/></symbol>
  <symbol id="i-ok" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" style="fill:currentColor;stroke:none"/><path d="M4.9 8.3l2.1 2.1 4.1-4.5" style="stroke:var(--surface);stroke-width:1.75"/></symbol>
  <symbol id="i-warn" viewBox="0 0 16 16"><path d="M8 2.1l6.1 10.8H1.9z" style="fill:currentColor;stroke:currentColor;stroke-width:2"/><path d="M8 6.2v3.1M8 11.6v.1" style="stroke:var(--surface);stroke-width:1.75"/></symbol>
  <symbol id="i-fail" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" style="fill:currentColor;stroke:none"/><path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8" style="stroke:var(--surface);stroke-width:1.75"/></symbol>
</svg>`;

const SCRIPT = `
const M = __MESSAGES__;
let lang = (navigator.language || 'en').toLowerCase().startsWith('pt') ? 'pt-BR' : 'en';
const t = (k) => (M[lang] && M[lang][k]) || M.en[k] || k;
// {x} placeholders are replaced with split and join: a system name may contain a dollar sign.
// A placeholder must not pass for a value: it always reads as an example.
const eg = (v) => t('phEg') + ' ' + v;
const EXAMPLE_URL = 'https:' + '//my-sap-host:44300';
// null for an http or https address; a bare host or IP gets its own message, since only the scheme is missing.
function urlError(v) {
  let u = null;
  try { u = new URL(v); } catch (e) { /* not an address */ }
  if (u && (u.protocol === 'https:' || u.protocol === 'http:')) return null;
  return { key: v.includes('://') ? 'errUrl' : 'errUrlScheme', ex: EXAMPLE_URL };
}
const tf = (k, vars) => { let s = t(k); for (const n of Object.keys(vars || {})) s = s.split('{' + n + '}').join(String(vars[n])); return s; };
// A path under the user's folder, shown the short way.
const home = (p) => { const parts = String(p || '').split(String.fromCharCode(92)).join('/').split('/'); return parts[1] === 'Users' || parts[1] === 'home' ? '~/' + parts.slice(3).join('/') : String(p || ''); };
// Kept for this tab only, so a reload works after the fragment is cleared.
const token = new URLSearchParams(location.hash.slice(1)).get('token') || sessionStorage.getItem('adtConsoleToken');
if (token) sessionStorage.setItem('adtConsoleToken', token);
if (location.hash.includes('token=')) history.replaceState(null, '', location.pathname);

const $ = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, ''); else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
};
// One prototype in the skeleton, cloned: the page holds no namespace address.
const icp = document.getElementById('icp');
function icon(name, cls) {
  const s = icp.cloneNode(true);
  s.removeAttribute('id'); s.removeAttribute('hidden');
  s.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
  s.firstChild.setAttribute('href', '#i-' + name);
  return s;
}

let unauth = !token;
async function api(method, path, body) {
  const res = await fetch(path, { method, headers: { 'X-Console-Token': token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { unauth = true; render(); }
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status, system: data.system, fields: data.fields });
  return data;
}
// Heartbeat: the launcher exits a while after the last one (--exit-when-closed).
if (token) { const beat = () => api('POST', '/api/alive', { visible: !document.hidden }).catch(() => {}); beat(); setInterval(beat, 5000); }

// Routes: #/systems (and the empty hash), #/import, #/logs, #/logs/trace, #/dev, #/about, #/settings.
function route() {
  const parts = location.hash.replace(/^#[/]?/, '').split('/');
  if (parts[0] === 'import') return { name: 'import' };
  if (parts[0] === 'settings') return { name: 'settings' };
  if (parts[0] === 'about') return { name: 'about' };
  if (parts[0] === 'dev') return { name: 'dev' };
  if (parts[0] === 'logs') return { name: 'logs', kind: parts[1] === 'trace' ? 'trace' : 'audit' };
  return { name: 'systems' };
}

const main = document.getElementById('m'), nav = document.getElementById('nav'), sel = document.getElementById('lang'), gear = document.getElementById('settings');
const foot = document.getElementById('f'), fmsg = document.getElementById('fm');

// Status bar: the standing note, or a done note until the next change.
let doneNote = null, painted = '';
const clearDone = () => { doneNote = null; };
let footExtra = null; // the buttons and progress a screen puts after the message
function paintStatus(idle) { // a key of the standing note, or { text } for a note the screen composes
  const done = doneNote ? tf(doneNote.key, doneNote.vars) : null;
  const text = done || (typeof idle === 'string' ? t(idle) : idle.text);
  foot.classList.toggle('done', !!done);
  const sig = (done ? 'd:' : 'i:') + text;
  if (sig === painted) return; // a live region announces only a change
  painted = sig;
  fmsg.replaceChildren(...(done ? [icon('ok', 't-ok'), $('span', {}, text)] : [text]));
}

const head = (title, ...actions) => $('div', { class: 'head' }, $('h1', { tabindex: '-1' }, title), ...actions);
const noticeEl = () => bannerEl(notice.kind, notice.key ? tf(notice.key, notice.vars) : notice.text, notice.detail,
  notice.retry ? reloadBtn('retry') : notice.reload ? reloadBtn('reload') : notice.open ? openBtn(notice.open) : null);
// A 422 names the entry at fault; it is another system when it is not the one being saved (here or in an import row).
const otherSystem = (e, ...mine) => (e.status === 422 && e.system && !mine.includes(e.system) ? e.system : null);
const openBtn = (name) => {
  const i = state ? state.systems.findIndex((x) => x.name === name) : -1;
  return i < 0 ? null : $('button', { class: 'btn small', type: 'button', onclick: () => { if (route().name !== 'systems') location.hash = '#/systems'; openForm(i); } }, tf('openSystem', { name }));
};

// ---- Systems -------------------------------------------------------------
let state = null, schema = null;
let notice = null; // a failed request: { kind, key | text, vars, detail, retry | reload | open }
const results = {}; // connection tests by system name; they survive a re-render
const isOn = (v) => v === true || /^(1|true|yes)$/i.test(String(v || ''));
const button = (cls, k, label, aria, onclick, ...kids) => $('button', { class: 'btn ' + cls, type: 'button', 'data-k': k, 'aria-label': aria, onclick }, ...kids, label);

async function load() {
  notice = null; editing = null; confirming = null; // a fresh state makes an open draft and a question stale
  const [a, b, c] = await Promise.allSettled([api('GET', '/api/state'), api('GET', '/api/schema'), api('GET', '/api/settings')]);
  if (c.status === 'fulfilled') FR = c.value;
  if (a.status === 'fulfilled') state = a.value; else if (a.reason.status !== 401) notice = { kind: 'fail', text: a.reason.message, retry: true };
  if (b.status === 'fulfilled') schema = b.value.fields; else if (b.reason.status !== 401 && !notice) notice = { kind: 'fail', key: 'errSchema', retry: true };
  if (notice) window.scrollTo(0, 0);
  render();
}
// First run: the basic setup. Which tools use this application is asked before anything else is shown.
// The buttons only mark the choice: every change is made when the user finishes. The MCP server starts after that.
let FR = null, frBusy = false;
const setupPending = () => !!FR && FR.editable && !FR.hostsAsked;
let frInfo = null, frPick = {};
const frWant = (h) => (h.id in frPick ? frPick[h.id] : h.connected);
async function frFinish() {
  frBusy = true; FR.err = null; render();
  try {
    for (const h of (FR.hosts || []).filter((x) => x.installed && frWant(x) !== x.connected)) {
      const next = await api('PUT', '/api/hosts', { id: h.id, on: frWant(h) });
      FR.hosts = FR.hosts.map((x) => (x.id === next.id ? next : x));
    }
    await api('PUT', '/api/hosts/asked'); FR = await api('GET', '/api/settings'); frPick = {}; frBusy = false; render();
  } catch (e) { frBusy = false; FR.err = e.message || String(e); render(); }
}
// One row per tool, the same in the setup and in Settings: its name, what the connection changes, and the button.
function hostRow(h, pre, o) {
  // Paths under the user's folder read better as ~/...
  const id = pre + h.id, open = frInfo === id;
  const info = h.skill ? tf('frInfoSkill', { file: home(h.target), skill: home(h.skill) }) : tf('frInfoFile', { file: home(h.target) });
  return $('div', { class: 'frrow', 'data-f': id },
    $('span', { class: 'st', translate: 'no' }, h.name),
    $('button', { class: 'ibtn', type: 'button', 'data-k': id + '-i', 'aria-expanded': String(open), 'aria-controls': id + '-d', 'aria-label': tf('frInfoLabel', { name: h.name }), onclick: () => { frInfo = open ? null : id; render(); } }, icon('info')),
    $('button', { class: 'btn ' + (o.on ? 'on' : 'go'), type: 'button', 'data-k': id, 'aria-pressed': String(o.on), disabled: o.disabled, onclick: o.click },
      o.busy ? icon('spin', 'lamp busy') : o.on ? icon('check') : null, t(o.on ? 'frOn' : 'frTurnOn')),
    o.note ? $('p', { class: 'sd note' + (o.todo ? ' todo' : '') }, o.note) : null,
    $('p', { class: 'sd', id: id + '-d', hidden: !open }, info));
}
const hostNote = (h, on) => (on || !h.other ? '' : tf('hostOther', { name: h.name }));
function setupDialog() {
  const tools = (FR.hosts || []).filter((h) => h.installed);
  const rows = tools.map((h) => hostRow(h, 'fr-', { on: frWant(h), disabled: frBusy, note: hostNote(h, frWant(h)), click: () => { frPick[h.id] = !frWant(h); render(); } }));
  const some = tools.some(frWant);
  return $('dialog', { class: 'modal setup', id: 'frdlg', 'aria-labelledby': 'fr-title', oncancel: (ev) => ev.preventDefault() },
    $('div', { class: 'fhead' }, $('h2', { id: 'fr-title', tabindex: '-1' }, t('frTitle'))),
    $('div', { class: 'fbody' },
      $('p', { class: 'sub' }, t('frText')),
      FR.err ? bannerEl('fail', FR.err) : null,
      tools.length ? $('div', { class: 'frlist' }, rows) : null),
    $('div', { class: 'ffoot' },
      // Without a tool there is nothing for the server to serve: the setup ends only with one turned on.
      $('span', { class: 'hint legend' }, t(some ? 'frRestart' : tools.length ? 'frNeedOne' : 'frNone')),
      $('button', { class: 'btn primary', type: 'button', 'data-k': 'fr-done', disabled: frBusy || (tools.length > 0 && !some), onclick: frFinish }, frBusy ? icon('spin', 'lamp busy') : null, t('frFinish'))));
}
function fail(e) {
  if (e.status === 401) return;
  notice = e.status === 409 ? { kind: 'warn', key: 'conflict', reload: true } : { kind: 'fail', text: e.message };
  window.scrollTo(0, 0);
  render();
  const f = main.querySelector('.banner .btn') || main.querySelector('h1');
  if (f) f.focus();
}

function bannerEl(kind, text, detail, action) {
  const glyph = { '': 'lock', warn: 'warn', fail: 'fail', ok: 'ok' }[kind];
  return $('div', { class: 'banner' + (kind ? ' ' + kind : ''), role: kind === 'warn' || kind === 'fail' ? 'alert' : 'status' },
    icon(glyph), $('span', { class: 'txt' }, text, detail ? $('span', { class: 'detail' }, detail) : null), action);
}
const reloadBtn = (key) => $('button', { class: 'btn small', type: 'button', onclick: load }, t(key));

// The sign-in type shown for an entry: authType, else the old auth key; browser reads as sso, ticket as sso2.
function signInType(e) {
  const v = String(e.authType ?? e.auth ?? '').toLowerCase();
  return v === '' || v === 'browser' ? 'sso' : v === 'ticket' ? 'sso2' : v;
}
function signInLabel(e) {
  const v = signInType(e);
  return M.en['o_authType_' + v] ? t('o_authType_' + v) : String(e.authType ?? e.auth);
}

function setLamp(lamp, kind, pop) {
  lamp.setAttribute('class', 'ic lamp ' + kind + (pop ? ' pop' : ''));
  lamp.firstChild.setAttribute('href', '#i-' + (kind === 'busy' ? 'spin' : kind));
}

const rowRefs = new Map();
// Paints one row's lamp, test button and result, and nothing else.
function paintRow(name, pop) {
  const ref = rowRefs.get(name);
  if (!ref) return;
  const r = results[name];
  setLamp(ref.lamp, !r ? 'idle' : r.busy ? 'busy' : r.level === 'ok' || r.level === 'warn' ? r.level : 'fail', pop);
  if (r && r.busy) ref.test.setAttribute('aria-disabled', 'true'); else ref.test.removeAttribute('aria-disabled');
  ref.result.replaceChildren();
  if (!r) return;
  if (r.busy) { ref.result.append(t('testing')); return; }
  const head = r.level === 'ok' ? 'testOk' : r.level === 'warn' ? 'testWarn' : 'testFail';
  ref.result.append($('b', {}, t(head)), r.level === 'ok' || r.level === 'warn' ? ' ' + t('testNoSignIn') : '', r.text ? $('span', { class: 'd' }, r.text) : '');
}

async function runTest(name) {
  if (results[name] && results[name].busy) return; // aria-disabled keeps focus, so the click is ignored here
  const mine = results[name] = { busy: true };
  paintRow(name);
  let done;
  try { const r = await api('POST', '/api/systems/' + encodeURIComponent(name) + '/test'); done = { level: r.level, text: r.text }; }
  catch (e) { if (e.status === 401) return; done = { level: 'fail', text: e.message }; }
  if (results[name] !== mine) return; // saved, renamed or deleted meanwhile
  results[name] = done;
  paintRow(name, true);
}

function systemRow(s, i) {
  const e = s.entry || {}, p = e.policy || {};
  const chips = [];
  if (isOn(e.default)) chips.push($('span', { class: 'chip' }, t('default')));
  if (isOn(p.readOnly)) chips.push($('span', { class: 'chip' }, icon('lock'), t('readOnlyChip')));
  const readOnly = state.source === 'env';
  // A system with a protected value or a secret cannot be deleted from a window the agent opened.
  const lockedDelete = !state.policyEditable && (hasProtected(e) || hasSecret(e));
  const lamp = icon('idle', 'lamp idle');
  const test = button('', 'test-' + i, t('test'), t('test') + ': ' + s.name, () => runTest(s.name));
  const result = $('div', { class: 'result', 'aria-live': 'polite' });
  rowRefs.set(s.name, { lamp, test, result });
  const li = $('li', { class: 'row' + (saved === s.name ? ' saved' : '') }, lamp,
    $('div', { class: 'body' },
      $('div', { class: 'line1' }, $('span', { class: 'name', translate: 'no' }, s.name), chips),
      $('div', { class: 'meta' }, $('span', { class: 'url', translate: 'no' }, e.url || ''), e.client ? $('span', {}, tf('clientN', { n: e.client })) : null, $('span', {}, signInLabel(e)))),
    confirming === s.name ? confirmStrip(s.name, i)
      : $('div', { class: 'acts' }, test,
        readOnly ? null : button('ghost', 'edit-' + i, t('edit'), t('edit') + ' ' + s.name, () => openForm(i)),
        readOnly || lockedDelete ? null : button('ghost danger', 'del-' + i, t('delete'), t('delete') + ' ' + s.name, () => askDelete(s.name, i))),
    result);
  paintRow(s.name);
  return li;
}
// Delete asks first, in the row itself (section 5.3). One question is open at a time.
let confirming = null, deleting = false;
function confirmStrip(name, i) {
  const q = tf('confirmDelete', { name });
  return $('div', { class: 'confirm', role: 'group', 'aria-label': q },
    $('p', {}, q, $('span', {}, t('confirmDeleteNote'))),
    $('button', { class: 'btn', type: 'button', 'data-k': 'cancel-' + i, onclick: () => cancelDelete(i) }, t('cancel')),
    $('button', { class: 'btn danger solid', type: 'button', 'data-k': 'go-' + i, onclick: () => doDelete(name) }, t('confirmDeleteGo')));
}
function askDelete(name, i) {
  confirming = name; clearDone();
  render();
  const cancel = main.querySelector('[data-k="cancel-' + i + '"]');
  if (cancel) cancel.focus();
}
function cancelDelete(i) {
  confirming = null;
  render();
  const back = main.querySelector('[data-k="del-' + i + '"]');
  if (back) back.focus();
}
async function doDelete(name) {
  if (deleting) return;
  deleting = true; confirming = null; notice = null; clearDone();
  try {
    state = await api('DELETE', '/api/systems/' + encodeURIComponent(name) + '?version=' + encodeURIComponent(state.version));
    delete results[name];
    doneNote = { key: 'deletedNote', vars: { name } };
    render();
    const h1 = main.querySelector('h1');
    if (h1) h1.focus();
  } catch (e) { fail(e); } finally { deleting = false; }
}
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || ev.defaultPrevented || !confirming) return;
  const i = state.systems.findIndex((x) => x.name === confirming);
  ev.preventDefault();
  cancelDelete(i);
});
let saved = null; // the row that flashes after a save
let editing = null; // the open form: { name, create, entry, draft, busy, error, ui }

// ---- The form, generated from GET /api/schema -----------------------------
// Presentation only: the width of each field in the 12-column grid. A field of the
// schema that is not named here still renders (raw key, no help, full width, last).
const SPAN = {
  name: 3, url: 6, client: 3, language: 4, transport: 8, 'expect.sid': 4, 'expect.user': 8, authType: 6, user: 3, password: 3,
  'oauth.tokenUrl': 8, 'oauth.clientId': 6, 'oauth.clientSecret': 6, 'oauth.scope': 6,
  'sso2.command': 8, 'sso2.args': 9, 'sso2.timeoutMs': 3,
  'tls.ca': 8, 'tls.servername': 4, 'tls.cert': 4, 'tls.key': 4, 'tls.pfx': 4, 'tls.passphrase': 6,
  'rfc.ashost': 8, 'rfc.sysnr': 4, 'rfc.mshost': 8, 'rfc.sysid': 4, 'rfc.group': 6, 'rfc.msserv': 6, 'rfc.saprouter': 12,
  'rfc.gwhost': 6, 'rfc.gwserv': 6, 'rfc.sdkPath': 12, 'rfc.sessions': 12, gitUser: 6, gitPassword: 6,
  'policy.allowedPackages': 6, 'policy.allowedTransports': 6, 'policy.allowedExportPackages': 6,
};
const ROWS = ['default', 'insecureTls', 'policy.readOnly', 'policy.allowDataPreview', 'policy.allowFreeSql', 'policy.allowedPackages', 'policy.allowedTransports', 'policy.allowedExportPackages', 'policy.deniedTables', 'policy.allowedTables', 'policy.deniedTools'];
const MORE = ['language', 'transport', 'expect.sid', 'expect.user']; // folded under "More options" in Connection
const known = (key) => key in SPAN || ROWS.includes(key);
const spanOf = (f) => (known(f.key) && SPAN[f.key]) || 12;
const idOf = (key) => key.split('.').join('_');
const NAME = { key: 'name', type: 'string', group: 'connection' }; // the key of the entry, not a schema field

// No backslash in this script (it sits in a template literal): separators are built from character codes.
const SPLIT = new RegExp('[, ' + String.fromCharCode(9, 10, 13) + ']+');
const NAME_RE = new RegExp('^[A-Za-z0-9.-][A-Za-z0-9_.-]{0,39}$');
const REF_RE = new RegExp('^[$][{](?:env:)?[A-Za-z_][A-Za-z0-9_]*[}]$');
// A keychain reference: the secret is in the system's own store (Keychain, Windows protected storage, Secret Service).
const KC_RE = new RegExp('^[$][{]keychain:[A-Za-z0-9._/-]+[}]$');
const hasStore = () => !!(state && state.keychain && state.keychain.available);
const storeName = () => (state && state.keychain && state.keychain.label) || 'keychain';
const getPath = (o, key) => key.split('.').reduce((a, k) => (a && typeof a === 'object' ? a[k] : undefined), o);
// In a window the agent opened, the protected fields are read-only (section 5.4.7).
const hasProtected = (e) => !!schema && schema.some((f) => f.protected && getPath(e, f.key) !== undefined);
const hasSecret = (e) => !!schema && schema.some((f) => f.secret && getPath(e, f.key));
const locked = (f) => !state.policyEditable && !!f.protected;
const groupLocked = (g) => !state.policyEditable && schema.filter((f) => f.group === g).every((f) => f.protected);
const nameLocked = () => !state.policyEditable && !editing.create && (hasProtected(editing.entry) || hasSecret(editing.entry));
const isLocked = (f) => (f.key === 'name' ? nameLocked() : locked(f));
function setPath(o, key, v) {
  const p = key.split('.'); let a = o;
  for (const k of p.slice(0, -1)) { if (!a[k] || typeof a[k] !== 'object') a[k] = {}; a = a[k]; }
  a[p[p.length - 1]] = v;
}
function delPath(o, key) {
  const p = key.split('.'); let a = o;
  for (const k of p.slice(0, -1)) { a = a[k]; if (!a || typeof a !== 'object') return; }
  delete a[p[p.length - 1]];
}

// What the file says, in the form the control shows it.
function baseValue(f) {
  const e = editing.entry, o = getPath(e, f.key);
  if (f.key === 'name') return editing.name;
  if (f.type === 'boolean') return isOn(o);
  if (f.type === 'list') return o == null ? [] : Array.isArray(o) ? o.map(String) : o.toString().split(SPLIT).filter(Boolean);
  if (f.key === 'authType') return signInType(e);
  if (f.type === 'enum') return o == null || o === '' ? f.options[0] : String(o).toLowerCase();
  return o == null ? '' : typeof o === 'object' ? JSON.stringify(o) : String(o);
}
function curValue(f) {
  const d = editing.draft;
  if (f.key === 'name') return d.name;
  return d.changed.has(f.key) ? d.v[f.key] : baseValue(f);
}
const valueOf = (key) => { const f = schema.find((x) => x.key === key); return f ? curValue(f) : key === 'authType' ? signInType(editing.entry) : undefined; };
function setValue(f, value) {
  const d = editing.draft;
  clearError(f);
  if (f.key === 'name') { d.name = value; return; }
  delete d.exact[f.key];
  d.v[f.key] = value;
  if (JSON.stringify(value) === JSON.stringify(baseValue(f))) d.changed.delete(f.key); else d.changed.add(f.key); // an untouched value keeps its exact spelling
}
// A field that depends on the sign-in type or the connection type shows only while that choice is made.
function visible(f) {
  const w = f.when;
  return !w || ((!w.authType || w.authType.includes(valueOf('authType'))) && (!w.transport || valueOf('transport') === w.transport));
}
// The one rule for "required": the schema flag, the name, and the client of an RFC logon (an RFC logon always names its client).
const isRequired = (f) => f.key === 'name' || !!f.required || (f.key === 'client' && valueOf('transport') === 'rfc');
const inGroup = (g) => schema.filter((f) => f.group === g && visible(f)).sort((a, b) => (known(a.key) ? 0 : 1) - (known(b.key) ? 0 : 1));

const PKG_EXAMPLES = ['Z*', 'Y*', '$TMP', '/ACME/*'];
const EXAMPLES = { 'policy.allowedPackages': PKG_EXAMPLES, 'policy.allowedExportPackages': PKG_EXAMPLES, 'policy.deniedTables': ['PA0*', 'HRP*', 'USR02', 'T000'], 'policy.allowedTables': ['Z*', 'T00*', 'I_*'] };
const LIST_HINT = { 'policy.deniedTools': 'listAddTool', 'sso2.args': 'listAddArg', 'policy.allowedTransports': 'listAddTransport' };
const mkRef = (v) => '$' + '{env:' + v + '}';
const fid = (f) => 'f-' + f.key.split('.').join('-');
// The proposed reference follows the system name, by the same rule as the server.
const refFor = (f) => mkRef('SAP_' + (editing.draft.name.trim() || 'NAME').replace(/[^A-Za-z0-9]/g, '_').toUpperCase() + '_' + f.key.split('.').pop().toUpperCase());
const varOf = (s) => s.replace('$' + '{', '').replace('}', '').replace('env:', '');
// Text with one value set in monospace, as nodes.
const withMono = (text, mono) => {
  const i = mono ? text.indexOf(mono) : -1;
  return i < 0 ? [text] : [text.slice(0, i), $('span', { class: 'mono', translate: 'no' }, mono), text.slice(i + mono.length)];
};

function errEl(f, err) {
  const msg = err.text != null ? err.text : tf(err.key, err.vars);
  return $('p', { class: 'err', id: fid(f) + '-d' }, icon('fail'),
    $('span', {}, err.ex ? [msg + ' ', $('span', { class: 'mono', translate: 'no' }, err.ex)] : withMono(msg, err.vars && err.vars.ref)));
}
function helpText(f) {
  if (f.key === 'name' && nameLocked()) return t('lockedRename');
  if (locked(f) && !groupLocked(f.group)) return t('lockedField');
  const hk = f.key === 'name' ? 'nameHint' : f.key === 'authType' ? 'h_authType_' + curValue(f) : 'h_' + idOf(f.key);
  const h = known(f.key) && M.en[hk] ? t(hk) : null;
  return h && f.key in EXAMPLES ? h + ' ' + t('globHelp') : h; // the lists of patterns explain the wildcards
}
// The help line, or the error that replaces it (same id).
function helpEl(f) {
  const err = editing.draft.errors[f.key], h = helpText(f);
  return err ? errEl(f, err) : h ? $('p', { class: 'hint', id: fid(f) + '-d' }, h) : null;
}
// An error shown while the user is still in the form, in place: a rebuild would move the focus they just gave.
function showError(f, err) {
  editing.draft.errors[f.key] = err;
  const w = document.querySelector('[data-f="' + f.key + '"]');
  if (!w) return;
  const inp = w.querySelector('[data-k="in-' + f.key + '"]'), old = document.getElementById(fid(f) + '-d'), el = errEl(f, err);
  if (inp) { inp.setAttribute('aria-invalid', 'true'); inp.setAttribute('aria-describedby', fid(f) + '-d'); }
  if (old) old.replaceWith(el); else w.append(el);
}
// An error goes away on the next change of its field; the help line returns.
function clearError(f) {
  const d = editing.draft;
  if (!d.errors[f.key]) return;
  delete d.errors[f.key];
  const w = document.querySelector('[data-f="' + f.key + '"]'), old = document.getElementById(fid(f) + '-d');
  if (!w) return;
  const inp = w.querySelector('[data-k="in-' + f.key + '"]');
  if (inp) inp.removeAttribute('aria-invalid');
  if (old && old.classList.contains('err')) { const h = helpEl(f); if (h) old.replaceWith(h); else old.remove(); }
}

const secretPaint = []; // repaints of every secret field, so the proposed reference follows the name

const listCtl = {}; // list controls by key, so the tool picker can read and change a list
const pickerPaint = []; // repaints of the tool picker's buttons
const paintPickers = () => { for (const p of pickerPaint) p(); };

function listField(f, id, label, hint, did, bad) {
  if (isLocked(f)) {
    const lid = id + '-l';
    return $('div', { class: 'field s' + spanOf(f), 'data-f': f.key }, $('span', { class: 'lbl', id: lid }, label),
      $('div', { class: 'tags off', role: 'group', 'aria-labelledby': lid, 'aria-describedby': did }, curValue(f).map((s) => $('span', { class: 'tag', translate: 'no' }, s))), hint);
  }
  const input = $('input', { id, type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: t(LIST_HINT[f.key] || 'listAdd'), 'data-k': 'in-' + f.key, 'aria-describedby': did, 'aria-invalid': bad });
  const box = $('div', { class: 'tags', onclick: (ev) => { if (ev.target === box) input.focus(); } }, input);
  const items = () => curValue(f);
  // The input stays in place, so focus is never lost.
  const paint = () => { for (const n of box.querySelectorAll('.tag')) n.remove(); input.before(...items().map(tag)); };
  const set = (arr) => { setValue(f, arr); paint(); paintSummaries(); paintPickers(); };
  listCtl[f.key] = { items, set };
  const add = (list) => {
    const next = items().slice();
    const have = new Set(next.map((v) => v.toLowerCase())); // the server matches patterns without regard to case
    for (const s of list) { const x = s.trim(); if (x && !have.has(x.toLowerCase())) { next.push(x); have.add(x.toLowerCase()); } }
    if (next.length !== items().length) set(next);
  };
  const tag = (s) => $('span', { class: 'tag', translate: 'no' }, s,
    $('button', { type: 'button', 'aria-label': tf('listRemove', { item: s }), onclick: () => { set(items().filter((x) => x !== s)); input.focus(); } }, icon('x')));
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); add([input.value]); input.value = ''; }
    else if (ev.key === 'Backspace' && !input.value && items().length) set(items().slice(0, -1));
  });
  input.addEventListener('input', () => { if (input.value.includes(',')) { add(input.value.split(',')); input.value = ''; } });
  input.addEventListener('paste', (ev) => {
    const text = (ev.clipboardData && ev.clipboardData.getData('text')) || '', parts = text.trim().split(SPLIT);
    if (parts.length > 1) { ev.preventDefault(); add(parts); }
  });
  input.addEventListener('blur', () => { if (input.value.trim()) { add([input.value]); input.value = ''; } });
  paint();
  const eg = EXAMPLES[f.key] ? $('div', { class: 'eg' }, $('span', {}, t('listExamples')), EXAMPLES[f.key].map((x) => $('button', { type: 'button', translate: 'no', onclick: () => add([x]) }, x))) : null;
  return $('div', { class: 'field s' + spanOf(f), 'data-f': f.key }, $('label', { for: id }, label), box, hint, eg, f.key === 'policy.deniedTools' ? toolPicker(f) : null);
}

// A fixed short list of common tools; each button mirrors the list above it (section 5.4.5).
const PICK = [['polCapData', ['runQuery', 'tableContents']], ['pickRun', ['runSnippet', 'runClass', 'debuggerAttach']], ['pickTransports', ['transportRelease', 'transportDelete', 'deleteObject']],
  ['pickExport', ['exportPackageSources']], ['pickToolsets', ['toolset:git', 'toolset:debugger', 'toolset:traces', 'toolset:rap', 'toolset:refactoring']]];
function toolPicker(f) {
  const d = editing.draft, ctl = () => listCtl[f.key];
  const rows = PICK.map(([cap, names]) => $('div', { class: 'eg' }, $('span', {}, t(cap)), names.map((n) => $('button', { type: 'button', translate: 'no', 'aria-pressed': 'false', 'data-k': 'pick-' + n, onclick: () => {
    const cur = ctl().items();
    ctl().set(cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]);
  } }, n))));
  const paint = () => { const cur = ctl().items(); for (const b of picker.querySelectorAll('button')) b.setAttribute('aria-pressed', String(cur.includes(b.textContent))); };
  const picker = $('div', { class: 'picker' }, rows);
  pickerPaint.push(paint);
  paint();
  return $('details', { class: 'more', open: !!d.open.picker, ontoggle: (ev) => { d.open.picker = ev.target.open; } }, $('summary', {}, icon('chev-r', 'chev'), t('toolPick')), picker);
}

// A secret is a reference to an environment variable, never the secret itself (section 5.4.6).
function secretField(f, id, label, note) {
  if (isLocked(f)) {
    const inp = $('input', { class: 'input mono', id, type: 'text', autocomplete: 'off', spellcheck: 'false', disabled: true, 'aria-describedby': note });
    inp.value = curValue(f);
    return $('div', { class: 'field s' + spanOf(f) + ' secret', 'data-f': f.key }, $('label', { for: id }, label), inp);
  }
  const d = editing.draft, wrap = $('div', { class: 'sbody' }), below = $('div', { class: 'sbelow' });
  const stored = () => baseValue(f) === '***' && !d.replace[f.key];
  const input = $('input', { class: 'input mono', id, type: 'text', autocomplete: 'off', spellcheck: 'false', 'data-k': 'in-' + f.key, 'aria-describedby': id + '-d', 'aria-required': isRequired(f) ? 'true' : null,
    oninput: (ev) => { setValue(f, ev.target.value); paintBelow(); } });
  const use = (r) => { input.value = r; setValue(f, r); paintBelow(); input.focus(); };
  function paintBelow() {
    const v = String(curValue(f)).trim(), isKc = KC_RE.test(v), isRef = REF_RE.test(v) || isKc, err = d.errors[f.key], r = refFor(f), nodes = [];
    input.placeholder = hasStore() ? '' : eg(r);
    // A secret typed here is hidden; a reference stays readable.
    input.type = hasStore() && v && !isRef && v !== '***' && v.slice(0, 2) !== '$' + '{' ? 'password' : 'text';
    input.setAttribute('autocomplete', hasStore() ? 'new-password' : 'off');
    if (err) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    if (err) nodes.push(errEl(f, err));
    else if (isKc) nodes.push($('p', { class: 'sline', id: id + '-d' }, icon('check'), $('span', {}, tf('secretKcOk', { store: storeName() }))));
    else if (isRef) nodes.push($('p', { class: 'sline', id: id + '-d' }, icon('check'), $('span', {}, withMono(tf('secretRefOk', { var: varOf(v) }), varOf(v)), ' ', t('secretWhere'))));
    else if (hasStore()) nodes.push($('p', { class: 'hint', id: id + '-d' }, tf('secretKcHelp', { store: storeName() })));
    else nodes.push($('p', { class: 'hint', id: id + '-d' }, withMono(tf('secretHelp', { ref: r }), r)));
    const btns = [];
    if (!isRef) btns.push($('button', { class: 'btn small', type: 'button', 'data-k': 'use-' + f.key, onclick: () => use(r) }, withMono(tf('secretUse', { ref: r }), r)));
    if (d.replace[f.key]) btns.push($('button', { class: 'btn small', type: 'button', 'data-k': 'keep-' + f.key, onclick: () => {
      d.replace[f.key] = false; d.changed.delete(f.key); delete d.v[f.key]; clearError(f); paintBody(); wrap.querySelector('button').focus();
    } }, t('secretKeep')));
    if (btns.length) nodes.push($('div', { class: 'sline' }, btns));
    below.replaceChildren(...nodes);
  }
  function paintBody() {
    if (stored()) {
      wrap.replaceChildren($('div', { class: 'sline stored', id: id + '-d' }, icon('warn', 't-warn'), $('span', {}, hasStore() ? tf('secretStoredKc', { store: storeName() }) : t('secretStored')),
        $('button', { class: 'btn small', type: 'button', id, 'data-k': 'in-' + f.key, onclick: () => { d.replace[f.key] = true; setValue(f, hasStore() ? '' : refFor(f)); paintBody(); input.focus(); } }, t(hasStore() ? 'secretReplaceKc' : 'secretReplace'))));
      return;
    }
    input.value = curValue(f);
    paintBelow();
    wrap.replaceChildren(input, below);
  }
  secretPaint.push(() => { if (!stored()) paintBelow(); });
  paintBody();
  return $('div', { class: 'field s' + spanOf(f) + ' secret', 'data-f': f.key }, $('label', { for: id }, label), wrap);
}

function renderField(f) {
  const d = editing.draft, id = fid(f), v = curValue(f), kn = known(f.key), err = d.errors[f.key];
  const lock = isLocked(f), note = lock && f.key !== 'name' && groupLocked(f.group) ? 'note-' + f.group : null;
  const label = [kn ? t(f.key === 'name' ? 'name' : 'f_' + idOf(f.key)) : $('span', { class: 'mono', translate: 'no' }, f.key), isRequired(f) ? $('span', { class: 'req', 'aria-hidden': 'true' }, '*') : null, lock ? icon('lock') : null];
  const hint = helpEl(f), did = [hint ? id + '-d' : null, note].filter(Boolean).join(' ') || null, bad = err ? 'true' : null;
  const k = (what) => what + '-' + f.key;
  if (f.type === 'boolean') {
    const help = helpText(f);
    return $('label', { class: 'sw', for: id, 'data-f': f.key },
      $('span', { class: 'st' }, label),
      $('input', { id, type: 'checkbox', role: 'switch', 'data-k': k('in'), 'aria-describedby': [help ? id + '-d' : null, note].filter(Boolean).join(' ') || null, checked: v, disabled: lock, onchange: (ev) => { setValue(f, ev.target.checked); paintSummaries(); } }),
      help ? $('span', { class: 'sd', id: id + '-d' }, help) : null);
  }
  if (f.type === 'list') return listField(f, id, label, hint, did, bad);
  if (f.secret) return secretField(f, id, label, note);
  const span = spanOf(f);
  let control;
  if (f.type === 'enum') {
    const opts = f.options.includes(v) ? f.options : [...f.options, v]; // a value the page does not know stays selectable
    const text = (o) => (M.en['o_' + idOf(f.key) + '_' + o] ? t('o_' + idOf(f.key) + '_' + o) : o);
    const change = (o) => { setValue(f, o); reform(); };
    if (f.options.length <= 2) {
      const lid = id + '-l';
      return $('div', { class: 'field s' + span, 'data-f': f.key },
        $('span', { class: 'lbl', id: lid }, label),
        $('div', { class: 'seg', role: 'group', 'aria-labelledby': lid, 'aria-describedby': did }, opts.map((o) => $('button', { type: 'button', 'aria-pressed': String(o === v), 'data-k': k('seg') + '-' + o, onclick: () => change(o) }, text(o)))),
        hint);
    }
    const select = $('select', { id, 'data-k': k('in'), 'aria-describedby': did, onchange: (ev) => change(ev.target.value) }, opts.map((o) => $('option', { value: o }, text(o))));
    select.value = v;
    control = $('span', { class: 'select block' }, select, icon('chev'));
  } else {
    const attrs = { class: 'input mono', id, type: 'text', autocomplete: 'off', spellcheck: 'false', 'data-k': k('in'), 'aria-describedby': did, 'aria-invalid': bad, 'aria-required': isRequired(f) ? 'true' : null, disabled: lock,
      oninput: (ev) => { setValue(f, ev.target.value); paintSummaries(); if (f.key === 'name') for (const p of secretPaint) p(); } };
    if (f.key === 'url') Object.assign(attrs, { placeholder: eg(EXAMPLE_URL), inputmode: 'url', onblur: (ev) => { const v = ev.target.value.trim(), e = v && urlError(v); if (e) showError(f, e); } });
    if (f.key === 'client' || f.type === 'number') attrs.inputmode = 'numeric';
    if (f.key === 'language') attrs.maxlength = '2';
    control = $('input', attrs);
    control.value = v;
  }
  return $('div', { class: 'field s' + span, 'data-f': f.key }, $('label', { for: id }, label), control, hint);
}

// Consecutive controls share one grid, consecutive switches another (two to a line).
function bodyOf(fields) {
  const out = []; let grid = null, sws = null;
  for (const f of fields) {
    const n = renderField(f);
    if (f.type === 'boolean') { grid = null; if (!sws) { sws = $('div', { class: 'switches' }); out.push(sws); } sws.append(n); }
    else { sws = null; if (!grid) { grid = $('div', { class: 'fields' }); out.push(grid); } grid.append(n); }
  }
  return out;
}

const summaryEls = {};
function summaryOf(g) {
  const val = (key) => String(valueOf(key) || '').trim();
  if (g === 'tls') {
    if (valueOf('insecureTls')) return [$('span', { class: 'chip warn' }, t('sumTlsOff'))];
    return [val('tls.cert') || val('tls.pfx') ? t('sumTlsClient') : val('tls.ca') ? t('sumTlsCa') : t('sumTlsNone')];
  }
  if (g === 'policy') {
    const list = (key) => valueOf(key) || [], on = (key) => !!valueOf(key), chip = (cls, text, ic) => $('span', { class: 'chip' + (cls ? ' ' + cls : '') }, ic ? icon(ic) : null, text);
    const pk = list('policy.allowedPackages'), out = [];
    out.push(on('policy.readOnly') ? chip('', t('readOnlyChip'), 'lock')
      : pk.length ? chip('', tf('polPackages', { list: pk.slice(0, 2).join(', ') + (pk.length > 2 ? ' +' + (pk.length - 2) : '') })) : chip('warn', t('polWritesAll'), 'warn'));
    out.push(on('policy.allowFreeSql') ? chip('warn', t('polSql')) : on('policy.allowDataPreview') ? chip('warn', t('polDataOpen')) : chip('', t('polDataClosed')));
    if (list('policy.deniedTables').length) out.push(chip('', tf('polTables', { n: list('policy.deniedTables').length })));
    if (list('policy.deniedTools').length) out.push(chip('', tf('polTools', { n: list('policy.deniedTools').length })));
    if (list('policy.allowedTransports').length) out.push(chip('', tf('polTransports', { n: list('policy.allowedTransports').length })));
    return out;
  }
  if (g === 'git') return [val('gitUser') ? tf('sumGitUser', { name: val('gitUser') }) : t('sumGitNone')];
  return [];
}
// The text beside a folded group's title describes what will be saved, so it follows every change.
function paintSummaries() { for (const g of Object.keys(summaryEls)) summaryEls[g].replaceChildren(...summaryOf(g)); }

const DOC = 'https:' + '//github.com/williansaez/abap-adt-mcp/blob/main/docs/CONFIGURATION.md#';
// The SDK is licensed by SAP and cannot be shipped: the form links to the download page (needs an S-user).
const RFC_SDK = 'https:' + '//me.sap.com/softwarecenter/search/SAP%20NW%20RFC%20SDK%207.50';
// Presets fill the policy fields; "exact" keeps what a preset means by an absent key or an explicit false.
const OWN_PKGS = ['Z*', 'Y*', '$*'];
const PRESETS = [
  { id: 'dev', name: 'presetDev', v: { 'policy.allowedPackages': OWN_PKGS, 'policy.allowedExportPackages': OWN_PKGS, 'policy.deniedTools': ['transportRelease', 'transportDelete', 'deleteObject'] } },
  { id: 'qas', name: 'presetQas', v: { 'policy.readOnly': true, 'policy.allowDataPreview': false, 'policy.allowFreeSql': false, 'policy.allowedExportPackages': OWN_PKGS, 'policy.deniedTables': ['PA*', 'HR*', 'USR*'] } },
  { id: 'prd', name: 'presetPrd', v: { 'policy.readOnly': true, 'policy.allowDataPreview': false, 'policy.allowedExportPackages': OWN_PKGS, 'policy.deniedTables': ['PA*', 'HR*', 'USR*'], 'policy.deniedTools': ['runQuery', 'tableContents'] } },
];
function applyPreset(p) {
  const d = editing.draft;
  for (const f of schema.filter((x) => x.group === 'policy')) {
    const x = p.v[f.key];
    d.v[f.key] = f.type === 'list' ? (x || []).slice() : !!x;
    d.changed.add(f.key); d.exact[f.key] = Array.isArray(x) ? x.slice() : x; delete d.errors[f.key];
  }
  doneNote = { key: 'presetApplied', vars: { name: t(p.name) } };
  paintStatus('applies');
  reform();
}
const presetsEl = () => $('div', { class: 'field' }, $('span', { class: 'lbl', id: 'preset-l' }, t('presetLabel')),
  $('div', { class: 'presets', role: 'group', 'aria-labelledby': 'preset-l' }, PRESETS.map((p) => $('button', { type: 'button', 'data-k': 'preset-' + p.id, onclick: () => applyPreset(p) }, $('b', {}, t(p.name)), $('span', {}, t(p.name + 'Text'))))));
// Policy: captioned blocks in a fixed order; a field the page does not know goes last, without a caption.
const POLICY = [['polCapWrites', ['policy.readOnly', 'policy.allowedPackages', 'policy.allowedTransports', 'policy.allowedExportPackages']],
  ['polCapData', ['policy.allowDataPreview', 'policy.allowFreeSql', 'policy.deniedTables', 'policy.allowedTables']], ['polCapTools', ['policy.deniedTools']]];
function policyBody(fields, lk) {
  // Presets are a starting point for a new system; an existing one keeps the policy it has.
  const out = lk || !editing.create ? [] : [presetsEl()], used = new Set();
  for (const [cap, keys] of POLICY) {
    const fs = keys.map((k) => fields.find((f) => f.key === k)).filter(Boolean);
    if (!fs.length) continue;
    for (const f of fs) used.add(f.key);
    out.push($('p', { class: 'cap' }, t(cap)), ...bodyOf(fs));
  }
  const rest = fields.filter((f) => !used.has(f.key));
  if (rest.length) out.push(...bodyOf(rest));
  out.push($('p', { class: 'hint' }, t('polSent')));
  return out;
}
function foldGroup(g) {
  const fields = inGroup(g), d = editing.draft;
  if (!fields.length) return null;
  const lk = groupLocked(g), gs = $('span', { class: 'gs' }); summaryEls[g] = gs;
  const docs = [...new Set(fields.map((f) => f.doc).filter(Boolean))];
  const intro = $('p', { class: 'intro' }, t('i_' + g), docs.flatMap((doc) => [' ', $('a', { class: 'learn', href: DOC + doc, target: '_blank', rel: 'noopener noreferrer' }, t('learnMore'))]));
  const note = lk ? $('p', { class: 'locked', id: 'note-' + g }, icon('lock'), $('span', {}, t('lockedGroup'))) : null;
  // On create a group starts open only when it holds a required field; until the user toggles it, a field that becomes required opens it.
  const open = d.open[g] === undefined ? editing.create && fields.some(isRequired) : d.open[g];
  return $('details', { class: 'fgroup fold', open, ontoggle: (ev) => { d.open[g] = ev.target.open; } },
    $('summary', {}, $('span', { class: 'gt' }, t('g_' + g)), lk ? icon('lock') : null, gs, icon('chev-r', 'chev')),
    $('div', { class: 'gbody' }, intro, note, g === 'policy' ? policyBody(fields, lk) : bodyOf(fields)));
}
// Connection and Sign-in are always open; what only some users need sits under "More options".
function fixedGroup(g, first) {
  const fields = [...first, ...inGroup(g)], d = editing.draft;
  const more = fields.filter((f) => MORE.includes(f.key) || !known(f.key)), main = fields.filter((f) => !more.includes(f));
  if (d.more[g] === undefined) d.more[g] = more.some((f) => f.key in d.v || getPath(editing.entry, f.key) !== undefined);
  return $('section', { class: 'fgroup' }, $('h3', {}, t('g_' + g)), bodyOf(main),
    more.length ? $('details', { class: 'more', open: d.more[g], ontoggle: (ev) => { d.more[g] = ev.target.open; } }, $('summary', {}, icon('chev-r', 'chev'), t('moreOptions')), bodyOf(more)) : null);
}
function signInGroup() {
  const g = fixedGroup('signIn', []), row = loginCacheRow();
  if (row) g.append(row);
  return g;
}
function rfcGroup() {
  const fields = inGroup('rfc');
  return valueOf('transport') === 'rfc' && fields.length ? $('section', { class: 'fgroup' }, $('h3', {}, t('g_rfc')), $('p', { class: 'intro' }, t('i_rfc'), ' ', $('a', { class: 'learn', href: RFC_SDK, target: '_blank', rel: 'noopener noreferrer' }, t('rfcSdk'))), bodyOf(fields)) : null;
}

// The saved browser sign-in of a system that exists: its folder, and a way to start over (signed in as the wrong user).
function loginCacheRow() {
  const ed = editing, s = ed.create ? null : state.systems.find((x) => x.name === ed.name);
  if (!s || !s.loginDir || valueOf('authType') !== 'sso') return null;
  const lc = ed.lc || (ed.lc = {});
  const act = (k, key, method, path, after) => $('button', { class: 'btn', type: 'button', 'data-k': k, disabled: !s.loginSaved || lc.busy, onclick: async () => {
    lc.busy = true; lc.err = null; lc.done = false; reform();
    try { await api(method, '/api/systems/' + encodeURIComponent(s.name) + path); after(); }
    catch (e) { if (e.status !== 401) lc.err = e.message; }
    lc.busy = false; reform();
  } }, t(key));
  const text = lc.err ? lc.err : lc.done ? t('lcCleared') : s.loginSaved ? tf('lcWhere', { dir: home(s.loginDir) }) : t('lcNone');
  return $('div', { class: 'frrow logincache', 'data-f': 'login-cache' }, $('span', { class: 'st' }, t('lcTitle')),
    act('lc-open', 'lcOpen', 'POST', '/login/open', () => {}),
    act('lc-clear', 'lcClear', 'DELETE', '/login', () => { s.loginSaved = false; lc.done = true; }),
    $('p', { class: 'sd' + (lc.err ? ' bad' : ''), role: lc.err ? 'alert' : 'status' }, text));
}

// Builds the form again from the draft (a choice changed what is shown) and keeps the focus.
function reform() {
  const old = document.getElementById('form');
  if (!old) return;
  const active = document.activeElement, k = active && active.dataset ? active.dataset.k : null;
  const fresh = buildForm(), top = old.querySelector('.fbody').scrollTop;
  old.replaceWith(fresh);
  fresh.querySelector('.fbody').scrollTop = top; // the body is what scrolls: a rebuild keeps its place
  if (k) { const el = fresh.querySelector('[data-k="' + k + '"]'); if (el) el.focus({ preventScroll: true }); }
}

function paintSave() {
  const ed = editing, ui = ed && ed.ui;
  if (!ui) return;
  ui.save.setAttribute('aria-disabled', ed.busy ? 'true' : 'false');
  ui.save.replaceChildren(...(ed.busy ? [icon('spin', 'lamp busy')] : []), t('save'));
  ui.slot.replaceChildren();
  ui.slot.hidden = !ed.error;
  if (!ed.error) return;
  ui.slot.append(icon('fail'), $('span', { class: 'txt' }, ed.error.key ? t(ed.error.key) : ed.error.text));
  if (ed.error.reload) ui.slot.append($('button', { class: 'btn small', type: 'button', onclick: load }, t('reload')));
}

// Draft changes: a changed field, or a name other than the one the form opened with.
const dirty = () => editing.draft.changed.size > 0 || editing.draft.name !== editing.name;
// Escape, Cancel and the close button never drop a typed draft without asking (the question sits above the buttons).
function closeForm(fromKey) {
  const ed = editing;
  if (ed.asking) { if (fromKey) { ed.asking = false; paintAsk(); ed.ui.cancel.focus(); } else ed.ui.keep.focus(); return; } // Escape takes the question back
  if (!dirty()) { cancelForm(); return; }
  ed.asking = true; paintAsk();
  ed.ui.keep.focus();
}
function paintAsk() {
  const ed = editing, ui = ed.ui;
  ui.ask.replaceChildren();
  ui.ask.hidden = !ed.asking;
  if (!ed.asking) return;
  ui.keep = $('button', { class: 'btn', type: 'button', 'data-k': 'keep-editing', onclick: () => closeForm(true) }, t('keepEditing'));
  ui.ask.setAttribute('aria-label', t('discardAsk'));
  ui.ask.append($('p', {}, t('discardAsk'), $('span', {}, t('discardNote'))), ui.keep, $('button', { class: 'btn danger solid', type: 'button', 'data-k': 'discard-go', onclick: cancelForm }, t('discard')));
}

function cancelForm() {
  const ed = editing;
  editing = null;
  render();
  const i = ed.create ? -1 : state.systems.findIndex((s) => s.name === ed.name);
  const back = main.querySelector('[data-k="' + (i < 0 ? 'add' : 'edit-' + i) + '"]');
  if (back) back.focus();
}

function buildForm() {
  const ed = editing, d = ed.draft;
  for (const g of Object.keys(summaryEls)) delete summaryEls[g];
  secretPaint.length = 0; pickerPaint.length = 0;
  for (const k of Object.keys(listCtl)) delete listCtl[k];
  const slot = $('div', { class: 'banner fail', role: 'alert', hidden: true });
  const save = $('button', { class: 'btn primary', type: 'submit', 'data-k': 'save' }, t('save'));
  const cancel = $('button', { class: 'btn', type: 'button', 'data-k': 'cancel-form', onclick: () => closeForm(false) }, t('cancel'));
  const ask = $('div', { class: 'confirm', role: 'group', hidden: true });
  ed.ui = { save, slot, ask, cancel };
  const form = $('form', { class: 'form', id: 'form', novalidate: true,
    onsubmit: (ev) => { ev.preventDefault(); saveForm(); },
    onkeydown: (ev) => { if (ev.key === 'Escape' && !ev.defaultPrevented) { ev.preventDefault(); closeForm(true); } } },
    $('div', { class: 'fhead' },
      $('h2', { tabindex: '-1', 'data-k': 'title', id: 'form-title' }, ed.create ? t('formAdd') : tf('formEdit', { name: ed.name })),
      $('button', { class: 'btn ghost', type: 'button', 'data-k': 'close-form', 'aria-label': t('close'), onclick: () => closeForm(false) }, icon('x'))),
    $('div', { class: 'fbody' }, fixedGroup('connection', [NAME]), signInGroup(), foldGroup('tls'), rfcGroup(), foldGroup('policy'), foldGroup('git')),
    $('div', { class: 'ffoot' }, slot, ask, $('div', { class: 'acts' }, $('span', { class: 'hint legend' }, t('requiredLegend')), cancel, save)));
  paintSummaries();
  paintSave();
  paintAsk();
  // The slide-in plays once, when the form opens; a rebuild must not replay it.
  if (!ed.fresh) {
    form.style.animation = 'none';
    for (const b of form.querySelectorAll('details[open] > .gbody')) b.style.animation = 'none';
  }
  ed.fresh = false;
  return form;
}

// A new system starts read-only: writing is a choice made in the form. In a console opened by the agent the server sets it.
const newEntry = () => (state.policyEditable ? { policy: { readOnly: true } } : {});

function openForm(i) {
  if (!schema || !state) return; // Add and Edit open nothing until the fields are known
  const s = i >= 0 ? state.systems[i] : null;
  confirming = null; notice = null;
  editing = { name: s ? s.name : '', create: !s, entry: s ? JSON.parse(JSON.stringify(s.entry || {})) : newEntry(), draft: { name: s ? s.name : '', v: {}, changed: new Set(), open: {}, more: {}, errors: {}, replace: {}, exact: {} }, fresh: true };
  clearDone();
  render();
  const first = main.querySelector('[data-k="in-name"]:not(:disabled)') || main.querySelector('[data-k="title"]');
  if (first) first.focus();
}

// Only what the user changed is rewritten; everything else goes back as it arrived.
function buildEntry() {
  const ed = editing, d = ed.draft, e = JSON.parse(JSON.stringify(ed.entry));
  const parents = new Set();
  for (const f of schema) {
    if (!d.changed.has(f.key) || !visible(f) || locked(f)) continue; // a hidden field is left as the file has it
    const v = d.v[f.key];
    if (f.key.includes('.')) parents.add(f.key.split('.')[0]);
    if (f.key in d.exact) { if (d.exact[f.key] === undefined) delPath(e, f.key); else setPath(e, f.key, d.exact[f.key]); }
    else if (f.type === 'list') { if (v.length) setPath(e, f.key, v); else delPath(e, f.key); }
    else if (f.type === 'boolean') { if (v) setPath(e, f.key, true); else if (getPath(e, f.key) !== undefined) setPath(e, f.key, false); else delPath(e, f.key); }
    else if (f.type === 'enum') { setPath(e, f.key, v); if (f.key === 'authType') delete e.auth; }
    else { const s = String(v).trim(); if (!s) delPath(e, f.key); else setPath(e, f.key, f.type === 'number' ? Number(s) : s); }
  }
  if (ed.create && e.authType === undefined) e.authType = valueOf('authType');
  for (const p of parents) if (e[p] && typeof e[p] === 'object' && !Object.keys(e[p]).length) delete e[p];
  return e;
}

// Opens the group (and "More options") that holds a field, so an error is never hidden.
function reveal(f) {
  const d = editing.draft;
  if (['tls', 'policy', 'git'].includes(f.group)) d.open[f.group] = true;
  else if (MORE.includes(f.key) || !known(f.key)) d.more[f.group] = true;
}
// Rebuilds the form with the errors in place and puts focus on the first marked field.
function showErrors() {
  reform();
  const bad = document.querySelector('#form [aria-invalid="true"]');
  if (bad) bad.focus();
}

// Client-side checks of section 5.4.8, for the fields that are rendered. Returns true when the form may be sent.
function validate() {
  const ed = editing, d = ed.draft, errs = {}, had = Object.keys(d.errors).length;
  const RANGE = { 'sso2.timeoutMs': [1000, 300000] };
  const PATTERN_ERR = { client: 'errClient', language: 'errLanguage', 'rfc.sysnr': 'errSysnr' };
  for (const f of [NAME, ...schema]) {
    if (!visible(f) || isLocked(f) || f.type === 'boolean' || f.type === 'enum' || f.type === 'list') continue;
    const v = String(curValue(f)).trim(), bad = (key, vars, ex) => { errs[f.key] = { key, vars, ex }; };
    if (f.key === 'name') {
      if (!v) bad('errRequired');
      else if (!NAME_RE.test(v)) bad('errName');
      else if (state.systems.some((s) => s.name.toLowerCase() === v.toLowerCase() && (ed.create || s.name !== ed.name))) bad('errNameTaken');
      continue;
    }
    if (!v) { if (isRequired(f)) bad('errRequired'); continue; }
    if (f.secret) { if (v !== '***' && !REF_RE.test(v) && !KC_RE.test(v) && !hasStore()) bad('errSecret', { ref: refFor(f) }); continue; }
    if (f.key === 'url') { const e = urlError(v); if (e) bad(e.key, null, e.ex); continue; }
    if (f.type === 'number') {
      const r = RANGE[f.key] || [0, Number.MAX_SAFE_INTEGER], n = Number(v);
      if (!/^[0-9]+$/.test(v) || n < r[0] || n > r[1]) bad('errNumber', { min: r[0], max: r[1] });
      continue;
    }
    if (f.pattern && !new RegExp(f.pattern).test(v)) bad(PATTERN_ERR[f.key] || 'errPattern');
  }
  d.errors = errs;
  const keys = Object.keys(errs);
  for (const key of keys) reveal(key === 'name' ? NAME : schema.find((f) => f.key === key));
  if (keys.length) showErrors(); else if (had) reform();
  return !keys.length;
}

// A server sentence goes under the field it names (section 5.4.8); otherwise it stays in the save error slot.
function placeServerError(e) {
  const ed = editing, msg = e.message, fields = [NAME, ...schema].filter((f) => visible(f) && f.type !== 'boolean');
  let hit = null, text = msg;
  const i = msg.indexOf(': ');
  if (i > 0) { const head = msg.slice(0, i); hit = fields.find((f) => f.key === head || (head === 'Name' && f.key === 'name')) || null; if (hit) text = msg.slice(i + 2); }
  if (!hit) { const pieces = msg.split(new RegExp('[^A-Za-z0-9._]+')); hit = schema.find((f) => fields.includes(f) && pieces.includes(f.key)) || null; }
  // The "already points to this system" refusal is about the address, though the sentence never says "url".
  if (!hit && e.status === 403 && msg.includes('already points to this system')) hit = fields.find((f) => f.key === 'url') || null;
  if (!hit) { ed.error = { text: msg }; paintSave(); return; }
  ed.draft.errors = { [hit.key]: { text } };
  ed.error = { key: 'errSeeField' };
  reveal(hit);
  showErrors();
}

async function saveForm() {
  const ed = editing;
  if (!ed || ed.busy) return; // aria-disabled keeps focus on the button, so the click is ignored here
  if (!validate()) return;
  const name = ed.draft.name.trim();
  ed.busy = true; ed.error = null; clearDone(); paintStatus('applies'); paintSave();
  try {
    state = await api('PUT', '/api/systems/' + encodeURIComponent(name), { version: state.version, entry: buildEntry(), create: ed.create, renameFrom: ed.create ? undefined : ed.name });
    delete results[name]; delete results[ed.name]; // a saved or renamed system has not been tested yet
    editing = null; notice = null; saved = name; doneNote = { key: 'savedNote', vars: { name } };
    render();
    const edit = main.querySelector('[data-k="edit-' + state.systems.findIndex((s) => s.name === name) + '"]');
    if (edit) edit.focus();
  } catch (e) {
    ed.busy = false;
    const other = otherSystem(e, name, ed.name);
    if (e.status === 401) paintSave();
    else if (other) { notice = { kind: 'fail', key: 'errOtherSystem', vars: { name: other }, detail: e.message, open: other }; window.scrollTo(0, 0); render(); }
    else if (e.status === 409) { ed.error = { key: 'conflict', reload: true }; paintSave(); }
    else placeServerError(e);
  }
}

// ---- Import from SAP Logon (section 6) --------------------------------------
let imp = null; // null | { loading } | { error } | the model: { files, rows, q, filter, bulk, fix, running, done }
let iu = null; // the nodes of the open import screen, updated in place
const urlKey = (u) => String(u || '').trim().toLowerCase();
const CLIENT_RE = new RegExp('^[0-9]{3}$');
const impLocked = (r) => r.added || r.result === 'pending' || r.result === 'saving' || r.result === 'ok';

function impModel(data) {
  const rows = data.proposals.map((p) => {
    const url = (p.entry && p.entry.url) || '';
    return { description: p.description || '', systemId: p.systemId || '', notes: p.notes || [], needsUrl: !!p.needsUrl, purl: url, name: p.name, url, client: '', added: false, sel: false, err: {}, result: null, message: '' };
  });
  rows.sort((a, b) => (a.description || a.systemId).localeCompare(b.description || b.systemId, lang, { sensitivity: 'base' }));
  rows.forEach((r, i) => { r.id = 'ir' + i; });
  return { files: data.files, rows, q: '', filter: 'new', bulk: '', fix: false, running: false, done: null };
}
// The file may have changed since the model was built: a row is "added" when its proposed address is in the file now.
function impSync() {
  const have = new Set(state.systems.map((s) => urlKey(s.entry && s.entry.url)));
  for (const r of imp.rows) { r.added = r.result === 'ok' || (!!r.purl && have.has(urlKey(r.purl))); if (r.added && !imp.running) r.sel = false; }
}
async function fetchImport(refocus) {
  try { imp = impModel(await api('GET', '/api/saplogon')); }
  catch (e) { if (e.status === 401) return; imp = { error: e.message }; }
  render();
  if (refocus || document.activeElement === document.body) { const h1 = main.querySelector('h1'); if (h1) h1.focus(); }
}
function reread() { imp = { loading: true }; render(); fetchImport(true); }

function impShown() {
  const q = imp.q.trim().toLowerCase();
  return imp.rows.filter((r) => (imp.filter === 'all' || (imp.filter === 'sel' ? r.sel : !r.added)) && (!q || [r.description, r.systemId, r.name, r.url].some((x) => x.toLowerCase().includes(q))));
}
function impStatus() {
  const sel = imp.rows.filter((r) => r.sel), missing = sel.filter((r) => !r.url.trim()).length;
  if (imp.running) return { text: tf('importRunning', { n: imp.n, m: imp.m }) };
  if (imp.fix) return { text: t('importFix') };
  if (!sel.length) return { text: t('importIdle') };
  return { text: tf('importSummary', { n: sel.length }) + (missing ? ' ' + tf('importMissing', { n: missing }) : '') };
}
// Counts, select-all, bulk button, Import button and status bar: everything that follows the selection.
function paintImp() {
  if (!iu || !imp || !imp.rows) return;
  const sel = imp.rows.filter((r) => r.sel);
  iu.go.textContent = tf('importGo', { n: sel.length });
  iu.go.setAttribute('aria-disabled', String(!sel.length || imp.running));
  if (iu.seg) paintTools(sel);
  paintStatus(impStatus());
}
function paintTools(sel) {
  const shown = impShown(), free = shown.filter((r) => !impLocked(r));
  iu.counts.new.textContent = String(imp.rows.filter((r) => !r.added).length);
  iu.counts.sel.textContent = String(sel.length);
  iu.counts.all.textContent = String(imp.rows.length);
  for (const b of iu.seg.children) b.setAttribute('aria-pressed', String(b.dataset.k === 'imp-f-' + imp.filter));
  if (iu.all) {
    iu.allText.textContent = tf('importSelectShown', { n: free.length });
    const on = free.filter((r) => r.sel).length;
    iu.all.checked = free.length > 0 && on === free.length;
    iu.all.indeterminate = on > 0 && on < free.length;
    iu.all.disabled = !free.length;
  }
  if (iu.setBtn) iu.setBtn.disabled = !sel.length || !(imp.bulk === '' || CLIENT_RE.test(imp.bulk));
  if (iu.setBtn) iu.setBtn.textContent = tf('importBulkSet', { n: sel.length });
}
function paintImpList() {
  const shown = impShown(), q = imp.q.trim();
  iu.list.replaceChildren(...shown.map(impRow));
  const none = shown.length ? null : q
    ? [$('p', {}, tf('importNoMatch', { q })), $('button', { class: 'btn small', type: 'button', 'data-k': 'imp-clear', onclick: () => { imp.q = ''; iu.search.value = ''; paintImpList(); iu.search.focus(); } }, t('importClearSearch'))]
    : [$('p', {}, t(imp.filter === 'sel' ? 'importNoneSelected' : 'importNoneNew'))];
  iu.none.replaceChildren(...(none || []));
  iu.none.hidden = !none;
  paintImp();
}

// A row in the run shows what it is saved as: the final name and address.
const impBusy = (r) => r.result === 'pending' || r.result === 'saving' || r.result === 'ok';
const impMeta = (r) => $('div', { class: 'meta' },
  $('span', { class: 'mono', translate: 'no' }, impBusy(r) ? r.name.trim() : r.systemId),
  impBusy(r) ? $('span', { class: 'url', translate: 'no' }, r.url.trim()) : r.sel ? null : $('span', { class: 'url', translate: 'no' }, r.url),
  r.notes.includes('saprouter') ? $('span', { class: 'chip' }, t('importRouter')) : null,
  !impBusy(r) && r.needsUrl && !r.url.trim() ? $('span', { class: 'chip warn' }, t('importNoUrl')) : null,
  r.added && r.result !== 'ok' ? $('span', { class: 'chip' }, t('importAdded')) : null);
const impErrEl = (id, err) => $('p', { class: 'err', id }, icon('fail'), $('span', {}, tf(err.key, err.vars), err.ex ? [' ', $('span', { class: 'mono', translate: 'no' }, err.ex)] : null));

function impField(r, key, label, attrs, hint) {
  const id = r.id + key, err = r.err[key];
  const input = $('input', Object.assign({ class: 'input mono', id, type: 'text', autocomplete: 'off', spellcheck: 'false', 'data-k': 'imp-' + key + '-' + r.id,
    'aria-invalid': err ? 'true' : null, 'aria-describedby': [hint ? id + 'h' : null, err ? id + 'e' : null].filter(Boolean).join(' ') || null,
    oninput: (ev) => impEdited(r, key, ev.target) }, attrs));
  input.value = r[key];
  return $('div', { class: 'field' }, $('label', { for: id }, label), input, hint ? $('p', { class: 'hint', id: id + 'h' }, hint) : null, err ? impErrEl(id + 'e', err) : null);
}
// Typing writes into the model and clears that field's error; the list is never rebuilt.
function impEdited(r, key, input) {
  r[key] = input.value;
  if (r.err[key]) {
    delete r.err[key];
    input.removeAttribute('aria-invalid');
    const e = document.getElementById(r.id + key + 'e');
    if (e) e.remove();
    if (key === 'url' && r.notes.includes('saprouter')) input.setAttribute('aria-describedby', r.id + key + 'h'); else input.removeAttribute('aria-describedby');
  }
  if (key === 'url') { const m = impMeta(r); r.metaEl.replaceWith(m); r.metaEl = m; }
  imp.fix = false;
  paintImp();
}
function impRow(r, pop) {
  const id = r.id, edit = r.sel && !impLocked(r), st = r.result, p = pop ? ' pop' : '';
  r.metaEl = impMeta(r);
  const state = st === 'pending' ? $('span', { class: 'state' }, icon('idle', 'lamp idle'), t('importWaiting'))
    : st === 'saving' ? $('span', { class: 'state' }, icon('spin', 'lamp busy'), t('importSaving'))
    : st === 'ok' ? $('span', { class: 'state' }, icon('ok', 'lamp ok' + p), t('importOk'))
    : st === 'fail' ? $('span', { class: 'state t-fail' }, icon('fail', 'lamp fail' + p), t('importFail')) : null;
  r.li = $('li', { class: 'irow' + (r.added && st !== 'ok' ? ' added' : '') },
    $('input', { class: 'pick', type: 'checkbox', id, 'data-k': 'imp-pick-' + id, checked: r.sel || st === 'ok', disabled: impLocked(r), 'aria-describedby': st === 'fail' ? id + 'x' : null, onchange: (ev) => impToggle(r, ev.target.checked) }),
    $('div', { class: 'body' }, $('label', { class: 'desc', for: id }, r.description || r.systemId), r.metaEl),
    state,
    edit ? $('div', { class: 'edit' },
      impField(r, 'name', t('name'), { spellcheck: 'false' }),
      impField(r, 'url', t('f_url'), { placeholder: eg(EXAMPLE_URL), inputmode: 'url' }, r.notes.includes('saprouter') ? t('importRouterHint') : null),
      impField(r, 'client', t('f_client'), { inputmode: 'numeric', maxlength: '3' })) : null,
    st === 'fail' ? $('p', { class: 'err rowerr', id: id + 'x' }, icon('fail'), $('span', {}, r.message)) : null);
  return r.li;
}
// A checkbox re-renders its own row, then the counts follow.
function impToggle(r, on) {
  r.sel = on; imp.fix = false;
  const old = r.li, had = old.contains(document.activeElement);
  old.replaceWith(impRow(r));
  if (had) r.li.querySelector('.pick').focus();
  paintImp();
}
function impSelectShown(on) {
  for (const r of impShown()) if (!impLocked(r)) r.sel = on;
  imp.fix = false;
  paintImpList();
}
function impSetClient() {
  if (iu.setBtn.disabled) return;
  for (const r of imp.rows) if (r.sel && !impLocked(r)) { r.client = imp.bulk; delete r.err.client; }
  paintImpList();
}

// Pressing Import checks every selected row; nothing is sent while a field is wrong.
function impValidate() {
  const taken = new Set(state.systems.map((s) => s.name.toLowerCase())), seen = new Set(), bad = [];
  for (const r of imp.rows) {
    if (!r.sel || impLocked(r)) continue;
    const err = {}, name = r.name.trim(), url = r.url.trim(), client = r.client.trim();
    if (!name) err.name = { key: 'errRequired' };
    else if (!NAME_RE.test(name)) err.name = { key: 'errName' };
    else if (taken.has(name.toLowerCase()) || seen.has(name.toLowerCase())) err.name = { key: 'errNameTaken' };
    seen.add(name.toLowerCase());
    if (!url && r.needsUrl) err.url = { key: 'importNoUrlHint' };
    else if (!url) err.url = { key: 'errUrl', ex: EXAMPLE_URL };
    else { const e = urlError(url); if (e) err.url = e; }
    if (client && !CLIENT_RE.test(client)) err.client = { key: 'errClient' };
    r.err = err;
    if (Object.keys(err).length) bad.push(r);
  }
  if (!bad.length) return true;
  imp.fix = true; imp.filter = 'sel';
  if (imp.q && bad.some((r) => !impShown().includes(r))) { imp.q = ''; if (iu.search) iu.search.value = ''; } // a search must not hide the field to fix
  paintImpList();
  const first = iu.list.querySelector('[aria-invalid="true"]');
  if (first) first.focus();
  return false;
}
function impGo() {
  if (iu.go.getAttribute('aria-disabled') === 'true') return; // aria-disabled keeps focus on the button, so the click is ignored here
  if (!impValidate()) return;
  impRun();
}

// Section 6.6: one PUT at a time, the version taken from each answer.
function impPaint(r, pop) {
  if (r.li && r.li.isConnected) r.li.replaceWith(impRow(r, pop));
  if (iu && iu.progress) { iu.progress.value = imp.n - (r.result === 'saving' ? 1 : 0); paintStatus(impStatus()); }
}
// 'ok', 'fail', 'auth' (stop, token screen) or 'net' (stop, the console is gone).
async function impSave(r) {
  const name = r.name.trim(), entry = { url: r.url.trim(), authType: 'sso', ...newEntry() };
  if (r.client.trim()) entry.client = r.client.trim();
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      state = await api('PUT', '/api/systems/' + encodeURIComponent(name), { version: state.version, entry, create: true });
      r.result = 'ok';
      return 'ok';
    } catch (e) {
      if (e.status === 401) return 'auth';
      if (e.status === undefined) { r.result = 'fail'; r.message = e.message; return 'net'; }
      if (e.status === 409) {
        // Taken name or stale version: read the file again to tell which.
        try { state = await api('GET', '/api/state'); } catch (e2) { if (e2.status === 401) return 'auth'; r.result = 'fail'; r.message = e2.message; return e2.status === undefined ? 'net' : 'fail'; }
        if (attempt === 0 && !state.systems.some((s) => s.name === name)) continue; // the file changed outside: once more with the new version
      }
      const other = otherSystem(e, name);
      r.result = 'fail';
      r.message = other ? tf('importOtherSystem', { name: other }) : e.message; // never blame the row for another system's entry
      return 'fail';
    }
  }
}
async function impRun() {
  const rows = imp.rows.filter((r) => r.sel && !impLocked(r));
  Object.assign(imp, { running: true, done: null, fix: false, filter: 'sel', q: '', n: 0, m: rows.length });
  for (const r of rows) { r.result = 'pending'; r.message = ''; r.err = {}; }
  render(); // the tools give way to the rows' states and the progress bar
  let stop = null;
  for (const r of rows) {
    if (stop) { r.result = 'fail'; r.message = stop; impPaint(r); continue; }
    imp.n++;
    r.result = 'saving';
    impPaint(r);
    const out = await impSave(r);
    if (out === 'auth') { imp.running = false; for (const x of rows) if (x.result === 'pending' || x.result === 'saving') x.result = null; return; } // the token screen is already up
    if (out === 'net') stop = r.message;
    impPaint(r, true);
  }
  const names = rows.filter((r) => r.result === 'ok').map((r) => r.name.trim());
  for (const r of rows) if (r.result === 'ok') r.sel = false;
  Object.assign(imp, { running: false, done: { n: names.length, m: rows.length, names }, filter: names.length === rows.length ? 'new' : 'sel' });
  render();
  const txt = main.querySelector('.banner .txt');
  if (route().name === 'import' && txt) txt.focus();
}
// Test connection on each imported system, four at a time, on the Systems screen.
async function impTestImported(names) {
  location.hash = '#/systems';
  render();
  const queue = names.slice();
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => { while (queue.length) await runTest(queue.shift()); }));
}

// Opens the add form in the Systems screen the user is sent to.
function addByHandFromImport(ev) {
  ev.preventDefault();
  location.hash = '#/systems';
  openForm(-1);
}
const impFileLine = () => $('p', { class: 'fileline' }, $('span', {}, t('importReadFrom')), $('span', { class: 'path', translate: 'no' }, imp.files[0]), imp.files.length > 1 ? $('span', {}, tf('importMoreFiles', { n: imp.files.length - 1 })) : null);
function impEmpty(page, titleKey, textKey, withPath) {
  const ua = navigator.userAgent;
  const path = ua.includes('Windows') ? t('logonPathWin') : ua.includes('Mac') ? t('logonPathMac') : t('logonPathLinux');
  page.append(head(t('importTitle')), ...(imp.files.length ? [impFileLine()] : []), $('div', { class: 'card dashed' }, $('div', { class: 'empty' },
    $('h2', {}, t(titleKey)), $('p', {}, t(textKey)), withPath ? $('p', { class: 'path', translate: 'no' }, path) : null,
    $('div', { class: 'acts' },
      $('a', { class: 'btn primary', href: '#/systems', onclick: addByHandFromImport }, t('addByHand')),
      button('', 'look', t('importLookAgain'), null, reread, icon('refresh'))))));
  return 'importIdle';
}
function importScreen(page) {
  if (!state) { page.append(head(t('importTitle'))); return 'importIdle'; }
  if (state.source === 'env') { page.append(bannerEl('', t('envSource')), head(t('importTitle'))); return 'importIdle'; }
  if (!imp) { imp = { loading: true }; fetchImport(); }
  if (imp.loading) {
    page.append(head(t('importTitle')), $('div', { class: 'card' }, $('div', { class: 'loading', role: 'status' }, icon('spin', 'lamp busy'), t('importLoading'))));
    return 'importIdle';
  }
  if (imp.error) { page.append(bannerEl('fail', imp.error, null, $('button', { class: 'btn small', type: 'button', onclick: reread }, t('retry'))), head(t('importTitle'))); return 'importIdle'; }
  if (!imp.files.length) return impEmpty(page, 'importNoFileTitle', 'importNoFile', true);
  if (!imp.rows.length) return impEmpty(page, 'importNoSystemsTitle', 'importNoSystems', false);
  impSync();
  if (imp.done) {
    const d = imp.done, all = d.n === d.m;
    const b = bannerEl(all ? 'ok' : 'warn', tf(all ? 'importDoneAll' : 'importDoneSome', { n: d.n, m: d.m }), null,
      d.names.length ? $('button', { class: 'btn small', type: 'button', onclick: () => impTestImported(d.names) }, tf('importTest', { n: d.names.length })) : null);
    b.querySelector('.txt').setAttribute('tabindex', '-1');
    page.append(b);
  }
  const list = $('ul'), none = $('div', { class: 'empty' }), ran = imp.running || imp.done;
  iu = { list, none };
  iu.go = $('button', { class: 'btn primary', type: 'button', 'data-k': 'imp-go', onclick: impGo });
  let tools = null; // while the import runs there is nothing to choose: the rows show their states
  if (!imp.running) {
    const search = $('input', { class: 'input', type: 'search', placeholder: t('importSearchPh'), autocomplete: 'off', spellcheck: 'false', 'data-k': 'imp-q', oninput: (ev) => { imp.q = ev.target.value; paintImpList(); } });
    search.value = imp.q;
    const counts = {}, seg = $('div', { class: 'seg', role: 'group', 'aria-label': t('importShow') });
    for (const [k, label] of [['new', 'importNew'], ['sel', 'importSelected'], ['all', 'importAll']]) {
      counts[k] = $('span', { class: 'n' });
      seg.append($('button', { type: 'button', 'aria-pressed': 'false', 'data-k': 'imp-f-' + k, onclick: () => { imp.filter = k; paintImpList(); } }, t(label), counts[k]));
    }
    Object.assign(iu, { search, counts, seg });
    tools = $('div', { class: 'tools' }, $('div', { class: 'toolrow' }, $('label', { class: 'search' }, $('span', { class: 'sr' }, t('importSearch')), icon('search'), search), seg));
    if (!(imp.done && imp.rows.some((r) => r.result === 'fail'))) { // the result of a partial run shows only the failed rows, as the mockup does
      const all = $('input', { type: 'checkbox', id: 'imp-all', 'data-k': 'imp-all', onchange: (ev) => impSelectShown(ev.target.checked) }), allText = $('span');
      const bulk = $('input', { class: 'input mono num', id: 'imp-client', type: 'text', inputmode: 'numeric', maxlength: '3', autocomplete: 'off', placeholder: eg('100'), 'data-k': 'imp-client', oninput: (ev) => { imp.bulk = ev.target.value; paintImp(); } });
      bulk.value = imp.bulk;
      const setBtn = $('button', { class: 'btn small', type: 'button', 'data-k': 'imp-set', onclick: impSetClient });
      Object.assign(iu, { all, allText, setBtn });
      tools.append($('div', { class: 'bulk' }, $('label', { class: 'check' }, all, allText), $('label', { for: 'imp-client' }, t('importBulkClient')), bulk, setBtn));
    }
  }
  page.append(head(t('importTitle')), ...(ran ? [] : [$('p', { class: 'sub' }, t('importSub'))]),
    impFileLine(),
    $('div', { class: 'card' }, tools, list, none));
  if (imp.running) {
    iu.progress = $('progress', { max: String(imp.m), value: String(Math.max(0, imp.n - 1)), 'aria-label': t('importProgress') });
    footExtra = [iu.progress, iu.go];
  } else footExtra = [$('a', { class: 'btn', href: '#/systems', 'data-k': 'imp-cancel', onclick: () => { imp = null; } }, t(imp.done ? 'importBack' : 'cancel')), iu.go];
  paintImpList();
  return impStatus();
}

// ---- Logs (section 7) ---------------------------------------------------------
const NBSP = String.fromCharCode(160), NL = String.fromCharCode(10), SLASH = String.fromCharCode(92);
const PERIODS = { hour: 3600000, day: 86400000, week: 604800000, ever: 0 };
const LIMITS = [200, 500, 1000, 2000, 5000];
// One record per log kind, kept while the page is open: filters, rows, open details.
const newLog = () => ({ f: { problems: true, dest: '', period: 'day', q: '' }, limit: 200, page: null, loading: false, err: null, updatedAt: null, open: new Set(), seq: 0, focusRow: null });
const L = { audit: newLog(), trace: newLog() };
let lu = null; // the nodes of the open Logs screen, updated in place
let lgExport = false, lgClearAsk = false, lgBusy = false, lgTimer = null, trBusy = false;

const fmtNum = (n, d) => new Intl.NumberFormat(lang, { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }).format(n);
function fmtTime(ts) {
  const d = typeof ts === 'string' || typeof ts === 'number' ? new Date(ts) : null;
  return !d || isNaN(d) ? String(ts == null ? '' : ts) : new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d);
}
const fmtClock = (d) => new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d);
function durEl(ms) {
  if (typeof ms !== 'number' || !isFinite(ms)) return $('small', {}, '-');
  const s = Math.round(ms) >= 1000, d = s ? (ms >= 10000 ? 1 : 2) : 0;
  return [fmtNum(s ? ms / 1000 : Math.round(ms), d) + NBSP, $('small', {}, s ? 's' : 'ms')];
}
const fmtSize = (b) => (b < 1024 ? fmtNum(b) + NBSP + 'B' : b < 1048576 ? fmtNum(Math.round(b / 1024)) + NBSP + 'KB' : fmtNum(b / 1048576, 1) + NBSP + 'MB');

// The query shared by the list and the export (the list adds limit).
function lgQuery(kind, withLimit) {
  const lg = L[kind], f = lg.f, q = new URLSearchParams({ kind });
  if (f.dest) q.set('destination', f.dest);
  if (f.q.trim()) q.set('tool', f.q.trim());
  if (f.problems) q.set('problems', '1');
  if (PERIODS[f.period]) q.set('since', new Date(Date.now() - PERIODS[f.period]).toISOString());
  if (withLimit) q.set('limit', String(lg.limit));
  return q.toString();
}
async function lgFetch(kind) {
  const lg = L[kind], seq = ++lg.seq;
  lg.loading = true; lg.err = null;
  paintLog(kind);
  let page;
  try { page = await api('GET', '/api/logs?' + lgQuery(kind, true)); }
  catch (e) {
    if (seq !== lg.seq) return;
    lg.loading = false;
    if (e.status !== 401) lg.err = { text: e.message, retry: true };
    paintLog(kind);
    return;
  }
  if (seq !== lg.seq) return; // a newer request is on its way
  Object.assign(lg, { loading: false, page, updatedAt: new Date(), open: new Set() });
  paintLog(kind);
}
const lgChange = (kind) => { L[kind].limit = 200; lgFetch(kind); };

// How an entry looks: [lamp colour, icon, result text, muted].
const auditLook = (o) => (o === 'ok' ? ['quiet', 'check', t('outOk'), true] : o === 'error' ? ['fail', 'fail', t('outError')] : o === 'denied' ? ['warn', 'lock', t('outDenied')]
  : o === 'unavailable' ? ['warn', 'warn', t('outUnavailable')] : ['idle', 'idle', String(o == null ? '' : o)]);
function traceLook(e) {
  const s = e.status == null || e.status === '' ? NaN : Number(e.status);
  return isNaN(s) ? ['fail', 'fail', t('outNoAnswer')] : s < 400 ? ['quiet', 'check', String(s), true] : s < 500 ? ['warn', 'warn', String(s)] : ['fail', 'fail', String(s)];
}
function detEl(kind, e) {
  const rows = [], add = (k, v, cls) => rows.push($('dt', {}, t(k)), $('dd', { class: cls }, v));
  const pre = (v) => $('pre', { tabindex: '0', translate: 'no' }, v);
  const hdrs = (h) => (h && typeof h === 'object' ? Object.keys(h).map((k) => k + ': ' + h[k]).join(NL) : '');
  const has = (v) => v != null && v !== '';
  if (kind === 'audit') {
    if (has(e.message)) add('detMessage', String(e.message));
    if (has(e.errorKind)) add('detErrorKind', String(e.errorKind), 'mono');
    if (has(e.gate)) add('detGate', String(e.gate), 'mono');
    if (e.retried !== undefined) add('detRetried', t(e.retried ? 'yes' : 'no'));
    if (e.args !== undefined) add('detArgs', pre(JSON.stringify(e.args, null, 2)));
  } else {
    if (has(e.method) || has(e.uri)) add('colRequest', [e.method, e.uri].filter(has).join(' '), 'mono');
    if (has(e.error)) add('outError', String(e.error));
    if (hdrs(e.requestHeaders)) add('detReqHeaders', pre(hdrs(e.requestHeaders)));
    if (hdrs(e.responseHeaders)) add('detResHeaders', pre(hdrs(e.responseHeaders)));
    if (has(e.responseBody)) add('detResBody', pre(String(e.responseBody)));
  }
  return $('div', { class: 'ldet' }, rows.length ? $('dl', {}, rows) : $('p', { class: 'hint' }, t('detNone')));
}
function logRow(kind, e, i) {
  const lg = L[kind], look = kind === 'audit' ? auditLook(e.outcome) : traceLook(e);
  const what = kind === 'audit' ? $('span', { class: 'what', translate: 'no', title: e.tool == null ? null : String(e.tool) }, e.tool == null ? '' : String(e.tool))
    : $('span', { class: 'what', translate: 'no', title: [e.method, e.uri].filter((v) => v != null && v !== '').join(' ') }, e.method ? $('i', {}, String(e.method)) : null, e.uri == null ? '' : String(e.uri));
  const btn = $('button', { class: 'lbtn', type: 'button', 'aria-expanded': String(lg.open.has(i)), 'data-k': 'lg-row-' + i, onclick: () => {
    const on = !lg.open.has(i);
    if (on) lg.open.add(i); else lg.open.delete(i);
    btn.setAttribute('aria-expanded', String(on));
    if (on) li.append(detEl(kind, e)); else li.querySelector('.ldet').remove();
  } },
  icon(look[1], 'lamp ' + look[0]), what, $('span', { class: 'when' }, fmtTime(e.ts)),
  $('span', { class: 'sys', translate: 'no', title: e.destination == null ? null : String(e.destination) }, e.destination == null ? '' : String(e.destination)),
  $('span', { class: 'out' + (look[3] ? ' fine' : '') + (kind === 'trace' ? ' num' : '') }, look[2]),
  $('span', { class: 'dur' }, durEl(e.durationMs)), icon('chev-r', 'chev'));
  const li = $('li', {}, btn, lg.open.has(i) ? detEl(kind, e) : null);
  return li;
}

// A dashed frame with its title, text and actions.
const lgFrame = (title, text, ...more) => $('div', { class: 'card dashed' }, $('div', { class: 'empty' }, $('h2', {}, t(title)), $('p', {}, t(text)), ...more));
const lgAct = (k, key, fn) => $('button', { class: 'btn', type: 'button', 'data-k': k, onclick: fn }, t(key));
function lgBody(kind) {
  const lg = L[kind], p = lg.page, f = lg.f;
  lu.more = null;
  if (!p) return lg.loading ? [$('div', { class: 'card' }, $('p', { class: 'loading', role: 'status' }, icon('spin', 'lamp busy'), t('logsLoading')))] : [];
  if (!p.exists && kind === 'trace' && p.trace && p.trace.on) return [lgFrame('logsEmptyTitle', 'logsEmpty')]; // recording, nothing sent to SAP yet
  if (!p.exists) return [lgFrame(kind === 'audit' ? 'logsOffAuditTitle' : 'logsOffTraceTitle', kind === 'audit' ? 'logsOffAudit' : 'logsOffTrace', $('p', { class: 'path', translate: 'no' }, p.file))];
  if (!p.entries.length) {
    const plain = !f.problems && !f.dest && f.period === 'ever' && !f.q.trim();
    if (p.sizeBytes === 0 || plain) return [lgFrame('logsEmptyTitle', 'logsEmpty')]; // an empty file, whatever the filters
    if (f.problems) {
      return [lgFrame('logsNoProblemsTitle', 'logsNoProblems', $('div', { class: 'acts' },
        lgAct('lg-showall', 'logsShowAll', () => { f.problems = false; lgSync(); lu.pA.focus(); lgChange(kind); }),
        f.period === 'hour' || f.period === 'day' ? lgAct('lg-lookback', 'logsLookBack', () => { f.period = 'week'; lgSync(); lu.period.focus(); lgChange(kind); }) : null))];
    }
    return [lgFrame('logsNoneTitle', 'logsNone', $('div', { class: 'acts' },
      lgAct('lg-reset', 'logsReset', () => { Object.assign(f, { problems: false, dest: '', period: 'ever', q: '' }); lgSync(); lu.pA.focus(); lgChange(kind); })))];
  }
  const n = p.entries.length, next = LIMITS.find((x) => x > lg.limit);
  const foot = $('div', { class: 'lfoot' });
  if (!p.more) foot.append($('span', {}, tf('logsShowing', { n: fmtNum(n) })));
  else if (next) {
    lu.more = $('button', { class: 'btn small', type: 'button', 'data-k': 'lg-more', onclick: () => { if (lg.loading) return; lg.limit = next; lg.focusRow = n; lgFetch(kind); } }, t('logsShowMore'));
    foot.append($('span', {}, tf('logsMore', { n: fmtNum(n) })), lu.more);
  } else foot.append($('span', {}, tf('logsMax', { n: fmtNum(n) })));
  const th = (k, cls) => $('span', { class: cls || null }, k ? t(k) : '');
  const out = [$('div', { class: 'card log ' + kind },
    $('div', { class: 'lhead', 'aria-hidden': 'true' }, th(), th('colWhen'), th(kind === 'audit' ? 'colTool' : 'colRequest'), th('logsSystem'), th(kind === 'audit' ? 'colResult' : 'colStatus'), th('colTook', 'r'), th()),
    $('ul', {}, p.entries.map((e, i) => logRow(kind, e, i))), foot)];
  const notes = [p.truncated ? tf('logsTruncated', { size: fmtSize(p.sizeBytes) }) : null, p.skipped > 0 ? tf('logsSkipped', { n: fmtNum(p.skipped) }) : null].filter(Boolean);
  if (notes.length) out.push($('p', { class: 'sub' }, notes.join(' ')));
  return out;
}

// Everything that follows the data: buttons, file line, filters, panels, banner, rows, clock.
function paintLog(kind) {
  if (!lu || lu.kind !== kind) return;
  const lg = L[kind], p = lg.page, ex = !!(p && p.exists), canClear = !!(state && state.policyEditable);
  if (lu.busy !== lg.loading) {
    lu.busy = lg.loading;
    lu.refresh.replaceChildren(icon(lg.loading ? 'spin' : 'refresh', lg.loading ? 'lamp busy' : ''), t('refresh'));
    if (lg.loading) lu.refresh.setAttribute('aria-disabled', 'true'); else lu.refresh.removeAttribute('aria-disabled');
  }
  if (lu.more) { if (lg.loading) lu.more.setAttribute('aria-disabled', 'true'); else lu.more.removeAttribute('aria-disabled'); }
  if (!ex && p && (lgExport || lgClearAsk)) { lgExport = false; lgClearAsk = false; lu.exportSlot.replaceChildren(); lu.clearSlot.replaceChildren(); }
  lu.exp.hidden = !ex; lu.exp.setAttribute('aria-expanded', String(lgExport));
  lu.fileline.hidden = !ex; lu.filters.hidden = !ex;
  lu.clear.hidden = !canClear; lu.locked.hidden = !ex || canClear;
  if (ex) { lu.path.textContent = p.file; lu.size.textContent = fmtSize(p.sizeBytes); }
  if (lu.err !== lg.err) {
    lu.err = lg.err;
    lu.banner.replaceChildren(...(lg.err ? [bannerEl('fail', lg.err.text, null, lg.err.retry ? $('button', { class: 'btn small', type: 'button', onclick: () => lgFetch(kind) }, t('retry')) : null)] : []));
    if (lg.err) window.scrollTo(0, 0);
  }
  if (lu.shownPage !== p || lu.shownLoad !== (!p && lg.loading)) { // while a new answer is on its way the rows stay
    lu.shownPage = p; lu.shownLoad = !p && lg.loading;
    const active = document.activeElement, fk = active && lu.body.contains(active) ? active.dataset.k : null;
    lu.body.replaceChildren(...lgBody(kind));
    const row = lg.focusRow != null ? lu.body.querySelector('[data-k="lg-row-' + lg.focusRow + '"]') : null;
    const back = row || (fk ? lu.body.querySelector('[data-k="' + fk + '"]') : null);
    lg.focusRow = null;
    if (back) back.focus();
    if (lu.more && lg.loading) lu.more.setAttribute('aria-disabled', 'true');
  }
  if (lu.expGo) syncExport();
  if (kind === 'trace' && p && p.trace) trSt = p.trace;
  paintTrace();
  lu.updated.textContent = lg.updatedAt ? tf('updatedAt', { time: fmtClock(lg.updatedAt) }) : '';
  paintStatus('logsFooter');
}

// The trace switch, on the Trace tab and on the Settings screen: one switch, one state { on, source } (GET /api/logs?kind=trace or GET /api/settings).
let trSt = null, trw = null; // the state, and the switch and note on screen
function traceSwitch() {
  trw = { sw: $('input', { id: 'tr-sw', type: 'checkbox', role: 'switch', 'data-k': 'tr-in', disabled: true, onchange: trToggle }), pay: $('input', { id: 'tr-pay', type: 'checkbox', 'data-k': 'tr-pay', onchange: trToggle }), note: $('p', { class: 'locked', hidden: true }, icon('lock'), $('span')), timer: $('span', { class: 'trt', hidden: true }) };
  trw.payBox = $('label', { class: 'trp', for: 'tr-pay', hidden: true }, trw.pay, t('tracePayload'));
  return $('div', { class: 'trsw' }, $('div', { class: 'trrow' }, $('label', { class: 'sw', for: 'tr-sw', 'data-f': 'trace' }, $('span', { class: 'st' }, t('traceSwitch'), trw.timer), trw.sw), trw.payBox), trw.note);
}
function paintTrace() {
  if (!trw) return;
  const tr = trSt, fixed = !!tr && tr.source === 'env', agent = !(lu ? state && state.policyEditable : ST.data && ST.data.editable);
  trw.sw.checked = !!(tr && tr.on);
  trw.sw.disabled = !tr || fixed || agent || trBusy;
  trw.payBox.hidden = !(tr && tr.on && !fixed); // the box belongs to the switch: a trace fixed by the configuration records no bodies
  trw.pay.checked = !!(tr && tr.payload);
  trw.pay.disabled = agent || trBusy;
  const note = fixed ? 'traceFixed' : tr && agent ? 'traceLocked' : null;
  trw.note.hidden = !note;
  if (note) trw.note.lastChild.textContent = t(note);
  trTick();
}
// The time left before the switch turns itself off (10 minutes after the last recorded request).
function trTick() {
  if (!trw) return;
  const left = trSt && trSt.on && trSt.offAt ? trSt.offAt - Date.now() : null;
  trw.timer.hidden = left === null;
  if (left === null) return;
  if (left <= 0) { // ask the server: a request recorded meanwhile moved the time
    trSt = Object.assign({}, trSt, { offAt: null });
    api('GET', '/api/logs?kind=trace&limit=1').then((r) => { trSt = r.trace; paintTrace(); }, () => undefined);
    return;
  }
  const s = Math.ceil(left / 1000);
  trw.timer.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
setInterval(trTick, 1000);
async function trToggle(ev) {
  const sw = ev.target, want = sw.checked;
  if (trBusy) { sw.checked = !want; return; }
  trBusy = true; L.trace.err = null; clearDone(); sw.disabled = true;
  try {
    const r = await api('PUT', '/api/trace', sw === trw.pay ? { on: true, payload: want } : { on: want });
    trSt = r;
    if (L.trace.page) L.trace.page.trace = r;
    if (ST.data) ST.data.trace = r;
    trBusy = false; // before the refresh below, which repaints the switch
    if (lu && lu.kind === 'trace') lgFetch('trace');
  } catch (e) {
    sw.checked = !want;
    if (lu && lu.kind === 'trace') lgFailed('trace', e); else stFailed(e);
  } finally { trBusy = false; paintTrace(); }
}

// ---- Export for support and Clear (section 7.5) ---------------------------
function syncExport() {
  const none = !L[lu.kind].page || !L[lu.kind].page.entries.length;
  if (none || lgBusy) lu.expGo.setAttribute('aria-disabled', 'true'); else lu.expGo.removeAttribute('aria-disabled');
  lu.expHint.textContent = t(none ? 'exportNothing' : 'exportCaution');
}
function exportPanel() {
  lu.expH2 = $('h2', { tabindex: '-1' }, t('exportOpen'));
  lu.expHint = $('p', { class: 'hint' });
  lu.expGo = $('button', { class: 'btn primary', type: 'button', 'data-k': 'lg-export-go', onclick: lgDoExport }, icon('download'), t('exportGo'));
  const el = $('div', { class: 'panel', role: 'group', 'aria-label': t('exportOpen') }, lu.expH2, $('p', { class: 'hint' }, t('exportText')),
    $('dl', {}, $('dt', {}, t('exportIncluded')), $('dd', {}, t('exportIncludedText')), $('dt', {}, t('exportRemoved')), $('dd', {}, t('exportRemovedText'))),
    lu.expHint, $('div', { class: 'acts' }, lu.expGo, $('button', { class: 'btn', type: 'button', 'data-k': 'lg-export-cancel', onclick: () => setExport(false, true) }, t('cancel'))));
  syncExport();
  return el;
}
function setExport(on, refocus) {
  lgExport = on;
  lu.exp.setAttribute('aria-expanded', String(on));
  if (on) { clearDone(); paintStatus('logsFooter'); lu.exportSlot.replaceChildren(exportPanel()); lu.expH2.focus(); }
  else { lu.exportSlot.replaceChildren(); lu.expGo = null; if (refocus) lu.exp.focus(); }
}
const baseName = (path) => path.split('/').pop().split(SLASH).pop();
function clearPanel() {
  const kind = lu.kind, ask = t(kind === 'audit' ? 'clearAuditAsk' : 'clearTraceAsk');
  lu.clearCancel = $('button', { class: 'btn', type: 'button', 'data-k': 'lg-clear-cancel', onclick: () => setClear(false, true) }, t('cancel'));
  lu.clearGo = $('button', { class: 'btn danger solid', type: 'button', 'data-k': 'lg-clear-go', onclick: lgDoClear }, t(kind === 'audit' ? 'clearAuditGo' : 'clearTraceGo'));
  return $('div', { class: 'panel', role: 'group', 'aria-label': ask }, $('p', {}, ask, $('span', { class: 'hint' }, tf('clearNote', { file: baseName(L[kind].page.file) }))),
    $('div', { class: 'acts' }, lu.clearCancel, lu.clearGo));
}
function setClear(on, refocus) {
  lgClearAsk = on;
  if (on) { clearDone(); paintStatus('logsFooter'); lu.clearSlot.replaceChildren(clearPanel()); lu.clearCancel.focus(); }
  else { lu.clearSlot.replaceChildren(); if (refocus) lu.clear.focus(); }
}
function lgFailed(kind, e) {
  if (e.status === 401) return;
  L[kind].err = { text: e.message };
  paintLog(kind);
}
async function lgDoExport() {
  if (lgBusy || !lu || !lu.expGo || lu.expGo.getAttribute('aria-disabled') === 'true') return;
  const kind = lu.kind;
  lgBusy = true; L[kind].err = null; clearDone(); syncExport();
  try {
    const r = await api('GET', '/api/logs/export?' + lgQuery(kind, false));
    const url = URL.createObjectURL(new Blob([r.content], { type: 'application/x-ndjson' }));
    const a = $('a', { href: url, download: r.filename });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (lu && lu.kind === kind) { doneNote = { key: 'exportDone', vars: { name: r.filename } }; setExport(false, true); paintLog(kind); }
  } catch (e) { if (lu && lu.kind === kind) lgFailed(kind, e); }
  finally { lgBusy = false; if (lu && lu.expGo) syncExport(); }
}
async function lgDoClear() {
  if (lgBusy || !lu || !lu.clearGo) return;
  const kind = lu.kind;
  lgBusy = true; L[kind].err = null; clearDone(); lu.clearGo.setAttribute('aria-disabled', 'true');
  try {
    const page = await api('DELETE', '/api/logs?kind=' + kind);
    Object.assign(L[kind], { page, updatedAt: new Date(), open: new Set() });
    if (lu && lu.kind === kind) { doneNote = { key: 'clearDone' }; setClear(false, true); paintLog(kind); }
  } catch (e) { if (lu && lu.kind === kind) { if (lu.clearGo) lu.clearGo.removeAttribute('aria-disabled'); lgFailed(kind, e); } }
  finally { lgBusy = false; }
}
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape' || ev.defaultPrevented || !lu || !(lgExport || lgClearAsk)) return;
  const inClear = lgClearAsk && (lu.clearSlot.contains(document.activeElement) || !lgExport);
  ev.preventDefault();
  if (inClear) setClear(false, true); else setExport(false, true);
});

// Keeps the controls equal to the filters after a button of an empty frame changed them.
function lgSync() {
  const f = L[lu.kind].f;
  lu.pP.setAttribute('aria-pressed', String(f.problems)); lu.pA.setAttribute('aria-pressed', String(!f.problems));
  lu.dest.value = f.dest; lu.period.value = f.period; lu.q.value = f.q;
}
function lgFilters(kind) {
  const f = L[kind].f, names = state ? state.systems.map((s) => s.name) : [];
  if (f.dest && !names.includes(f.dest)) names.push(f.dest);
  const seg = (on, key) => $('button', { type: 'button', 'aria-pressed': String(f.problems === on), 'data-k': 'lg-p-' + on, onclick: () => { if (f.problems === on) return; f.problems = on; lgSync(); lgChange(kind); } }, t(key));
  lu.pP = seg(true, 'logsProblems'); lu.pA = seg(false, 'logsAll');
  const pick = (aria, key, opts, val, set) => {
    const s = $('select', { 'aria-label': aria, 'data-k': key, onchange: (ev) => { set(ev.target.value); lgChange(kind); } }, opts.map(([v, text]) => $('option', { value: v }, text)));
    s.value = val;
    return [$('span', { class: 'select' }, s, icon('chev')), s];
  };
  const dest = pick(t('logsSystem'), 'lg-dest', [['', t('logsAllSystems')], ...names.map((n) => [n, n])], f.dest, (v) => { f.dest = v; });
  const period = pick(t('logsPeriod'), 'lg-period', [['hour', t('logsHour')], ['day', t('logsDay')], ['week', t('logsWeek')], ['ever', t('logsEver')]], f.period, (v) => { f.period = v; });
  lu.dest = dest[1]; lu.period = period[1];
  lu.q = $('input', { class: 'input', type: 'search', autocomplete: 'off', spellcheck: 'false', 'data-k': 'lg-q', placeholder: t(kind === 'audit' ? 'logsToolPh' : 'logsUriPh'),
    oninput: (ev) => { f.q = ev.target.value; clearTimeout(lgTimer); lgTimer = setTimeout(() => lgChange(kind), 300); } });
  lu.q.value = f.q;
  return $('div', { class: 'filters' }, $('div', { class: 'seg', role: 'group', 'aria-label': t('importShow') }, lu.pP, lu.pA), dest[0], period[0],
    $('label', { class: 'search' }, $('span', { class: 'sr' }, t(kind === 'audit' ? 'logsToolLabel' : 'logsUriLabel')), icon('search'), lu.q));
}

function logsScreen(page, r) {
  const kind = r.kind, lg = L[kind], entering = shown !== 'logs' + kind;
  lu = { kind, busy: null, err: null, shownPage: undefined };
  if (entering) { lgExport = false; lgClearAsk = false; } // a panel belongs to the log it was opened on
  lu.refresh = $('button', { class: 'btn', type: 'button', 'data-k': 'lg-refresh', onclick: () => { if (!lg.loading) lgFetch(kind); } }, icon('refresh'), t('refresh'));
  lu.exp = $('button', { class: 'btn', type: 'button', 'aria-expanded': 'false', 'data-k': 'lg-export', onclick: () => setExport(!lgExport, false) }, icon('download'), t('exportOpen'));
  lu.banner = $('div'); lu.exportSlot = $('div'); lu.clearSlot = $('div'); lu.body = $('div');
  lu.updated = $('span', { class: 'num' });
  lu.path = $('span', { class: 'path', translate: 'no' }); lu.size = $('span', { class: 'num' });
  lu.clear = $('button', { class: 'btn ghost danger small', type: 'button', 'data-k': 'lg-clear', onclick: () => setClear(!lgClearAsk, true) }, t('clearOpen'));
  lu.fileline = $('p', { class: 'fileline' }, $('span', {}, t('file')), lu.path, lu.size, lu.clear);
  lu.locked = $('p', { class: 'locked' }, icon('lock'), $('span', {}, t('clearLocked')));
  lu.filters = lgFilters(kind);
  if (kind === 'trace') lu.swBox = traceSwitch();
  const tab = (k, key) => $('button', { type: 'button', 'aria-pressed': String(kind === k), 'data-k': 'lg-tab-' + k, onclick: () => { location.hash = k === 'trace' ? '#/logs/trace' : '#/logs'; } }, t(key));
  page.append(lu.banner, head(t('logsTitle'), lu.refresh, lu.exp), lu.exportSlot,
    $('div', { class: 'tabs', role: 'group', 'aria-label': t('logsKind') }, tab('audit', 'logsAudit'), tab('trace', 'logsTrace')),
    ...(lu.swBox ? [lu.swBox] : []), lu.fileline, lu.clearSlot, lu.locked, lu.filters, lu.body);
  footExtra = [lu.updated];
  if (lgExport) lu.exportSlot.replaceChildren(exportPanel());
  if (lgClearAsk && lg.page) lu.clearSlot.replaceChildren(clearPanel());
  if (entering) lgFetch(kind); else paintLog(kind);
  return 'logsFooter';
}

// ---- Settings (#/settings) -----------------------------------------------------
// ST: what GET /api/settings answered, what the user changed since (draft, by key), and the last answer to Save.
const ST = { data: null, loading: false, err: null, draft: {}, hosts: {}, hostChanged: {}, fieldErr: {}, busy: false, saved: false, ask: null, save: null };
const ST_KIND = { readOnly: 'switch', audit: 'switch', identify: 'switch', disabledToolsets: 'list', requestTimeoutSeconds: 'text', maxRows: 'text', maxCallsPerMinute: 'text', exportRoot: 'text', browserPath: 'text', developer: 'switch', autoUpdate: 'switch' };
const stRow = (key) => ST.data.settings.find((x) => x.key === key);
const stFixed = (key) => stRow(key).source === 'env';
const stEditable = () => !!(ST.data && ST.data.editable);
// A text box starts empty while the setting is at its default; the example in it is only a placeholder.
const stBase = (key) => { const r = stRow(key); return ST_KIND[key] === 'text' ? (r.source === 'default' ? '' : String(r.value)) : r.value; };
const stCur = (key) => (key in ST.draft ? ST.draft[key] : stBase(key));
const stDirty = () => Object.keys(ST.draft).length + Object.keys(ST.hosts).length > 0;
// The connected tools are marked here and written when the settings are saved, like the rest of the screen.
const stHostWant = (h) => (h.id in ST.hosts ? ST.hosts[h.id] : h.connected);
function stSet(key, value) {
  clearDone(); ST.saved = false;
  if (JSON.stringify(value) === JSON.stringify(stBase(key))) delete ST.draft[key]; else ST.draft[key] = value;
  if (ST.fieldErr[key]) { // an error goes away on the next change of its field; the help line returns
    delete ST.fieldErr[key];
    const old = document.getElementById('st-' + key + '-d'), inp = document.getElementById('st-' + key);
    if (inp) inp.removeAttribute('aria-invalid');
    if (old && old.classList.contains('err')) old.replaceWith($('p', { class: 'hint', id: old.id }, t('sh_' + key)));
  }
  paintSettingsBar();
}
function paintSettingsBar() { if (ST.save) ST.save.disabled = !stEditable() || !stDirty() || ST.busy; }
function stFailed(e) {
  if (e.status === 401) return;
  ST.err = e.message;
  if (route().name === 'settings') render();
}
async function stFetch() {
  ST.loading = true; ST.err = null;
  try { ST.data = await api('GET', '/api/settings'); trSt = ST.data.trace; }
  catch (e) { if (e.status === 401) return; ST.err = e.message; }
  ST.loading = false;
  if (route().name === 'settings') render();
}
async function stSave() {
  if (ST.busy || !stDirty() || !stEditable()) return;
  ST.busy = true; ST.err = null; ST.fieldErr = {}; ST.saved = false; clearDone(); paintSettingsBar();
  let ok = false;
  try {
    ST.hostChanged = {};
    for (const h of ST.data.hosts.filter((x) => x.id in ST.hosts)) {
      const next = await api('PUT', '/api/hosts', { id: h.id, on: ST.hosts[h.id] });
      ST.data.hosts = ST.data.hosts.map((x) => (x.id === next.id ? next : x));
      delete ST.hosts[h.id]; ST.hostChanged[h.id] = true;
    }
    if (Object.keys(ST.draft).length) { const r = await api('PUT', '/api/settings', { values: ST.draft }); ST.data = r; trSt = r.trace; ST.draft = {}; if (state) state.developer = !!stRow('developer').value; }
    ST.saved = ok = true;
  } catch (e) {
    if (e.status === 401) { ST.busy = false; paintSettingsBar(); return; }
    ST.err = e.fields ? null : e.message; ST.fieldErr = e.fields || {}; // a refused field is explained under that field
  }
  ST.busy = false;
  window.scrollTo(0, 0);
  render();
  const b = main.querySelector('.banner .txt');
  if (b) b.focus();
  else if (!ok) { const bad = main.querySelector('[aria-invalid="true"]'); if (bad) bad.focus(); }
}
// Leaving with unsaved changes asks first, with the same strip as the system dialog.
function stAsk() {
  const keep = $('button', { class: 'btn', type: 'button', 'data-k': 'keep-editing', onclick: () => { ST.ask = null; render(); const s = document.querySelector('[data-k="st-save"]'); if (s) s.focus(); } }, t('keepEditing'));
  const go = $('button', { class: 'btn danger solid', type: 'button', 'data-k': 'discard-go', onclick: () => { const to = ST.ask; ST.draft = {}; ST.hosts = {}; ST.ask = null; location.hash = to; } }, t('discard'));
  return $('div', { class: 'confirm top', role: 'group', 'aria-label': t('discardAsk') }, $('p', {}, t('discardAsk'), $('span', {}, t('settingsDiscardNote'))), keep, go);
}

const stNote = (key) => (stFixed(key) ? $('p', { class: 'locked' }, icon('lock'), $('span', {}, t('settingsFixed'))) : null);
function stSwitchEl(id, label, help, checked, off, onchange, key) {
  return $('label', { class: 'sw', for: id, 'data-f': key }, $('span', { class: 'st' }, label),
    $('input', { id, type: 'checkbox', role: 'switch', 'data-k': id, 'aria-describedby': id + '-d', checked, disabled: off, onchange }), $('span', { class: 'sd', id: id + '-d' }, help));
}
function stSwitch(key) {
  return $('div', { class: 'setitem' }, stSwitchEl('st-' + key, t('st_' + key), t('sh_' + key), !!stCur(key), !stEditable() || stFixed(key), (ev) => stSet(key, ev.target.checked), key), stNote(key));
}
function stToolset(n) {
  const off = !stEditable() || stFixed('disabledToolsets'), info = ST.data.toolsetInfo[n] || {};
  const label = M.en['ts_' + n] ? t('ts_' + n) : info.title || n, help = M.en['tsd_' + n] ? t('tsd_' + n) : info.description || '';
  return stSwitchEl('st-ts-' + n, label, help, !stCur('disabledToolsets').includes(n), off, (ev) => {
    const gone = new Set(stCur('disabledToolsets'));
    if (ev.target.checked) gone.delete(n); else gone.add(n);
    stSet('disabledToolsets', ST.data.toolsets.filter((x) => gone.has(x)));
  }, 'ts-' + n);
}
function stText(key, example) {
  const id = 'st-' + key, err = ST.fieldErr[key];
  const input = $('input', { class: 'input mono', id, type: 'text', autocomplete: 'off', spellcheck: 'false', 'data-k': id, placeholder: eg(example), disabled: !stEditable() || stFixed(key),
    'aria-describedby': id + '-d', 'aria-invalid': err ? 'true' : null, oninput: (ev) => stSet(key, ev.target.value) });
  if (['requestTimeoutSeconds', 'maxRows', 'maxCallsPerMinute'].includes(key)) input.setAttribute('inputmode', 'numeric');
  input.value = stCur(key);
  return $('div', { class: 'field setfield' }, $('label', { for: id }, t('st_' + key)), input,
    err ? $('p', { class: 'err', id: id + '-d' }, icon('fail'), $('span', {}, err)) : $('p', { class: 'hint', id: id + '-d' }, t('sh_' + key)), stNote(key));
}
// text: a key, or null when the title says it all.
const stSection = (title, text, ...body) => $('section', { class: 'card setsec' }, $('div', { class: 'sethead' }, $('h2', {}, t(title)), text ? $('p', { class: 'sub' }, t(text)) : null), $('div', { class: 'setbody' }, ...body));

// "Start with the computer": acts at once, like the trace switch. Shown only for the installed application.
function autoSwitch(d) {
  const sw = $('input', { id: 'au-sw', type: 'checkbox', role: 'switch', 'data-k': 'au-in', checked: !!d.autostart.on, disabled: !d.editable, onchange: async (ev) => {
    const want = ev.target.checked;
    ev.target.disabled = true;
    try { ST.data.autostart = await api('PUT', '/api/autostart', { on: want }); ST.err = null; render(); } catch (e) { stFailed(e); }
  } });
  return $('label', { class: 'sw', for: 'au-sw', 'data-f': 'autostart' }, $('span', { class: 'st' }, t('st_autostart')), sw);
}

// Windows: the application leaves the computer from here. Asked once more before it happens.
function uninstallRow(d) {
  if (ST.unAsk) {
    const back = $('button', { class: 'btn', type: 'button', 'data-k': 'un-cancel', disabled: ST.unBusy, onclick: () => { ST.unAsk = false; render(); } }, t('cancel'));
    const go = $('button', { class: 'btn danger solid', type: 'button', 'data-k': 'un-go', disabled: ST.unBusy, onclick: async () => {
      ST.unBusy = true; render();
      try { await api('POST', '/api/uninstall'); ST.unDone = true; ST.unBusy = false; render(); setTimeout(() => window.close(), 4000); }
      catch (e) { ST.unBusy = false; ST.unAsk = false; stFailed(e); }
    } }, ST.unBusy ? icon('spin', 'lamp busy') : null, t('unGo'));
    return $('div', { class: 'confirm', role: 'group', 'aria-label': t('unAsk') }, $('p', {}, t('unAsk'), $('span', {}, t('unAskNote'))), back, go);
  }
  return $('div', { class: 'frrow', 'data-f': 'uninstall' }, $('span', { class: 'st' }, t('st_uninstall')), $('span', {}),
    $('button', { class: 'btn danger', type: 'button', 'data-k': 'un-ask', disabled: !d.editable, onclick: () => { ST.unAsk = true; render(); const c = main.querySelector('[data-k="un-cancel"]'); if (c) c.focus(); } }, t('unGo')),
    $('p', { class: 'sd' }, t('sh_uninstall')));
}

// One row per tool found on this computer: on, the tool uses the MCP server of this application.
function hostSwitch(d, h) {
  const on = stHostWant(h), restart = !!ST.hostChanged[h.id] && !(h.id in ST.hosts);
  return hostRow(h, 'ho-', { on, disabled: !d.editable || ST.busy,
    todo: restart, note: restart ? tf('hostRestart', { name: h.name }) : hostNote(h, on),
    click: () => {
      clearDone(); ST.saved = false;
      if (!on === h.connected) delete ST.hosts[h.id]; else ST.hosts[h.id] = !on;
      render();
    } });
}

function settingsScreen(page) {
  if (shown !== 'settings') { Object.assign(ST, { data: null, err: null, draft: {}, hosts: {}, hostChanged: {}, fieldErr: {}, saved: false, ask: null, unAsk: false }); stFetch(); }
  ST.save = null;
  const d = ST.data;
  if (!d) {
    if (ST.err) page.append(bannerEl('fail', ST.err, null, $('button', { class: 'btn small', type: 'button', onclick: () => { ST.err = null; render(); } }, t('retry'))));
    page.append(head(t('settingsTitle')));
    if (!ST.err) page.append($('div', { class: 'card' }, $('div', { class: 'loading', role: 'status' }, icon('spin', 'lamp busy'), t('settingsLoading'))));
    return 'settingsFooter';
  }
  if (ST.unDone) { page.append(head(t('unDone')), $('p', { class: 'sub' }, t('unDoneText'))); return 'settingsFooter'; }
  const banners = [];
  if (!d.editable) banners.push(bannerEl('', t('settingsLocked')));
  if (ST.saved) banners.push(bannerEl('ok', t('settingsSaved')));
  if (ST.err) banners.push(bannerEl('fail', ST.err));
  if (d.warning) banners.push(bannerEl('warn', t('settingsWarn'), d.warning));
  for (const b of banners) b.querySelector('.txt').setAttribute('tabindex', '-1');
  const win = navigator.userAgent.includes('Windows'), bs = String.fromCharCode(92);
  const exportEg = win ? 'C:' + bs + 'Users' + bs + 'me' + bs + 'sap-exports' : '/Users/me/sap-exports';
  const browserEg = win ? 'C:' + bs + 'Program Files' + bs + 'Google' + bs + 'Chrome' + bs + 'Application' + bs + 'chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  page.append(...banners, head(t('settingsTitle')), $('p', { class: 'sub' }, t('settingsSub')), ...(ST.ask ? [stAsk()] : []),
    ...(d.autostart && d.autostart.supported ? [stSection('sApp', 'sAppText', autoSwitch(d), stSwitch('autoUpdate'))] : []),
    ...((d.hosts || []).some((h) => h.installed) ? [stSection('sHosts', 'sHostsText', $('div', { class: 'frlist' }, d.hosts.filter((h) => h.installed).map((h) => hostSwitch(d, h))))] : []),
    stSection('sSafety', 'sSafetyText', stSwitch('readOnly'), stSwitch('audit'), stSwitch('identify'), stText('maxRows', '1000'), stText('maxCallsPerMinute', '60')),
    stSection('sTools', 'sToolsText', stNote('disabledToolsets'), $('div', { class: 'switches' }, d.toolsets.map(stToolset)), $('p', { class: 'hint' }, t('settingsCoreNote'))),
    stSection('sAdv', 'sAdvText', stText('requestTimeoutSeconds', '600'), stText('exportRoot', exportEg), stText('browserPath', browserEg), stSwitch('developer')),
    // Last and apart from the rest: the one thing on this screen that cannot be taken back with a switch.
    ...(d.uninstall ? [Object.assign(stSection('sUninstall', 'sUninstallText', uninstallRow(d)), { className: 'card setsec dangerzone' })] : []));
  ST.save = $('button', { class: 'btn primary', type: 'button', 'data-k': 'st-save', onclick: stSave }, ST.busy ? [icon('spin', 'lamp busy'), t('settingsSave')] : t('settingsSave'));
  footExtra = [ST.save];
  paintSettingsBar();
  if (ST.ask) { const k = main.querySelector('[data-k="keep-editing"]'); if (k) setTimeout(() => k.focus(), 0); } // the page is not in the document yet
  return 'settingsFooter';
}

// Screens: each fills the page and returns the key of its standing status note.
// About: which version this is, what runs on this computer, where to get help, and a text for a problem report.
const AB = { data: null, err: null, upd: null, updBusy: false, updErr: null, copied: false };
const REPO_URL = 'https:' + '//github.com/williansaez/abap-adt-mcp';
const abDraw = () => { if (route().name === 'about') render(); };
async function abFetch() {
  try { AB.data = await api('GET', '/api/about'); AB.err = null; } catch (e) { if (e.status === 401) return; AB.err = e.message; }
  abDraw();
}
const abLine = (key, ...value) => $('div', { class: 'abline' }, $('span', { class: 'k' }, t(key)), $('span', { class: 'v' }, ...value));
// The text for a problem report: versions and counts, never a system name, an address or a user.
const abReport = (d) => ['ABAP ADT MCP ' + d.version + (d.build ? ' (' + d.build + ')' : ''), d.os,
  tf('abReportCounts', { systems: d.systems, tools: d.tools.length }), t(d.mcp.running ? 'abReportMcpOn' : 'abReportMcpOff')].join(String.fromCharCode(10));
function aboutScreen(page) {
  if (shown !== 'about') { Object.assign(AB, { data: null, err: null, upd: null, updBusy: false, updErr: null, inst: null, copied: false }); abFetch(); }
  const d = AB.data;
  page.append(head(t('aboutTitle')));
  if (!d) {
    if (AB.err) page.append(bannerEl('fail', AB.err, null, $('button', { class: 'btn small', type: 'button', onclick: () => { AB.err = null; abFetch(); render(); } }, t('retry'))));
    else page.append($('div', { class: 'card' }, $('div', { class: 'loading', role: 'status' }, icon('spin', 'lamp busy'), t('aboutLoading'))));
    return { text: '' };
  }
  const check = $('button', { class: 'btn small', type: 'button', 'data-k': 'ab-update', disabled: AB.updBusy, onclick: async () => {
    AB.updBusy = true; AB.updErr = null; render();
    try { AB.upd = await api('POST', '/api/about/update'); } catch (e) { if (e.status !== 401) { AB.upd = null; AB.updErr = e.message; } }
    AB.updBusy = false; abDraw();
  } }, AB.updBusy ? icon('spin', 'lamp busy') : icon('refresh'), t('abCheck'));
  // The installed application installs the new version itself; npx, Docker and a copy run by hand get the download page.
  const install = $('button', { class: 'btn small primary', type: 'button', 'data-k': 'ab-install', disabled: AB.inst === 'busy', onclick: async () => {
    AB.inst = 'busy'; AB.updErr = null; abDraw();
    try { await api('POST', '/api/about/update/install'); AB.inst = 'done'; } catch (e) { if (e.status !== 401) { AB.inst = null; AB.updErr = e.message; } }
    abDraw();
  } }, AB.inst === 'busy' ? [icon('spin', 'lamp busy'), t('abInstalling')] : t('abInstall'));
  const result = AB.updErr ? $('span', { class: 'abnote t-fail', role: 'alert' }, AB.updErr)
    : AB.inst === 'done' ? $('span', { class: 'abnote t-ok', role: 'status' }, icon('ok'), t('abRestarting'))
    : !AB.upd ? null
    : AB.upd.newer && d.canInstall ? $('span', { class: 'abnote', role: 'status' }, tf('abNewer', { v: AB.upd.latest }), ' ', install)
    : AB.upd.newer ? $('span', { class: 'abnote', role: 'status' }, tf('abNewer', { v: AB.upd.latest }), ' ', $('a', { class: 'learn', href: AB.upd.url, target: '_blank', rel: 'noopener noreferrer' }, t('abGet')))
    : $('span', { class: 'abnote t-ok', role: 'status' }, icon('ok'), t('abUpToDate'));
  page.append($('section', { class: 'card abid' },
    $('img', { src: '/favicon.svg', alt: '', width: 56, height: 56 }),
    $('div', { class: 'abwho' }, $('h2', { translate: 'no' }, 'ABAP ADT MCP'),
      $('p', { class: 'sub' }, tf('abVersion', { v: d.version }), d.build ? $('span', { class: 'mono' }, ' · ' + tf('abBuild', { b: d.build })) : null),
      $('p', { class: 'sub' }, t('abTagline'))),
    $('div', { class: 'abupd' }, check, result)));

  const link = (key, href) => $('a', { class: 'learn', href, target: '_blank', rel: 'noopener noreferrer' }, t(key));
  const folder = $('button', { class: 'btn small', type: 'button', 'data-k': 'ab-folder', onclick: async () => { try { await api('POST', '/api/about/folder'); } catch (e) { if (e.status !== 401) { AB.err = e.message; abDraw(); } } } }, t('lcOpen'));
  const copy = $('button', { class: 'btn small', type: 'button', 'data-k': 'ab-copy', onclick: async () => {
    try { await navigator.clipboard.writeText(abReport(d)); AB.copied = true; } catch (e) { AB.copied = false; }
    abDraw();
  } }, t(AB.copied ? 'abCopied' : 'abCopy'));
  page.append(
    stSection('abHere', null,
      $('div', { class: 'ablist' },
        abLine('abMcp', d.mcp.running ? $('span', { class: 't-ok' }, t('abRunning')) : $('span', { class: 't-warn' }, t('abStopped')), d.mcp.running ? ' · ' + tf('abPort', { p: d.mcp.port }) : ''),
        abLine('abTools', d.tools.length ? d.tools.join(', ') : t('abNone')),
        abLine('abSystems', String(d.systems)),
        abLine('abData', $('span', { class: 'mono' }, home(d.dataDir)), folder),
        d.program ? abLine('abProgram', $('span', { class: 'mono' }, home(d.program))) : null)),
    stSection('abHelp', null,
      $('div', { class: 'ablinks' }, link('abDocs', REPO_URL + '#readme'), link('abNews', REPO_URL + '/blob/main/CHANGELOG.md'), link('abIssue', REPO_URL + '/issues/new/choose'), link('abCode', REPO_URL))),
    stSection('abDiag', null,
      $('pre', { class: 'abreport', 'data-f': 'ab-report' }, abReport(d)), $('div', { class: 'abact' }, copy)),
    stSection('abCredits', null,
      $('div', { class: 'ablist' },
        abLine('abAuthor', $('img', { class: 'abface', src: '/author.jpg', alt: '', width: 40, height: 40 }), 'Willian Saez'),
        abLine('abLicense', $('a', { class: 'learn', href: REPO_URL + '/blob/main/LICENSE', target: '_blank', rel: 'noopener noreferrer' }, 'MIT')),
        $('p', { class: 'sub' }, t('abIndependent')))));
  return { text: '' };
}

// Developer mode: the Eclipse capture. The proxy runs inside this application; this page starts it, stops it and shows what it recorded.
const DV = { data: null, err: null, busy: false, open: null, text: '', path: null, opened: false };
const dvDraw = () => { if (route().name === 'dev') render(); };
async function dvCall(method, url, body) {
  DV.busy = true; DV.err = null; DV.opened = false;
  if (shown === 'dev') dvDraw(); // not on the first call, which the screen makes while it is being drawn
  let r = null;
  try { r = await api(method, url, body); if (r && r.entries) { DV.data = r; DV.opened = !!r.opened; } }
  catch (e) { if (e.status !== 401) DV.err = e.message; }
  DV.busy = false; dvDraw();
  return r;
}
async function dvShow(file) {
  if (DV.open === file) { DV.open = null; dvDraw(); return; }
  try { DV.text = (await api('GET', '/api/capture/file?name=' + encodeURIComponent(file))).content; DV.open = file; } catch (e) { if (e.status !== 401) DV.err = e.message; }
  dvDraw();
}
async function dvExport() {
  const r = await dvCall('GET', '/api/capture/export');
  if (!r) return;
  const url = URL.createObjectURL(new Blob([r.content], { type: 'text/plain' }));
  const a = $('a', { href: url, download: r.filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function devScreen(page) {
  if (shown !== 'dev') { Object.assign(DV, { data: null, err: null, open: null, text: '', path: null, opened: false }); dvCall('GET', '/api/capture'); }
  const d = DV.data, mine = !!(state && state.policyEditable), off = !mine || DV.busy;
  if (!mine) page.append(bannerEl('', t('dvLocked')));
  if (DV.err) page.append(bannerEl('fail', DV.err));
  page.append(head(t('devTitle')), $('p', { class: 'sub' }, t('devSub')));
  if (!d) { if (!DV.err) page.append($('div', { class: 'card' }, $('div', { class: 'loading', role: 'status' }, icon('spin', 'lamp busy'), t('settingsLoading')))); return { text: '' }; }
  const win = navigator.userAgent.includes('Windows'), bs = String.fromCharCode(92);
  const pathIn = $('input', { class: 'input mono', id: 'dv-path', type: 'text', autocomplete: 'off', spellcheck: 'false', 'data-k': 'dv-path', disabled: !mine,
    placeholder: eg(win ? 'C:' + bs + 'eclipse' + bs + 'eclipse.exe' : '/Applications/Eclipse.app'), oninput: (ev) => { DV.path = ev.target.value; } });
  pathIn.value = DV.path === null ? d.eclipsePath : DV.path;
  const openBtn = $('button', { class: 'btn', type: 'button', 'data-k': 'dv-eclipse', disabled: off, onclick: () => dvCall('POST', '/api/capture/eclipse', { path: pathIn.value }) }, t('dvOpen'));
  const rows = d.entries.map((e) => {
    const u = new URL(e.url), isOpen = DV.open === e.file;
    return $('li', {}, $('button', { class: 'dvrow', type: 'button', 'aria-expanded': String(isOpen), onclick: () => dvShow(e.file) },
      $('span', { class: 'num' }, new Date(e.time).toLocaleTimeString()), $('span', {}, e.method), $('span', { class: 'mono' }, u.pathname.replace('/sap/bc/adt/', '') + u.search), $('span', { class: 'num' }, String(e.status))),
      isOpen ? $('pre', { class: 'abreport dvtext', tabindex: '0', translate: 'no' }, DV.text) : null);
  });
  page.append(
    stSection('dvRec', null, stSwitchEl('dv-on', t('dvOn'), tf('dvOnHelp', { port: d.port }), d.on, off, (ev) => dvCall('PUT', '/api/capture', { on: ev.target.checked }), 'dv-on')),
    stSection('dvSteps', null, $('ol', { class: 'dvsteps' },
      $('li', {}, t('dvStep1'), $('div', { class: 'field setfield' }, $('label', { for: 'dv-path' }, t('dvPath')), pathIn), $('div', { class: 'acts' }, openBtn, DV.opened ? $('span', { class: 't-ok', role: 'status' }, t('dvOpened')) : null)),
      $('li', {}, tf('dvStep2', { port: d.port })), $('li', {}, t('dvStep3'))), $('p', { class: 'hint' }, t('dvRfc'))),
    stSection('dvCalls', 'dvKeep',
      $('div', { class: 'acts' },
        $('button', { class: 'btn small', type: 'button', 'data-k': 'dv-refresh', disabled: DV.busy, onclick: () => dvCall('GET', '/api/capture') }, icon('refresh'), t('dvRefresh')),
        $('button', { class: 'btn small', type: 'button', 'data-k': 'dv-export', disabled: DV.busy || !d.count, onclick: dvExport }, icon('download'), t('exportGo')),
        $('button', { class: 'btn small danger', type: 'button', 'data-k': 'dv-clear', disabled: off || !d.count, onclick: () => { DV.open = null; dvCall('DELETE', '/api/capture'); } }, t('dvClear'))),
      rows.length ? $('ul', { class: 'dvlist' }, rows) : $('p', { class: 'hint' }, t('dvNone'))));
  return { text: '' };
}

const screens = {
  systems(page) {
    rowRefs.clear();
    if (!state) {
      if (notice) page.append(noticeEl());
      page.append(head(t('systems')));
      return 'applies';
    }
    const env = state.source === 'env', bad = !!state.parseError, empty = !state.systems.length;
    if (env) page.append(bannerEl('', t('envSource')));
    if (bad) page.append(bannerEl('fail', t('parseError'), state.parseError, reloadBtn('reload')));
    if (notice) page.append(noticeEl());
    const actions = env || bad || empty || editing ? [] : [
      $('a', { class: 'btn', href: '#/import' }, icon('import'), t('importFromLogon')),
      button('primary', 'add', t('add'), null, () => openForm(-1), icon('plus')),
    ];
    page.append(head(t('systems'), ...actions), $('p', { class: 'fileline' }, $('span', {}, t('file')), $('span', { class: 'path', translate: 'no' }, state.file)));
    if (bad) return 'applies';
    if (empty) {
      page.append($('div', { class: 'card dashed' }, $('div', { class: 'empty' }, env ? $('p', {}, t('emptyLocked')) : [
        $('h2', {}, t('emptyTitle')), $('p', {}, t('emptyText')),
        $('ol', {}, $('li', {}, t('emptyStep1')), $('li', {}, t('emptyStep2')), $('li', {}, t('emptyStep3'))),
        $('div', { class: 'acts' }, $('a', { class: 'btn primary', href: '#/import' }, icon('import'), t('importFromLogon')), button('', 'add', t('addByHand'), null, () => openForm(-1)))])));
    } else {
      page.append($('ul', { class: 'card' }, state.systems.map((s, i) => systemRow(s, i))));
    }
    // Add and Edit open in a dialog above the list; the page behind stays as it is.
    if (editing) page.append($('dialog', { class: 'modal', id: 'formdlg', 'aria-labelledby': 'form-title', oncancel: (ev) => { ev.preventDefault(); closeForm(true); } }, buildForm()));
    return 'applies';
  },
  import: importScreen,
  logs: logsScreen,
  settings: settingsScreen,
  about: aboutScreen,
  dev: devScreen,
};

let shown = null;
function render() {
  const r = route(), key = unauth ? 'token' : r.name + (r.kind || '');
  const moved = shown !== null && !shown.startsWith(unauth ? 'token' : r.name); // the Audit and Trace tabs are one screen; the token screen is one of its own
  if (shown !== key) clearDone();
  document.documentElement.lang = lang; document.title = t('title');
  sel.setAttribute('aria-label', t('uiLanguage'));
  document.getElementById('skip').textContent = t('skip');
  nav.setAttribute('aria-label', t('navLabel'));
  const setup = !unauth && setupPending();
  nav.hidden = unauth; foot.hidden = unauth; gear.hidden = unauth;
  gear.lastChild.textContent = t('navSettings');
  if (r.name === 'settings') gear.setAttribute('aria-current', 'page'); else gear.removeAttribute('aria-current');
  for (const a of nav.children) {
    a.textContent = t('nav' + a.dataset.nav.charAt(0).toUpperCase() + a.dataset.nav.slice(1));
    if (a.dataset.nav === 'dev') a.hidden = !(state && state.developer); // developer mode, switched on in Settings
    if (a.dataset.nav === r.name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const active = document.activeElement, focusK = active && active.dataset ? active.dataset.k : null;
  main.replaceChildren();
  const page = $('div', { class: 'wrap page' });
  iu = null; lu = null; trw = null; footExtra = null;
  if (unauth) {
    page.append($('div', { class: 'card dashed' }, $('div', { class: 'empty' }, $('h1', { tabindex: '-1' }, t('tokenMissingTitle')), $('p', {}, t('tokenMissing')))));
  } else {
    paintStatus(screens[r.name](page, r));
    // First run: the setup sits above the page, which shows blurred behind it.
    if (setup) page.append(setupDialog());
  }
  main.append(page);
  const dlg = document.getElementById('frdlg') || document.getElementById('formdlg');
  if (dlg && !dlg.open) dlg.showModal();
  const bar = foot.firstChild;
  while (bar.children.length > 1) bar.lastChild.remove();
  if (footExtra) bar.append(...footExtra);
  saved = null;
  shown = key;
  const h1 = main.querySelector('h1');
  if (moved && h1) h1.focus();
  else if (focusK) { const el = main.querySelector('[data-k="' + focusK + '"]'); if (el) el.focus(); }
}

sel.value = lang;
sel.addEventListener('change', () => { lang = sel.value; render(); });
window.addEventListener('hashchange', () => {
  // Leaving the Settings screen with unsaved changes: stay, and ask.
  if (shown === 'settings' && route().name !== 'settings' && ST.data && stDirty()) { ST.ask = location.hash || '#/systems'; history.replaceState(null, '', '#/settings'); }
  render();
});
document.getElementById('skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
render();
if (token) load();
`;

export const PAGE_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#f2f4f7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#111111" media="(prefers-color-scheme: dark)">
<title>ABAP ADT MCP</title><link rel="icon" href="/favicon.ico" sizes="any"><style>${CSS}</style></head>
<body>
${SPRITE}
<svg class="ic" id="icp" aria-hidden="true" hidden><use href="#i-plus"/></svg>
<a class="skip" href="#m" id="skip">Skip to content</a>
<header class="bar"><div class="wrap">
  <span class="brand"><img src="/favicon.svg" alt="" width="20" height="20"><span translate="no">ABAP ADT MCP</span></span>
  <nav class="nav" id="nav" aria-label="Sections"><a href="#/systems" data-nav="systems">Systems</a><a href="#/import" data-nav="import">Import</a><a href="#/logs" data-nav="logs">Logs</a><a href="#/dev" data-nav="dev" hidden>Developer</a><a href="#/about" data-nav="about">About</a></nav>
  <a class="gear" id="settings" href="#/settings"><svg class="ic" aria-hidden="true"><use href="#i-gear"/></svg><span>Settings</span></a>
  <span class="select"><select id="lang" aria-label="Display language"><option value="en">English</option><option value="pt-BR">Português</option></select><svg class="ic" aria-hidden="true"><use href="#i-chev"/></svg></span>
</div></header>
<main id="m" tabindex="-1"></main>
<footer class="status" id="f"><div class="wrap"><span class="msg" id="fm" role="status"></span></div></footer>
<script>${SCRIPT.replace('__MESSAGES__', () => JSON.stringify(MESSAGES))}</script></body></html>`;
