// Every shop has its own price list, and the super admin can see the site as anyone else does.
// Against the Firebase emulators (never the real project):
//   npm run build && npm run test:prices      (pictures go in .check/prices/)
// It checks that:
//   - the super admin picks which shop's prices to edit, or the default template;
//   - publishing a shop's list saves it under that shop only (Hampton's also keeps its older copy);
//   - the shop owner edits only their own shop's list, and the front desk cannot open prices;
//   - the shop's customer page shows that shop's prices;
//   - View as: the super admin sees the front desk's and a customer's screens, with the red
//     bar, and comes back to Super admin with "Stop viewing as".
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { launch, open, ok, report, sleep, txt, tap, setValue, waitText, signIn, newAccount, LAPTOP, PHONE } from './harness.mjs';

const OUT = path.resolve(process.argv[2] ?? '.check', 'prices');
await mkdir(OUT, { recursive: true });
const DOCS = 'http://127.0.0.1:8080/v1/projects/hampton-barbers/databases/(default)/documents';
const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const enc = (v) => typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) };
const put = (p, data) => fetch(`${DOCS}/${p}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) }) });
const json = async (p) => (await (await fetch(`${DOCS}/${p}`, { headers: ADMIN })).json()).fields?.json?.stringValue ?? '';
const shot = (pg, name) => pg.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
const now = Date.now();

const uidOf = async (email) => (await (await newAccount(email)).json()).localId;
const superUid = await uidOf('super@test.local');
await put('site/owner', { uid: superUid });
await put('shops/hampton-vale', { status: 'live', queue: 1, name: 'Hampton Barbers' });
await put(`staff/${await uidOf('owner@shop.test')}`, { email: 'owner@shop.test', name: 'Ali', shop: 'hampton-vale', b: '', role: 'admin', at: now });
await put(`staff/${await uidOf('desk@shop.test')}`, { email: 'desk@shop.test', name: 'Desk', shop: 'hampton-vale', b: '', role: 'desk', at: now });

const waitFor = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(300); } return false; };
const browser = await launch();
try {
  // ---------- the super admin picks a shop ----------
  const S = await open(await browser.createBrowserContext(), '/admin/?emulator', LAPTOP, 'super-prices');
  await signIn(S, '#signin', 'super@test.local');
  ok(await waitText(S, '[data-adm-title]', /Prices: Hampton Barbers/), 'super admin: the prices page opens on a shop, named in the title', await txt(S, '[data-adm-title]'));
  ok(await S.$eval('[data-pick]', (e) => !e.hidden), 'super admin: can pick which shop (or the template)');
  ok(/Default template/.test(await txt(S, '[data-adm-shop]')), 'super admin: the default template is in the list');
  await S.waitForSelector('#editor .item input[data-f="price"]');
  await setValue(S, '#editor .item input[data-f="price"]', '£99');
  await tap(S, '#publish');
  ok(await waitFor(async () => (await json('menus/hampton-vale')).includes('£99')), 'publishing saves the list under that shop');
  ok(await waitFor(async () => ((await json('site/menu')) ?? '').includes('£99')), 'Hampton’s older list is kept in step for its own website');
  await shot(S, '1-super-shop-prices');

  await S.select('[data-adm-shop]', '__template__');
  ok(await waitText(S, '[data-adm-title]', /default template/) && await waitText(S, '#status', /template/), 'super admin: switches to the default template', await txt(S, '#status'));
  ok(await S.$eval('section.cat[aria-labelledby="visit-settings-title"]', (e) => e.hidden), 'the template has no special dates or notice');
  ok(!/£99/.test(await S.$eval('#editor', (e) => [...e.querySelectorAll('input')].map((i) => i.value).join(' '))), 'the template is separate from the shop’s list');
  await setValue(S, '#editor .item input[data-f="price"]', '£18');
  await tap(S, '#publish');
  ok(await waitFor(async () => (await json('site/template')).includes('£18')), 'publishing the template saves it');
  ok((await json('menus/hampton-vale')).includes('£99') && !(await json('menus/hampton-vale')).includes('£18'), 'changing the template does not change any shop’s prices');
  await shot(S, '2-super-template');

  // ---------- the shop owner: their own shop only ----------
  const O = await open(await browser.createBrowserContext(), '/admin/?shop=__template__&emulator', LAPTOP, 'owner-prices');
  await signIn(O, '#signin', 'owner@shop.test');
  ok(await waitText(O, '[data-adm-title]', /Prices: Hampton Barbers/), 'shop owner: always opens their own shop’s prices, whatever the address says', await txt(O, '[data-adm-title]'));
  ok(await O.$eval('[data-pick]', (e) => e.hidden), 'shop owner: no shop picker');
  ok(/Prices/.test(await txt(O, '[data-hd-nav]')), 'shop owner: Prices is in their menu');
  await O.waitForSelector('#editor .item input[data-f="price"]');
  ok(await O.$eval('#editor .item input[data-f="price"]', (e) => e.value) === '£99', 'shop owner: sees their shop’s published list');
  await shot(O, '3-owner-prices');

  const D = await open(await browser.createBrowserContext(), '/admin/?emulator', LAPTOP, 'desk-prices');
  await signIn(D, '#signin', 'desk@shop.test');
  ok(await waitText(D, 'main', /This page is for people who manage the shop’s prices|cannot change prices/), 'front desk: prices are not theirs to change', (await txt(D, 'main')).slice(0, 160));

  // ---------- the customer page shows the shop's own prices ----------
  const C = await open(await browser.createBrowserContext(), '/queue/hampton-vale/?emulator', PHONE, 'cust-prices');
  ok(await waitText(C, '[data-prices]', /£99/), 'customer page: shows the shop’s own prices', (await txt(C, '[data-prices]')).slice(0, 120));
  await shot(C, '4-customer-prices');

  // ---------- View as ----------
  const V = await open(await browser.createBrowserContext(), '/super/?emulator', LAPTOP, 'viewas');
  await signIn(V, '#su-signin', 'super@test.local');
  ok(await waitText(V, '[data-va-list]', /Front desk/), 'View as: lists the roles at the shop');
  ok(await waitText(V, '[data-va-list]', /Ali/), 'View as: lists each person on the shop’s team');
  await shot(V, '5-view-as-panel');
  const deskBtn = await V.$$eval('[data-va]', (bs) => bs.findIndex((b) => /^Front desk/.test(b.textContent.trim())));
  await Promise.all([V.waitForNavigation({ timeout: 20000 }), tap(V, `[data-va="${deskBtn}"]`)]);
  await sleep(1500);
  ok(/\/admin\/live\//.test(V.url()), 'View as front desk: opens the queue desk', V.url());
  ok(await waitText(V, '[data-viewas-bar]', /Viewing as Front desk · Hampton Barbers/), 'View as: the red bar says whose view this is', await txt(V, '[data-viewas-bar]'));
  ok(await waitText(V, '[data-hd-me]', /Front desk/), 'View as: the header shows the front desk', await txt(V, '[data-hd-me]'));
  ok(!/Takings/.test(await txt(V, '[data-hd-nav]')), 'View as front desk: no takings in the menu, as for the real front desk');
  await shot(V, '6-viewing-as-desk');
  await Promise.all([V.waitForNavigation({ timeout: 20000 }), tap(V, '[data-viewas-stop]')]);
  await sleep(1500);
  ok(/\/super\//.test(V.url()) && await waitText(V, '[data-hd-me]', /Super admin/), 'Stop viewing as: back to Super admin', await txt(V, '[data-hd-me]'));
  ok(!(await V.$('[data-viewas-bar]')), 'Stop viewing as: the red bar is gone');

  await V.waitForSelector('[data-va="0"]');
  await Promise.all([V.waitForNavigation({ timeout: 20000 }), tap(V, '[data-va="0"]')]);
  await sleep(1500);
  ok(/\/queue\/hampton-vale\//.test(V.url()), 'View as a customer: opens the shop’s customer page', V.url());
  ok(await waitText(V, '[data-viewas-bar]', /a customer/), 'View as a customer: the red bar shows');
  await shot(V, '7-viewing-as-customer');
  // Opening Super admin again ends View as by itself.
  await V.goto(V.url().replace(/\/queue\/hampton-vale\/.*$/, '/super/?emulator'), { waitUntil: 'load' });
  ok(await waitText(V, '[data-hd-me]', /Super admin/), 'opening Super admin ends View as', await txt(V, '[data-hd-me]'));
} finally {
  await browser.close();
}
process.exit(report());
