import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
await p.goto('https://ptype.app/downloads/', { waitUntil: 'networkidle' });
await p.waitForTimeout(800);
await p.screenshot({ path: '/Users/rohanhariharan/dot/design/axle/downloads.png' });
await b.close();
console.log('ok');
