import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1200 }, deviceScaleFactor: 2 });
await page.goto('file:///Users/rohanhariharan/dot/design/axle/preview.html');
await page.waitForTimeout(300);
await page.screenshot({ path: '/Users/rohanhariharan/dot/design/axle/preview.png', fullPage: true });
await browser.close();
console.log('shot ok');
