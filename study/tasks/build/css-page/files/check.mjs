import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const problems = [];
if (!/<meta[^>]+name=["']viewport["']/i.test(html)) problems.push('missing viewport meta');
if (!/<title>[^<]+<\/title>/i.test(html)) problems.push('missing a title');
if (!/<label[^>]*for=["']email["']/i.test(html)) problems.push('the email input has no label');
if (!/<label[^>]*for=["']name["']/i.test(html)) problems.push('the name input has no label');
for (const match of html.matchAll(/class="([^"]+)"/g)) {
  for (const name of match[1].split(/\s+/)) {
    if (!name) continue;
    if (!new RegExp(`\\.${name}\\s*\\{`).test(html)) problems.push(`class ${name} has no CSS rule`);
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('page ok');
