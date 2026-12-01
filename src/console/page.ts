/**
 * The console page: one self-contained HTML document (no external requests,
 * no framework). Data from the file is always inserted with textContent.
 * Design: docs/superpowers/specs/2026-12-01-console-ui-design.md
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
@media (max-width:600px){:root{--h:44px;--gut:16px}}

*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%;scroll-padding:128px 0 80px}
body{margin:0;-webkit-tap-highlight-color:transparent;min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;background:var(--ground);color:var(--text);font:15px/22px var(--font)}
h1,h2,h3,p,ul,ol,dl,dd,pre,fieldset{margin:0}
ul{padding:0;list-style:none}
fieldset{padding:0;border:0;min-width:0}
legend{padding:0}
button,input,select{font:inherit;color:inherit}
a,button,input,select,label{touch-action:manipulation}
h1,h2{text-wrap:balance}
[hidden]{display:none!important}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
h1:focus{outline:none}
.sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.skip{position:absolute;left:8px;top:-48px;z-index:3;padding:8px 12px;border-radius:var(--r-ctl);background:var(--primary);color:var(--on-primary)}
.skip:focus{top:8px}
.wrap{width:100%;max-width:1008px;margin:0 auto;padding:0 var(--gut)}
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
.bar{border-bottom:1px solid var(--border)}
.bar .wrap{display:flex;align-items:center;gap:0 24px;min-height:48px}
.brand{display:inline-flex;align-items:center;gap:8px;font-size:13px;line-height:18px;font-weight:600;letter-spacing:.02em;white-space:nowrap}
.brand .ic{width:18px;height:18px}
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
.row{display:grid;grid-template-columns:18px minmax(0,1fr) auto;column-gap:12px;row-gap:8px;padding:14px 16px;border-top:1px solid var(--rule)}
.card>:first-child{border-top:0}
.row.saved{animation:flash 1.2s ease-out}
.row .lamp{grid-column:1;margin-top:2px}
.row .body{grid-column:2;min-width:0}
.row .acts{grid-column:3;display:flex;flex-wrap:wrap;gap:4px;align-items:flex-start}
.line1{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.name{font:600 15px/22px var(--mono);overflow-wrap:anywhere}
.meta{display:flex;flex-wrap:wrap;align-items:center;gap:2px 16px;margin-top:2px;color:var(--muted);font-size:13px;line-height:18px}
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

/* forms */
.form{display:grid;gap:16px;padding:20px 16px;border-top:1px solid var(--rule);animation:rise .14s var(--ease)}
.fields{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:16px}
.field{display:grid;gap:6px;align-content:start;min-width:0}
.field.s2{grid-column:span 2}.field.s3{grid-column:span 3}.field.s4{grid-column:span 4}.field.s6{grid-column:span 6}
.field label,.field .lbl,legend{font-weight:500}
.field label .ic{margin-left:4px;vertical-align:-2px;color:var(--muted)}
legend{margin-bottom:6px}
.hint{color:var(--muted);font-size:13px;line-height:18px}
.err{display:flex;gap:6px;color:var(--fail);font-size:13px;line-height:18px}
.err .ic{margin-top:1px}
.input{width:100%;height:var(--h);padding:0 10px;border:1px solid var(--field);border-radius:var(--r-ctl);background:var(--surface);color:var(--text)}
.input.mono{font-size:14px}
.input.short{max-width:120px}
.input::placeholder{color:var(--muted);opacity:1}
.input[aria-invalid=true]{border-color:var(--fail);box-shadow:inset 0 0 0 1px var(--fail)}
.input:disabled{border-color:var(--border);background:var(--raised);color:var(--muted)}
.check{display:flex;align-items:flex-start;gap:10px;cursor:pointer}
.check input,.pick{flex:none;width:18px;height:18px;margin:2px 0 0;accent-color:var(--primary);cursor:pointer}
.check input:disabled{cursor:default}
.check input:disabled+span{color:var(--muted)}
.locked{display:flex;gap:8px;margin-top:6px;color:var(--muted);font-size:13px;line-height:18px}
.gbody>.locked,.fgroup>.locked{margin-top:0}
.locked .ic{margin-top:1px}
.form .acts{display:flex;flex-wrap:wrap;gap:8px}
.form .banner{margin:0}

