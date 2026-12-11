const { chromium } = require('playwright');
const fs = require('node:fs');
const out = process.argv[2] || __dirname + '/out';
fs.mkdirSync(out, { recursive: true });
(async () => {
  const b = await chromium.launch({
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const p = await b.newPage({ viewport: { width: 1000, height: 800 } });
  p.on('console', (m) => console.log('page:', m.text()));
  p.on('pageerror', (e) => console.log('err:', e.message));
  await p.goto('http://127.0.0.1:8765/index.html');
  await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
  for (const name of (process.argv[3] || 'setup,share,manage').split(',')) {
    const url = await p.evaluate((n) => window.renderScene(n), name);
    fs.writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
    console.log('wrote', name);
  }
  await b.close();
})();
