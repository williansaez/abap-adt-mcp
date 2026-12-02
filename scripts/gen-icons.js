#!/usr/bin/env node
// Developer tool, run by hand on macOS (`npm run icons`): rebuilds assets/icon.icns and icon.ico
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

  const set = fs.mkdtempSync(path.join(os.tmpdir(), 'adt-icon-')) + '/icon.iconset';
  fs.mkdirSync(set);
  for (const s of [16, 32, 128, 256, 512]) {
    fs.writeFileSync(path.join(set, `icon_${s}x${s}.png`), await png(s, 0.82));
    fs.writeFileSync(path.join(set, `icon_${s}x${s}@2x.png`), await png(s * 2, 0.82));
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(assets, 'icon.icns')]);

  // .ico: ICONDIR, one ICONDIRENTRY per image, then the images. 256 px is a PNG; the small sizes are
  // 32-bit bitmaps, the form every Windows shell reads (shortcuts and the icon inside the .exe).
  // Up to 48 px (taskbar, notification area, lists) the three layers are drawn 30% larger, lines included:
  // at the size of the large icon they are one pixel wide and the drawing fills half of the square.
  const small = svg.replace('<g fill="none"', '<g transform="translate(256 258) scale(1.3) translate(-256 -258)" fill="none"');
  if (small === svg) throw new Error('icon.svg changed: the group of the layers was not found');
  const rgba = (size) => page.evaluate(async (text, n) => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,' + btoa(text);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, n, n);
    return Array.from(g.getImageData(0, 0, n, n).data);
  }, size <= 48 ? small : svg, size);
  const bitmap = async (n) => {
    const px = await rgba(n);
    const maskRow = Math.ceil(n / 32) * 4;
    const out = Buffer.alloc(40 + n * n * 4 + maskRow * n); // the AND mask stays zero: alpha does the work
    out.writeUInt32LE(40, 0);
    out.writeInt32LE(n, 4);
    out.writeInt32LE(n * 2, 8); // colour rows plus mask rows
    out.writeUInt16LE(1, 12);
    out.writeUInt16LE(32, 14);
    out.writeUInt32LE(n * n * 4 + maskRow * n, 20);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4, o = 40 + ((n - 1 - y) * n + x) * 4; // bottom-up, BGRA
      out[o] = px[i + 2]; out[o + 1] = px[i + 1]; out[o + 2] = px[i]; out[o + 3] = px[i + 3];
    }
    return out;
  };
  const sizes = [16, 20, 24, 32, 40, 48, 64, 256]; // 20, 24 and 40: the taskbar and lists at 125% and 150% scaling
  const images = [];
  for (const s of sizes) images.push(s === 256 ? Buffer.from(await png(s)) : await bitmap(s));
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
