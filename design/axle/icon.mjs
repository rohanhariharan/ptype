import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
await page.goto('file:///Users/rohanhariharan/dot/design/axle/icon.html');
await page.waitForTimeout(200);
await page.screenshot({ path: '/Users/rohanhariharan/dot/design/axle/icon-1024.png', omitBackground: true });
await browser.close();
console.log('icon ok');
