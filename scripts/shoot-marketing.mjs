// The product pictures on the public website (src/assets/site), taken from the real screens on
// the local emulators with a made-up, tidy Saturday morning. To take them again:
//   npm run build:test
//   HB_ORIGIN=http://127.0.0.1:4599 CHROME_PATH=... sh scripts/emulators.sh "node scripts/shoot-marketing.mjs"
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { DIST, MIME, launch, sleep, setValue } from './harness.mjs';
import { seedBusy } from './seed-busy.mjs';
import { url, ADMIN } from './where.mjs';

const ORIGIN = 'http://127.0.0.1:4599', OUT = path.resolve('src/assets/site');
await mkdir(OUT, { recursive: true });
const { uid, put } = await seedBusy();

// The pictures' clock: the last Saturday, 11:20 in London, whenever they are taken.
const d = new Date(); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 1) % 7 || 7)); d.setUTCHours(11, 20, 0, 0);
const now = d.getTime(), shift = now - Date.now(), min = 60000;
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);

const t = {
  w1: { n: 21, s: 'chair', b: 'b1', at: now - 45 * min, src: 'desk', eta: 0, ct: now - 14 * min },
  w2: { n: 22, s: 'chair', b: 'b2', at: now - 40 * min, src: 'web', eta: 20, ct: now - 9 * min },
  w3: { n: 23, s: 'chair', b: 'b3', at: now - 38 * min, src: 'desk', eta: 0, ct: now - 4 * min },
  w4: { n: 24, s: 'here', at: now - 25 * min, arr: now - 25 * min, src: 'desk', eta: 0 },
  w5: { n: 25, s: 'here', at: now - 22 * min, arr: now - 8 * min, src: 'web', eta: 15 },
  [uid.sam]: { n: 26, s: 'way', at: now - 6 * min, src: 'web', eta: 20 },
  w7: { n: 27, s: 'way', at: now - 3 * min, src: 'web', eta: 30 },
};
const board = { v: 2, day, online: true, seq: 27, avg: 20, mode: 'auto', note: '', done: 20, updatedAt: now, call: null, obs: { m: 0, k: 0 },
  staff: { b1: { name: 'Jay', chair: 1, on: true, brk: false, done: 8 }, b2: { name: 'Omar', chair: 2, on: true, brk: false, done: 7 }, b3: { name: 'Kev', chair: 3, on: true, brk: false, done: 5 } }, t };
await put('boards/hampton-vale', board);
for (const [id, name] of Object.entries({ w1: 'Daniel', w2: 'Marcus', w3: 'Lee', w4: 'Tom', w5: 'Adeel', w7: 'Chris', [uid.sam]: 'Sam' })) await put(`boards/hampton-vale/names/${id}`, { name, at: now });
for (let i = 0; i < 12; i++) await fetch(url(`boards/hampton-vale/sales/s${i}`), { method: 'DELETE', headers: ADMIN });
const cuts = [['Gents Skin Fade', 2000], ['Gents Cut', 1700], ['Children 6 to 15', 1400], ['Gents Skin Fade', 2000], ['Beard Shape Up', 1200]];
for (let i = 0; i < 20; i++) {
  const at = now - (12 + i * 9) * min, b = i < 8 ? 0 : i < 15 ? 1 : 2, [svc, price] = cuts[i % 5];
  await put(`boards/hampton-vale/sales/m${i}`, { shop: 'hampton-vale', day, at, ts: new Date(at).toISOString().replace(/\.\d+Z/, 'Z'), b: `b${b + 1}`, bn: ['Jay', 'Omar', 'Kev'][b], chair: b + 1, n: 20 - i, src: i % 2 ? 'web' : 'desk', svc, price, pay: i % 3 ? 'online' : 'cash', wait: 8 + (i % 5) * 2, mins: 18 + (i % 4) * 2, by: uid.owner });
}

