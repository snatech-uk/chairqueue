// Opens the published site in a real browser, signed out, and reports script errors and what
// each key page actually shows. It only reads: it signs in to nothing and changes nothing.
//   node scripts/check-live.mjs
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const U = 'https://chairqueue.com';
const OUT = '.check';
mkdirSync(OUT, { recursive: true });
const pages = [
  ['/', 'front'], 
  ['/queue/hampton-vale/', 'queue'], ['/try/hampton-vale/', 'try'], ['/super/', 'owner'], ['/admin/live/', 'desk'], ['/barber/', 'barber'], ['/account/', 'account'], ['/privacy/', 'privacy'],
];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true,
  // HB_RESOLVE='MAP host ip' skips a stale DNS cache on this computer (right after a DNS change).
  args: process.env.HB_RESOLVE ? [`--host-resolver-rules=${process.env.HB_RESOLVE}`] : [] });
let problems = 0;
try {
  for (const [path, tag] of pages) {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('requestfailed', (r) => { if (r.url().startsWith(U)) errors.push(`failed to load ${r.url().slice(U.length)}`); });
    page.on('response', (r) => { if (r.url().startsWith(U) && r.status() >= 400) errors.push(`${r.status()} ${r.url().slice(U.length)}`); });
    await page.goto(`${U}${path}?c=${Date.now()}`, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise((r) => setTimeout(r, 2500));
    const seen = await page.evaluate(() => {
      const shown = (el) => el && el.getBoundingClientRect().height > 0 && !el.closest('[hidden]');
      const text = (document.querySelector('main')?.innerText ?? document.body.innerText).replace(/\s+/g, ' ');
      return {
        logo: [...document.querySelectorAll('.madeby img')].some((i) => i.naturalWidth > 0),
        icon: [...document.querySelectorAll('img.cq-mark')].every((i) => i.naturalWidth > 0),
        tryStep: [...document.querySelectorAll('[data-step]')].filter((el) => !el.hidden).map((el) => el.dataset.step).join(','),
        strip: shown(document.querySelector('[data-tryon-strip]')), tryLink: shown(document.querySelector('[data-tryon-link]')),
        contradiction: /not open yet/i.test(text), demo: /\bdemo\b/i.test(text), snatech: /SNATECH/.test(document.body.innerText),
        sample: text.slice(0, 110),
      };
    });
    if (errors.length || seen.contradiction || seen.demo || seen.snatech || !seen.logo) problems += 1;
    console.log(`${tag}: errors ${errors.length ? JSON.stringify(errors.slice(0, 3)) : 'none'} | SNA logo ${seen.logo} | icon ok ${seen.icon} | try step "${seen.tryStep}" | strip ${seen.strip} | try link ${seen.tryLink} | old wording ${seen.contradiction} | "${seen.sample}"`);
    if (['front', 'hampton', 'queue', 'try'].includes(tag)) await page.screenshot({ path: `${OUT}/live-${tag}.png` });
    await page.close();
  }
} finally {
  await browser.close();
}
console.log(problems ? `${problems} page(s) need a look` : 'all pages clean');
