/**
 * Regenerates the PWA icons in public/icons from the real display font.
 * Dev-only helper. Needs Playwright with Chromium:
 *   npm i -D playwright && npx playwright install chromium
 *   node scripts/make-icons.mjs
 *
 * The script writes plain RGB PNGs. For small files, run the result through a
 * palette optimizer (for example sharp: png({ palette: true, colours: 128, dither: 0.6 })).
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const font = readFileSync(join(project, 'node_modules/@fontsource/shrikhand/files/shrikhand-latin-400-normal.woff2')).toString('base64');
const outDir = join(project, 'public/icons');
mkdirSync(outDir, { recursive: true });

/** Halftone dots in two corners, in flat colors so the PNG stays small. */
function dots() {
  const step = 26;
  let circles = '';
  for (let row = 0, y = 6; y < 512; y += step * 0.866, row += 1) {
    for (let x = row % 2 === 0 ? 6 : 6 + step / 2; x < 512; x += step) {
      const top = (x - y - 236) / 276;
      if (top > 0) circles += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.4 + 5.2 * Math.min(1, top)).toFixed(2)}" fill="#d98622"/>`;
      const bottom = (y - x - 236) / 276;
      if (bottom > 0) circles += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.4 + 5.2 * Math.min(1, bottom)).toFixed(2)}" fill="#1c8a7c"/>`;
    }
  }
  return circles;
}

function html(maskable) {
  const scale = maskable ? 0.78 : 1;
  const stripes = [0, 1, 2, 3, 4, 5, 6].map((i) => `<span class="stripe" style="left:${i * 28 - 6}px"></span>`).join('');
  return `<!doctype html><html><head><style>
  @font-face { font-family: 'Shrikhand'; src: url(data:font/woff2;base64,${font}) format('woff2'); font-weight: 400; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #f2a52c; overflow: hidden; }
  .wrap { width: 512px; height: 512px; transform-origin: top left; }
  .icon { position: relative; width: 512px; height: 512px; overflow: hidden; background: #f2a52c; }
  .dots { position: absolute; left: 0; top: 0; width: 512px; height: 512px; }
  .content { position: absolute; inset: 0; transform: scale(${scale}); transform-origin: 50% 50%; }
  .card { position: absolute; left: 96px; top: 100px; width: 296px; height: 296px; border: 10px solid #211a15; border-radius: 58px;
    background: #fffdf8; box-shadow: 14px 16px 0 #211a15; transform: rotate(-6deg); display: grid; place-items: center; }
  .letter { font-family: 'Shrikhand', serif; font-weight: 400; font-size: 236px; line-height: 1; color: #e5512f; margin-top: 26px; padding-left: 6px; }
  .badge { position: absolute; right: 62px; top: 62px; width: 104px; height: 104px; border-radius: 50%; border: 8px solid #fffdf8;
    background: #211a15; color: #fffaf0; display: grid; place-items: center; font-family: 'Shrikhand', serif; font-size: 58px;
    transform: rotate(9deg); padding-top: 12px; }
  .tape { position: absolute; left: 58px; top: 66px; width: 138px; height: 34px; transform: rotate(-24deg); background: #e0638e; overflow: hidden;
    clip-path: polygon(0 0, 100% 0, 100% 14%, 93% 28%, 100% 42%, 93% 56%, 100% 70%, 93% 86%, 100% 100%, 0 100%, 0 86%, 7% 70%, 0 56%, 7% 42%, 0 28%, 7% 14%); }
  .stripe { position: absolute; top: -10px; width: 12px; height: 60px; background: #f09ab8; transform: rotate(45deg); }
  </style></head><body>
  <div class="wrap"><div class="icon">
    <svg class="dots" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">${dots()}</svg>
    <div class="content">
      <div class="card"><div class="letter">R</div></div>
      <div class="badge">1</div>
      <div class="tape">${stripes}</div>
    </div>
  </div></div>
  </body></html>`;
}

const browser = await chromium.launch();
const jobs = [
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'apple-touch-icon.png', size: 180, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true },
];
for (const job of jobs) {
  const page = await browser.newPage({ viewport: { width: job.size, height: job.size }, deviceScaleFactor: 1 });
  await page.setContent(html(job.maskable), { waitUntil: 'load' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await document.fonts.load('400 236px "Shrikhand"', 'R1');
    const wrap = document.querySelector('.wrap');
    if (wrap) wrap.style.transform = `scale(${window.innerWidth / 512})`;
  });
  await page.screenshot({ path: join(outDir, job.file), clip: { x: 0, y: 0, width: job.size, height: job.size } });
  await page.close();
  console.log('wrote', job.file);
}
await browser.close();

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="12" fill="#f2a52c"/>
  <g transform="rotate(-6 32 33)">
    <rect x="13" y="15" width="38" height="38" rx="9" fill="#211a15"/>
    <rect x="10" y="12" width="38" height="38" rx="9" fill="#fffdf8" stroke="#211a15" stroke-width="2.5"/>
    <text x="29" y="42" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="900" font-size="30" fill="#e5512f">R</text>
  </g>
  <circle cx="47" cy="14" r="8.5" fill="#211a15" stroke="#fffaf0" stroke-width="2.2"/>
  <text x="47" y="18.6" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="900" font-size="12" fill="#fffaf0">1</text>
</svg>
`;
writeFileSync(join(outDir, 'favicon.svg'), favicon);
console.log('wrote favicon.svg');