await put('boards/hampton-vale/private/pay', { updatedAt: now, rules: { b1: [{ from: '2026-01-01', pct: 50 }], b2: [{ from: '2026-01-01', pct: 50 }], b3: [{ from: '2026-01-01', pct: 45 }] } });

const browser = await launch();
const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, WIDE = { width: 1280, height: 800, deviceScaleFactor: 1.5 };
async function page(vp, before) {
  const p = await (await browser.createBrowserContext()).newPage();
  await p.setViewport(vp);
  await p.evaluateOnNewDocument((ms) => {
    const Real = Date;
    globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + ms); } static now() { return Real.now() + ms; } };
  }, shift);
  if (before) await p.evaluateOnNewDocument(before.fn, before.arg);
  await p.setRequestInterception(true);
  p.on('request', async (req) => {
    const u = new URL(req.url());
    if (u.origin !== ORIGIN) return req.continue();
    let f = path.join(DIST, decodeURIComponent(u.pathname)); if (u.pathname.endsWith('/')) f = path.join(f, 'index.html');
    try { await stat(f); req.respond({ status: 200, contentType: MIME[path.extname(f)] ?? 'application/octet-stream', body: await readFile(f) }); } catch { req.respond({ status: 404, body: '' }); }
  });
  return p;
}
const go = async (p, to, wait = 3000) => { await p.goto(`${ORIGIN}${to}?emulator`, { waitUntil: 'load' }); await sleep(wait); };
// The figures are made up, so the pictures show a sample shop, never a real one's name, and the
// line saying the takings are the shop's real figures is left out. So are staff reminders.
const sample = (p) => p.evaluate(() => {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.data.replace(/Hampton Barbers/g, 'Your Shop').replace(/Hampton Vale(, Peterborough)?/g, 'High Street').replace(/^(\s*)HB(\s*)$/, '$1YS$2');
    if (t !== n.data) n.data = t;
    if (/real figures/.test(t)) n.parentElement.style.display = 'none';
  }
});
const shot = async (p, name) => { await sample(p); await p.addStyleTag({ content: '.u-guide--slim { display: none !important; }' }); await sleep(200); await p.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };
async function signIn(p, who) {
  await go(p, '/signin/', 1500);
  await setValue(p, '#si-form input[name=email]', `${who}@layout.test`);
  await setValue(p, '#si-form input[name=password]', 'test-pass-1');
  await p.$eval('#si-form', (f) => f.requestSubmit());
  await p.waitForNavigation({ timeout: 15000 }).catch(() => {});
  await sleep(1500);
}
const jobs = {
  async tv() { const p = await page({ width: 1600, height: 900, deviceScaleFactor: 1.25 }); await go(p, '/board/hampton-vale/'); await shot(p, 'shop-tv'); },
  async wait() { const p = await page(PHONE); await go(p, '/queue/hampton-vale/'); await shot(p, 'phone-wait'); },
  async desk() {
    const p = await page(WIDE); await signIn(p, 'desk'); await go(p, '/admin/live/'); await shot(p, 'queue-desk');
    const o = await page(WIDE); await signIn(o, 'owner'); await go(o, '/admin/reports/', 4000); await shot(o, 'takings');
  },
  async barber() { const p = await page(PHONE); await signIn(p, 'barber'); await go(p, '/barber/'); await shot(p, 'phone-barber'); },
};
await Promise.all(Object.entries(jobs).map(([k, f]) => f().catch((e) => console.log('FAIL', k, e.message))));
// The customer's own ticket.
const ticket = { shop: 'hampton-vale', id: uid.sam, name: 'Sam', src: 'cloud', at: now - 6 * min };
const s = await page(PHONE, { fn: (m) => { try { localStorage.setItem('hb-ticket-v2', JSON.stringify(m)); } catch { /* blank page */ } }, arg: ticket });
await signIn(s, 'sam'); await go(s, '/queue/hampton-vale/', 4000); await shot(s, 'phone-ticket');
await browser.close();
