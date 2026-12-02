#!/usr/bin/env node
// Developer tool, run by hand on macOS (`npm run icons`): rebuilds assets/icon.icns, icon.ico and icon-512.png
// from assets/icon.svg. Needs Chrome or Edge (puppeteer-core brings no browser) and iconutil.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const assets = path.join(__dirname, '..', 'assets');
const svg = fs.readFileSync(path.join(assets, 'icon.svg'), 'utf8');
const browser = [process.env.SAP_BROWSER_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'].find((p) => p && fs.existsSync(p));
if (!browser) { console.error('gen-icons: no Chrome or Edge found'); process.exit(1); }

(async () => {
  const puppeteer = (await import('puppeteer-core')).default;
  const b = await puppeteer.launch({ executablePath: browser });
  const page = await b.newPage();
  // scale < 1 leaves a transparent margin: the macOS icon grid draws the artwork at about 82% of the canvas.
  const png = async (size, scale = 1) => {
    await page.setViewport({ width: size, height: size });
    const art = Math.round(size * scale);
    await page.setContent(`<body style="margin:0;display:grid;place-items:center;width:${size}px;height:${size}px"><div style="width:${art}px;height:${art}px">${svg.replace('<svg ', '<svg width="100%" height="100%" ')}</div></body>`);
    return page.screenshot({ omitBackground: true, type: 'png' });
  };

  fs.writeFileSync(path.join(assets, 'icon-512.png'), await png(512));

  const set = fs.mkdtempSync(path.join(os.tmpdir(), 'adt-icon-')) + '/icon.iconset';
  fs.mkdirSync(set);
  for (const s of [16, 32, 128, 256, 512]) {
    fs.writeFileSync(path.join(set, `icon_${s}x${s}.png`), await png(s, 0.82));
    fs.writeFileSync(path.join(set, `icon_${s}x${s}@2x.png`), await png(s * 2, 0.82));
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(assets, 'icon.icns')]);

  // .ico: ICONDIR, one ICONDIRENTRY per image, then the PNG files as they are.
  const sizes = [16, 32, 48, 256];
  const images = [];
  for (const s of sizes) images.push(Buffer.from(await png(s)));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(s === 256 ? 0 : s, e);
    head.writeUInt8(s === 256 ? 0 : s, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(images[i].length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += images[i].length;
  });
  fs.writeFileSync(path.join(assets, 'icon.ico'), Buffer.concat([head, ...images]));

  await b.close();
  console.log('wrote', fs.readdirSync(assets).join(', '));
})().catch((e) => { console.error('gen-icons:', e.message); process.exit(1); });
