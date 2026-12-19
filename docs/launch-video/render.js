// usage: node render.js <projectRoot> <outDir> [fps] [onlyTimesCsv]
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.join(process.argv[2], 'node_modules', 'playwright'));
(async () => {
  const out = process.argv[3]; const fps = +(process.argv[4] || 30); const only = process.argv[5];
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto('file:///' + path.join(__dirname, 'launch.html').replace(/\\/g, '/'));
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  const total = await page.evaluate(() => window.TOTAL);
  const times = only ? only.split(',').map(Number) : [...Array(Math.round(total * fps)).keys()].map(i => i / fps);
  for (let i = 0; i < times.length; i++) {
    await page.evaluate(t => window.renderAt(t), times[i]);
    const name = only ? `t${times[i]}.png` : `f${String(i).padStart(5, '0')}.jpg`;
    await page.screenshot({ path: path.join(out, name), type: only ? 'png' : 'jpeg', quality: only ? undefined : 92 });
    if (i % 150 === 0) console.log(i, '/', times.length);
  }
  await browser.close();
})();