/* form groups: fixed sections, folding sections, "more options" */
.fgroup{display:grid;gap:16px;padding-top:16px;border-top:1px solid var(--rule)}
.fgroup h3,.fold>summary .gt{font-size:15px;line-height:22px;font-weight:600}
.fold{display:block;padding-top:0}
.fold>summary,.more>summary{list-style:none;cursor:pointer}
.fold>summary::-webkit-details-marker,.more>summary::-webkit-details-marker{display:none}
.fold>summary{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;min-height:44px;padding:11px 0}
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
.sw input{grid-column:2;grid-row:1/3;-webkit-appearance:none;appearance:none;position:relative;flex:none;width:36px;height:20px;margin:1px 0 0;border-radius:999px;background:var(--field);cursor:pointer;transition:background-color .12s ease-out}
.sw input::before{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--surface);transition:transform .12s ease-out}
.sw input:checked{background:var(--primary)}
.sw input:checked::before{transform:translateX(16px)}
.sw input:disabled{background:var(--control);cursor:default}
.sw input:disabled:checked{background:var(--muted)}
.sw.risk{padding:10px 12px;border:1px solid var(--rule);border-radius:var(--r-ctl)}
.sw.risk input:checked{background:var(--warn)}
.sw.risk:has(input:checked){border-color:var(--warn-line);background:var(--warn-bg)}
.sw.risk:has(input:checked) .st,.sw.risk:has(input:checked) .sd{color:var(--warn-ink)}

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
.status .wrap{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;min-height:44px;padding-top:8px;padding-bottom:max(8px,env(safe-area-inset-bottom));color:var(--muted);font-size:13px;line-height:18px}
.status .msg{display:flex;align-items:flex-start;gap:8px;flex:1 1 220px;min-width:0}
.status .msg .ic{margin-top:1px}
.status.done .msg{color:var(--text)}
.status progress{flex:none;width:160px;height:6px;border:0;border-radius:999px;background:var(--raised);accent-color:var(--primary);overflow:hidden}
.status progress::-webkit-progress-bar{background:var(--raised)}
.status progress::-webkit-progress-value{background:var(--primary)}
.status progress::-moz-progress-bar{background:var(--primary)}

/* toolbars, segmented controls, tabs */
.tools{position:sticky;top:0;z-index:1;display:grid;gap:10px;padding:12px 16px;border-bottom:1px solid var(--border);border-radius:var(--r-card) var(--r-card) 0 0;background:var(--surface)}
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
.log.audit{--lcols:18px 128px minmax(0,1fr) 112px 104px 64px 16px}
.log.trace{--lcols:18px 128px minmax(0,1fr) 112px 80px 64px 16px}
.lhead{padding-top:9px;padding-bottom:9px;color:var(--muted);font-size:13px;line-height:18px}
.lhead .r,.lbtn .dur{text-align:right}
.lbtn{width:100%;min-height:44px;padding-top:6px;padding-bottom:6px;border:0;border-top:1px solid var(--rule);background:none;text-align:left;cursor:pointer}
.lbtn:hover{background:var(--ground)}
.lbtn:focus-visible{outline-offset:-2px}
.lbtn .lamp{grid-column:1;grid-row:1;width:16px;height:16px}
.lbtn .lm{display:contents}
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

