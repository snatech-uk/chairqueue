// The phone app's own screens, in a phone-sized browser against the Firebase emulators (never the
// real project). The parts only a real phone has (its tab bar, camera, Face ID, alerts) are built and
// opened on an iPhone simulator and an Android emulator by .github/workflows/app.yml.
//   npm run app:build && npm run test:app      (pictures of every screen go in .check/app/)
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, signIn, ORIGIN, PHONE } from './harness.mjs';
import { seedBusy } from './seed-busy.mjs';
import { seedBusiness, seedShop } from './where.mjs';

const OUT = path.resolve(process.argv[2] ?? '.check', 'app');
await mkdir(OUT, { recursive: true });
const { uid, now, put, url, ADMIN } = await seedBusy();
const exists = async (p) => (await fetch(url(p), { headers: ADMIN })).ok;
// A shop added after this copy of the app was made: it has no page of its own in the app.
await seedBusiness('new-town', { name: 'New Town Cuts' });
await seedBusiness('not-ready', { name: 'Not Ready Barbers' });
await seedShop('new-town-cuts', 'new-town', { name: 'New Town Cuts', area: 'New Town', place: '1 High Street, New Town', phone: '', hours: '', directionsUrl: '', status: 'live', queue: 1, loyalty: 0, offer: 0, tryOn: 0, tryCap: 0, website: '', updatedAt: now, lat: 52.6, lng: -0.3 });
await seedShop('not-ready', 'not-ready', { name: 'Not Ready Barbers', area: '', place: '', phone: '', hours: '', directionsUrl: '', status: 'setup', queue: 1, updatedAt: now });
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
await put('boards/new-town-cuts', { v: 2, day, online: true, seq: 0, avg: 20, mode: 'auto', note: '', done: 0, updatedAt: now, call: null, obs: { m: 0, k: 0 }, staff: { b1: { name: 'Zed', chair: 1, on: true, brk: false, done: 0 } }, t: {} });

