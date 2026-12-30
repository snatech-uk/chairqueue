// Layout check for every page, every role and every screen size, against the Firebase
// emulators (never the real project). For each page it fails on:
//   - sideways scrolling (the page is wider than the screen),
//   - overlapping elements (any two visible texts, buttons, inputs or images whose boxes cross,
//     neither inside the other),
//   - text spilling out of a button,
//   - a script error.
// It also saves a screenshot of each, for a person to look at.
// Run:  npm run test:layout            (screens: 360 390 768 1024 1440 1920, and the shop TV)
//       LAYOUT_WIDTHS=390,1440 npm run test:layout   (fewer sizes)
import puppeteer from 'puppeteer-core';
import { readFile, stat, mkdir } from 'node:fs/promises';
import path from 'node:path';

const OUT = path.resolve(process.argv[2] ?? '.check', 'layout');
await mkdir(OUT, { recursive: true });
const DIST = path.resolve(process.env.HB_DIST ?? 'dist-test'), ORIGIN = process.env.HB_ORIGIN ?? 'http://127.0.0.1:4599';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.vtt': 'text/vtt', '.mp4': 'video/mp4', '.json': 'application/json' };
const WIDTHS = (process.env.LAYOUT_WIDTHS ?? '360,390,768,1024,1440,1920').split(',').map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const res = [];
const ok = (c, label, detail = '') => res.push(`${c ? 'PASS' : 'FAIL'}  ${label}${!c && detail ? ': ' + detail : ''}`);
import { seedBusy } from './seed-busy.mjs';
await seedBusy();

// ---------- the pages each role opens ----------
const Q = '?emulator';
const ROLES = {
  guest: ['/', '/find-a-barber/', '/barber-queue-system/', '/book-a-demo/', '/advice/manage-barber-shop-walk-ins/', '/advice/walk-ins-or-appointments/', '/how-it-works/', '/help/', '/privacy/', '/signin/', '/queue/hampton-vale/', '/try/hampton-vale/', '/account/', '/admin/live/', '/barber/', '/super/', '/admin/reports/', '/agreement/'],
  sam: ['/', '/find-a-barber/', '/account/', '/queue/hampton-vale/', '/admin/live/', '/signin/'],
  newcust: ['/account/'],
  barber: ['/barber/', '/admin/live/', '/admin/reports/'],
  desk: ['/admin/live/', '/admin/live/#settings', '/admin/reports/', '/super/'],
  owner: ['/admin/live/', '/admin/live/#team', '/admin/live/#settings', '/admin/reports/', '/admin/ask/', '/agreement/', '/barber/'],
  co: ['/admin/live/#team'],
  money: ['/admin/reports/', '/admin/live/'],
  super: ['/super/', '/admin/live/', '/admin/reports/', '/admin/', '/admin/ask/', '/admin/reviews/', '/agreement/'],
};
const KIOSK = [['/board/hampton-vale/', [[1920, 1080], [1366, 768], [1280, 720], [3840, 2160], [1080, 1920]]], ['/poster/hampton-vale/', [[794, 1123], [390, 844]]]];

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-sandbox', '--mute-audio', '--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessSendPreflights,BlockInsecurePrivateNetworkRequests'], protocolTimeout: 90000 });
const serve = async (page, errs, tag) => {
  page.on('pageerror', (e) => errs.push(`${tag} ${page.url()}: ${e.message} @ ${(e.stack||'').split('\n').slice(1,3).join(' ')}`));
  page.on('dialog', (d) => d.dismiss());
  await page.setRequestInterception(true);
  page.on('request', async (req) => {
    const u = new URL(req.url());
    if (u.origin !== ORIGIN) return req.continue();
    let f = path.join(DIST, decodeURIComponent(u.pathname));
    if (u.pathname.endsWith('/')) f = path.join(f, 'index.html');
    try { await stat(f); req.respond({ status: 200, contentType: MIME[path.extname(f)] ?? 'application/octet-stream', body: await readFile(f) }); }
    catch { req.respond({ status: 404, contentType: 'text/html', body: '<h1>Not found</h1>' }); }
  });
};