@media (max-width:600px){
html{scroll-padding-bottom:136px}
.bar .wrap{flex-wrap:wrap;padding-top:6px}
.brand{flex:1;min-height:36px}
.nav{order:3;flex:1 0 100%;padding:6px 0 8px}
.nav a{flex:1;height:36px}
.seg button{padding-top:9px;padding-bottom:9px}
.head .btn{flex:1 1 auto}
.row{grid-template-columns:18px minmax(0,1fr)}
.row .acts{grid-column:2}
.row .acts .btn.ghost{padding:0 10px}
.tools{position:static}
.result{grid-column:2}
.field.s2,.field.s4{grid-column:span 6}
.presets{grid-template-columns:minmax(0,1fr)}
.tag{height:32px}
.tag button{width:28px;height:28px}
.eg button{height:32px}
.picker .eg{padding-left:0}
.picker .eg>span{position:static;flex:1 0 100%}
.confirm .btn,.form .acts .btn,.empty .acts .btn,.panel .acts .btn{flex:1 1 auto}
.irow .edit{grid-template-columns:minmax(0,1fr)}
.irow .state{grid-column:2}
.bulk .check{flex:1 0 100%}
.status .btn{flex:1 1 auto}
.status progress{flex:1 1 100%}
.lhead{display:none}
.log.audit,.log.trace{--lcols:16px minmax(0,1fr) auto 16px}
.lbtn{row-gap:2px}
.lbtn .what{grid-column:2}
.lbtn .dur{grid-column:3}
.lbtn .chev{grid-column:4}
.lbtn .lm{display:flex;flex-wrap:wrap;gap:0 12px;grid-column:2/-1;grid-row:2}
.ldet{padding-left:16px}
.ldet dl,.panel dl{grid-template-columns:minmax(0,1fr);gap:0}
.ldet dd,.panel dd{margin-bottom:6px}
}
@media (prefers-reduced-motion:reduce){
*,*::before,*::after{animation:none!important;transition:none!important}
}
/* ===== CONSOLE CSS: END ===== */
`;

const SPRITE = `<svg class="sprite" aria-hidden="true">
  <symbol id="i-mark" viewBox="0 0 16 16"><rect x="1.75" y="3.75" width="6" height="8.5" rx="1.5"/><path d="M7.75 8h2.5"/><circle cx="12.25" cy="8" r="2"/></symbol>
  <symbol id="i-plus" viewBox="0 0 16 16"><path d="M8 3.5v9M3.5 8h9"/></symbol>
  <symbol id="i-lock" viewBox="0 0 16 16"><rect x="3.25" y="7" width="9.5" height="6.5" rx="1.5"/><path d="M5.5 7V5.25a2.5 2.5 0 0 1 5 0V7"/></symbol>
  <symbol id="i-chev" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></symbol>
  <symbol id="i-chev-r" viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></symbol>
  <symbol id="i-search" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.25"/><path d="M10.25 10.25l3.25 3.25"/></symbol>
  <symbol id="i-refresh" viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.67"/><path d="M13 2.5V5h-2.5"/></symbol>
  <symbol id="i-download" viewBox="0 0 16 16"><path d="M8 2.5v8M4.75 7.5L8 10.75l3.25-3.25M3 13.5h10"/></symbol>
  <symbol id="i-import" viewBox="0 0 16 16"><path d="M8 2.5v7.5M5 7l3 3 3-3"/><path d="M2.75 9.5v2.25a1.5 1.5 0 0 0 1.5 1.5h7.5a1.5 1.5 0 0 0 1.5-1.5V9.5"/></symbol>
  <symbol id="i-x" viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></symbol>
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
const tf = (k, vars) => { let s = t(k); for (const n of Object.keys(vars || {})) s = s.split('{' + n + '}').join(String(vars[n])); return s; };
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
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status });
  return data;
}