const shot = (pg, name) => pg.screenshot({ path: `${OUT}/${name}.png` });
const tabs = (pg) => txt(pg, '.cq-testtabs');
const to = async (pg, p) => { await pg.goto(ORIGIN + p, { waitUntil: 'load' }); await sleep(1500); };
const sideways = (pg) => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const browser = await launch();
try {
  // ---------- a visitor who has not signed in ----------
  const ctx = await browser.createBrowserContext();
  await ctx.overridePermissions(ORIGIN, ['geolocation']);
  const V = await open(ctx, '/?emulator', PHONE, 'visitor');
  await V.setGeolocation({ latitude: 52.6, longitude: -0.3, accuracy: 10 });
  ok(await waitText(V, '[data-shops]', /Hampton Barbers.*New Town Cuts/), 'every live shop is listed, including one added since the app was made', await txt(V, '[data-shops]'));
  ok(!/Not Ready/.test(await txt(V, '[data-shops]')), 'a shop still being set up is not listed');
  ok(/Shops My ticket Scan Loyalty More/.test(await tabs(V)), 'the customer tab bar', await tabs(V));
  ok(!(await V.$('.cq-ft')), 'no website footer in the app');
  await shot(V, '1-shops');
  await tap(V, '[data-near]');
  ok(await waitText(V, '[data-shops]', /^New Town Cuts.*You are here.*Hampton Barbers.*miles/), 'nearest first puts the closest shop on top', await txt(V, '[data-shops]'));
  await tap(V, '.ap__shop[href^="/queue/new-town-cuts/"]');
  await sleep(2000);
  ok(await waitText(V, '.u-shopbar', /New Town Cuts/) && await waitText(V, '[data-wait]', /No wait|Walk|free/i), 'the added shop opens, with its own name and queue', `${await txt(V, '.u-shopbar')} / ${await txt(V, '[data-wait]')}`);
  ok(!/any-shop/.test(await V.$eval('main', (m) => m.outerHTML)), 'nothing of the stand-in is left on the page');
  await shot(V, '2-added-shop');
  await to(V, '/app/ticket/?emulator');
  ok(await waitText(V, '[data-none]', /not in a queue today/), 'My ticket says there is none, and what to do');
  await shot(V, '3-no-ticket');
  await to(V, '/app/loyalty/?emulator');
  ok(await waitText(V, '[data-cards]', /After 6 paid haircuts.*Sign in to join/), 'the loyalty cards can be seen before signing in', await txt(V, '[data-cards]'));
  await to(V, '/app/guides/?emulator');
  ok(await V.$$eval('[data-film]', (f) => f.filter((x) => !x.hidden).map((x) => x.dataset.film).join()) === 'customer', 'signed out: only the customers’ film');
  await shot(V, '4-guides');
  await to(V, '/app/more/?emulator');
  ok(/Sign in or create an account/.test(await txt(V, 'main')) && !/Delete my account/.test(await V.$$eval('main li:not([hidden])', (l) => l.map((x) => x.textContent).join())), 'More, signed out');
  for (const p of ['/', '/app/more/', '/privacy/', '/help/', '/signin/']) { await to(V, `${p}?emulator`); ok(await sideways(V) <= 0, `${p} fits the phone`, String(await sideways(V))); }

  // ---------- a customer ----------
  const C = await open(await browser.createBrowserContext(), '/signin/?emulator', PHONE, 'customer');
  await signIn(C, '#si-form', 'sam@layout.test');
  await C.waitForFunction(() => location.pathname === '/account/', { timeout: 15000 }).catch(() => {});
  await sleep(1500);
  await to(C, '/app/ticket/?emulator');
  ok(await waitText(C, '[data-ticket]', /Your number 9/), 'a ticket taken on another phone is found and opened', await txt(C, '[data-ticket]'));
  ok(/Alert me/.test(await txt(C, '[data-alerts]')) && /Share/.test(await txt(C, '[data-ticket]')), 'the ticket offers alerts and sharing', await txt(C, '[data-ticket]'));
  await shot(C, '5-ticket');
  await to(C, '/?emulator');
  ok(await waitText(C, '[data-mine]', /9 .*in line.*Your ticket at Hampton Barbers/), 'the first screen shows the ticket', await txt(C, '[data-mine]'));
  await to(C, '/app/loyalty/?emulator');
  ok(await waitText(C, '[data-cards]', /2 more paid haircuts until a free one/), 'the loyalty card and its stamps', await txt(C, '[data-cards]'));
  await shot(C, '6-loyalty');
  // No internet: the last queue stays on the screen, with a notice.
  await C.setOfflineMode(true);
  await sleep(500);
  ok(await waitText(C, '.cq-offline', /No internet connection/), 'without internet: a plain notice');
  await C.setOfflineMode(false);
  await sleep(800);
  ok(!(await C.$('.cq-offline')), 'back online: the notice goes');

  // ---------- deleting the account ----------
  await to(C, '/app/more/?emulator');
  await shot(C, '7-more');
  await C.evaluate(() => { localStorage.setItem('x', '1'); });
  await to(C, '/account/?emulator#delete');
  ok(await C.waitForSelector('[data-del-dialog][open]', { timeout: 10000 }).then(() => true, () => false), 'Delete my account opens straight on the question');
  await shot(C, '8-delete');
  await submit(C, '[data-del-form]');
  ok(await waitText(C, '[data-status]', /have been deleted/, 20000), 'the account is deleted', `${await txt(C, '[data-del-msg]')} ${await txt(C, '[data-status]')}`);
  ok(!(await exists(`customers/${uid.sam}`)) && !(await exists(`@hampton-barbers/customers/${uid.sam}`)) && !(await exists(`boards/hampton-vale/loyalty/${uid.sam}`)), 'the details and the loyalty card are gone');

  // ---------- the shop owner ----------
  const O = await open(await browser.createBrowserContext(), '/signin/?emulator', PHONE, 'owner');
  await signIn(O, '#si-form', 'owner@layout.test');
  await O.waitForFunction(() => location.pathname === '/admin/live/', { timeout: 15000 }).catch(() => {});
  await sleep(2500);
  ok(/Queue Takings Team My chair More/.test(await tabs(O)), 'the shop owner’s tab bar has their tools', await tabs(O));
  ok(await O.$$eval('.u-tabbar', (x) => x.every((e) => getComputedStyle(e).display === 'none')), 'only one bar at the bottom');
  await shot(O, '9-owner-queue');
  await tap(O, '.cq-testtabs [data-tab="team"]');
  await sleep(700);
  ok(await O.evaluate(() => location.hash === '#team' && document.querySelector('.cq-testtabs [aria-current]')?.dataset.tab === 'team'), 'Team opens from the tab bar and is lit');
  await to(O, '/app/guides/?emulator');
  ok(await O.$$eval('[data-film]', (f) => f.filter((x) => !x.hidden).map((x) => x.dataset.film).sort().join()) === 'customer,shop-owner,staff', 'the shop owner sees the staff and owner films, not the super admin’s');
  await to(O, '/app/more/?emulator');
  ok(/Agreement/.test(await txt(O, '[data-tools]')) && await O.$eval('[data-del]', (e) => e.hidden), 'More lists the rest of the owner’s screens');
  await shot(O, '10-owner-more');
} finally { await browser.close(); }
process.exit(report());