// Everything a person sees as a separate thing: text blocks, controls and pictures.
const inspect = () => {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return null;
      if (e.tagName === 'DIALOG' && !e.open) return null;
      if (e.tagName === 'DETAILS' && !e.open && !el.closest('summary')) return null;
      if (e.classList?.contains('staff-toast') || e.classList?.contains('sr') || e.classList?.contains('skip')) return null;
      if (cs.position === 'fixed' || (cs.position === 'sticky' && cs.bottom !== 'auto')) return null; // the tab bar, action docks and messages float by design (solid backgrounds)
    }
    if (el.closest('[aria-hidden="true"]') && el.tagName !== 'IMG') return null;
    return r;
  };
  const sel = 'a, button, input, select, textarea, h1, h2, h3, h4, p, label, img, summary, small, .u-chip, .u-num, li > b, td, th, dt, dd';
  const items = [...document.querySelectorAll(sel)].map((el) => ({ el, r: vis(el) })).filter((x) => x.r && !x.el.closest('.cq-hd__menu[hidden]'));
  const overlaps = [];
  const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}“${(el.textContent || el.getAttribute('aria-label') || el.getAttribute('alt') || '').trim().replace(/\s+/g, ' ').slice(0, 28)}”`;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      if (a.el.closest('[data-collage]') && a.el.closest('[data-collage]') === b.el.closest('[data-collage]')) continue; // pictures laid over one another on purpose
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w > 3 && h > 3) overlaps.push(`${name(a.el)} × ${name(b.el)} (${Math.round(w)}×${Math.round(h)})`);
    }
  }
  const spill = [...document.querySelectorAll('button, a.u-btn, .u-btn, .cq-btn')].filter((el) => vis(el) && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'hidden').map(name);
  const sc = document.scrollingElement;
  return { wide: sc.scrollWidth - window.innerWidth, overlaps: overlaps.slice(0, 6), count: overlaps.length, spill: spill.slice(0, 4) };
};

let shots = 0;
const check = async (page, label, file) => {
  await sleep(250);
  const r = await page.evaluate(inspect);
  ok(r.wide <= 1, `${label}: no sideways scrolling`, `${r.wide}px too wide`);
  ok(r.count === 0, `${label}: nothing overlaps`, `${r.count}: ${r.overlaps.join(' | ')}`);
  ok(r.spill.length === 0, `${label}: button text fits`, r.spill.join(' | '));
  if (file) { await page.screenshot({ path: `${OUT}/${file}.png`, fullPage: false }); shots++; }
};

const errs = [];
const signInAs = async (ctx, who) => {
  const page = await ctx.newPage();
  await serve(page, errs, `signin-${who}`);
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(`${ORIGIN}/signin/${Q}`, { waitUntil: 'load' });
  await page.waitForSelector('#si-form input[name=email]', { timeout: 15000 });
  await page.$eval('#si-form input[name=email]', (el, v) => { el.value = v; }, `${who}@layout.test`);
  await page.$eval('#si-form input[name=password]', (el) => { el.value = 'test-pass-1'; });
  await page.$eval('#si-form', (f) => f.requestSubmit());
  await page.waitForNavigation({ timeout: 20000 }).catch(() => {});
  await sleep(1500);
  const landed = new URL(page.url()).pathname;
  await page.close();
  return landed;
};

const HOME = { sam: '/account/', newcust: '/account/', barber: '/barber/', desk: '/admin/live/', owner: '/admin/live/', co: '/admin/live/', money: '/admin/reports/', super: '/super/' };
try {
  const only = process.env.LAYOUT_ROLES?.split(',');
  for (const [who, pages] of Object.entries(ROLES)) {
    if (only && !only.includes(who)) continue;
    const ctx = await browser.createBrowserContext();
    if (who !== 'guest') {
      const landed = await signInAs(ctx, who);
      ok(landed === HOME[who], `${who}: signing in lands on their home (${HOME[who]})`, `landed on ${landed}`);
    }
    const page = await ctx.newPage();
    await serve(page, errs, who);
    for (const p of pages) {
      const [pathPart, hash = ''] = p.split('#');
      for (const w of WIDTHS) {
        await page.setViewport({ width: w, height: w < 700 ? 800 : w < 1100 ? 1000 : 900 });
        const go = () => page.goto(`${ORIGIN}${pathPart}${Q}${hash ? '#' + hash : ''}`, { waitUntil: 'load' });
        await go().catch(async () => { await sleep(800); await go(); });
        await sleep(who === 'guest' ? 1200 : 2600);
        const file = `${who}${pathPart.replace(/[/#]+/g, '-').replace(/-$/, '') || '-home'}${hash ? '-' + hash : ''}-${w}`;
        await check(page, `${who} ${p} @${w}`, file);
      }
    }
    await ctx.close();
  }
  // The shop TV and the door poster: their own screens, no site header.
  if (!only || only.includes('kiosk')) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await serve(page, errs, 'kiosk');
  for (const [p, sizes] of KIOSK) for (const [w, h] of sizes) {
    await page.setViewport({ width: w, height: h });
    await page.goto(`${ORIGIN}${p}${Q}`, { waitUntil: 'load' });
    await sleep(3000);
    await check(page, `${p} @${w}×${h}`, `kiosk${p.replace(/\//g, '-').replace(/-$/, '')}-${w}x${h}`);
    if (p.startsWith('/board/')) {
      const fits = await page.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight + 1);
      ok(fits, `${p} @${w}×${h}: the TV fits the screen without scrolling`);
    }
  }
  }
} catch (e) { ok(false, 'CRASH', String(e?.stack ?? e).slice(0, 500)); }
ok(errs.length === 0, 'no script errors on any page', errs.slice(0, 8).join(' | '));
await browser.close();
const fails = res.filter((r) => !r.startsWith('PASS'));
console.log(fails.join('\n'));
console.log(`\n${res.length - fails.length} of ${res.length} passed · ${shots} screenshots in ${OUT}`);
process.exit(fails.length ? 1 : 0);