// Routes: #/systems (and the empty hash), #/import, #/logs, #/logs/trace.
function route() {
  const parts = location.hash.replace(/^#[/]?/, '').split('/');
  if (parts[0] === 'import') return { name: 'import' };
  if (parts[0] === 'logs') return { name: 'logs', kind: parts[1] === 'trace' ? 'trace' : 'audit' };
  return { name: 'systems' };
}

const main = document.getElementById('m'), nav = document.getElementById('nav'), sel = document.getElementById('lang');
const foot = document.getElementById('f'), fmsg = document.getElementById('fm');

// Status bar: the standing note, or a done note until the next change.
let doneNote = null, painted = '';
const clearDone = () => { doneNote = null; };
function paintStatus(idleKey) {
  const done = doneNote ? tf(doneNote.key, doneNote.vars) : null;
  const text = done || t(idleKey);
  foot.classList.toggle('done', !!done);
  const sig = (done ? 'd:' : 'i:') + text;
  if (sig === painted) return; // a live region announces only a change
  painted = sig;
  fmsg.replaceChildren(...(done ? [icon('ok', 't-ok'), $('span', {}, text)] : [text]));
}

const head = (title, ...actions) => $('div', { class: 'head' }, $('h1', { tabindex: '-1' }, title), ...actions);
const noticeEl = () => bannerEl(notice.kind, notice.key ? t(notice.key) : notice.text, null,
  notice.retry ? reloadBtn('retry') : notice.reload ? reloadBtn('reload') : null);

// ---- Systems -------------------------------------------------------------
let state = null, schema = null;
let notice = null; // a failed request: { kind, key | text, detail, retry | reload }
const results = {}; // connection tests by system name; they survive a re-render
const isOn = (v) => v === true || /^(1|true|yes)$/i.test(String(v || ''));
const button = (cls, k, label, aria, onclick, ...kids) => $('button', { class: 'btn ' + cls, type: 'button', 'data-k': k, 'aria-label': aria, onclick }, ...kids, label);

async function load() {
  notice = null;
  const [a, b] = await Promise.allSettled([api('GET', '/api/state'), api('GET', '/api/schema')]);
  if (a.status === 'fulfilled') state = a.value; else if (a.reason.status !== 401) notice = { kind: 'fail', text: a.reason.message, retry: true };
  if (b.status === 'fulfilled') schema = b.value.fields; else if (b.reason.status !== 401 && !notice) notice = { kind: 'fail', key: 'errSchema', retry: true };
  if (notice) window.scrollTo(0, 0);
  render();
}
function fail(e) {
  if (e.status === 401) return;
  notice = e.status === 409 ? { kind: 'warn', key: 'conflict', reload: true } : { kind: 'fail', text: e.message };
  window.scrollTo(0, 0);
  render();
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
  if (isOn(p.allowFreeSql)) chips.push($('span', { class: 'chip warn' }, t('polSql')));
  else if (isOn(p.allowDataPreview)) chips.push($('span', { class: 'chip warn' }, t('polDataOpen')));
  if (isOn(e.insecureTls)) chips.push($('span', { class: 'chip warn' }, t('sumTlsOff')));
  if (String(e.transport || '').toLowerCase() === 'rfc') chips.push($('span', { class: 'chip' }, 'RFC'));
  const readOnly = state.source === 'env';
  // A system with a protected value cannot be deleted from a window the agent opened.
  const lockedDelete = !state.policyEditable && schema && schema.some((f) => f.protected && f.key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), e) !== undefined);
  const lamp = icon('idle', 'lamp idle');
  const test = button('', 'test-' + i, t('test'), t('test') + ': ' + s.name, () => runTest(s.name));
  const result = $('div', { class: 'result', 'aria-live': 'polite' });
  rowRefs.set(s.name, { lamp, test, result });
  const li = $('li', { class: 'row' + (saved === s.name ? ' saved' : '') }, lamp,
    $('div', { class: 'body' },
      $('div', { class: 'line1' }, $('span', { class: 'name', translate: 'no' }, s.name), chips),
      $('div', { class: 'meta' }, $('span', { class: 'url', translate: 'no' }, e.url || ''), e.client ? $('span', {}, tf('clientN', { n: e.client })) : null, $('span', {}, signInLabel(e)))),
    $('div', { class: 'acts' }, test,
      readOnly ? null : button('ghost', 'edit-' + i, t('edit'), t('edit') + ' ' + s.name, () => {}),
      readOnly || lockedDelete ? null : button('ghost danger', 'del-' + i, t('delete'), t('delete') + ' ' + s.name, () => {})),
    result);
  paintRow(s.name);
  return li;
}
let saved = null; // the row that flashes after a save

// Screens: each fills the page and returns the key of its standing status note.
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
    const actions = env || bad || empty ? [] : [
      $('a', { class: 'btn', href: '#/import' }, icon('import'), t('importFromLogon')),
      button('primary', 'add', t('add'), null, () => {}, icon('plus')),
    ];
    page.append(head(t('systems'), ...actions), $('p', { class: 'fileline' }, $('span', {}, t('file')), $('span', { class: 'path', translate: 'no' }, state.file)));
    if (bad) return 'applies';
    if (empty) {
      page.append($('div', { class: 'card dashed' }, $('div', { class: 'empty' }, env ? $('p', {}, t('emptyLocked')) : [
        $('h2', {}, t('emptyTitle')), $('p', {}, t('emptyText')),
        $('ol', {}, $('li', {}, t('emptyStep1')), $('li', {}, t('emptyStep2')), $('li', {}, t('emptyStep3'))),
        $('div', { class: 'acts' }, $('a', { class: 'btn primary', href: '#/import' }, icon('import'), t('importFromLogon')), button('', 'add', t('addByHand'), null, () => {}))])));
    } else {
      page.append($('ul', { class: 'card' }, state.systems.map(systemRow)));
    }
    return 'applies';
  },
  import(page) { page.append(head(t('importTitle'))); return 'importIdle'; },
  logs(page) { page.append(head(t('logsTitle'))); return 'logsFooter'; },
};

let shown = null;
function render() {
  const r = route(), key = r.name + (r.kind || '');
  const moved = shown !== null && shown !== key;
  if (shown !== key) clearDone();
  document.documentElement.lang = lang; document.title = t('title');
  sel.setAttribute('aria-label', t('uiLanguage'));
  document.getElementById('skip').textContent = t('skip');
  nav.setAttribute('aria-label', t('navLabel'));
  nav.hidden = unauth; foot.hidden = unauth;
  for (const a of nav.children) {
    a.textContent = t('nav' + a.dataset.nav.charAt(0).toUpperCase() + a.dataset.nav.slice(1));
    if (a.dataset.nav === r.name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const active = document.activeElement, focusK = active && active.dataset ? active.dataset.k : null;
  main.replaceChildren();
  const page = $('div', { class: 'wrap page' });
  if (unauth) {
    page.append($('div', { class: 'card dashed' }, $('div', { class: 'empty' }, $('h1', { tabindex: '-1' }, t('tokenMissingTitle')), $('p', {}, t('tokenMissing')))));
  } else {
    paintStatus(screens[r.name](page, r));
  }
  main.append(page);
  shown = key;
  const h1 = main.querySelector('h1');
  if (moved && h1) h1.focus();
  else if (focusK) { const el = main.querySelector('[data-k="' + focusK + '"]'); if (el) el.focus(); }
}

sel.value = lang;
sel.addEventListener('change', () => { lang = sel.value; render(); });
window.addEventListener('hashchange', render);
document.getElementById('skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
render();
if (token) load();
`;

export const PAGE_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#f2f4f7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#111111" media="(prefers-color-scheme: dark)">
<title>ABAP ADT MCP</title><style>${CSS}</style></head>
<body>
${SPRITE}
<svg class="ic" id="icp" aria-hidden="true" hidden><use href="#i-plus"/></svg>
<a class="skip" href="#m" id="skip">Skip to content</a>
<header class="bar"><div class="wrap">
  <span class="brand"><svg class="ic" aria-hidden="true"><use href="#i-mark"/></svg><span translate="no">ABAP ADT MCP</span></span>
  <nav class="nav" id="nav" aria-label="Sections"><a href="#/systems" data-nav="systems">Systems</a><a href="#/import" data-nav="import">Import</a><a href="#/logs" data-nav="logs">Logs</a></nav>
  <span class="select"><select id="lang" aria-label="Display language"><option value="en">English</option><option value="pt-BR">Português</option></select><svg class="ic" aria-hidden="true"><use href="#i-chev"/></svg></span>
</div></header>
<main id="m" tabindex="-1"></main>
<footer class="status" id="f"><div class="wrap"><span class="msg" id="fm" role="status"></span></div></footer>
<script>${SCRIPT.replace('__MESSAGES__', () => JSON.stringify(MESSAGES))}</script></body></html>`;
