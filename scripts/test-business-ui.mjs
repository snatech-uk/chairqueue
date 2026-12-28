// Businesses on the Super admin screen, and a shop's own website reading its ChairQueue data,
// against the Firebase emulators (never the real project):
//   npm run build && npm run test:business-ui      (pictures go in .check/business/)
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { launch, open, ok, report, sleep, txt, setValue, submit, waitText, signIn, newAccount, LAPTOP, PHONE } from './harness.mjs';
import { seed as put, seedBusiness, seedPlatform, seedShop, seedStaff, seedSuper, shopIs, url } from './where.mjs';

const OUT = path.resolve(process.argv[2] ?? '.check', 'business');
await mkdir(OUT, { recursive: true });
const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const enc = (v) => typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) };
const field = async (p, f) => (await (await fetch(url(p), { headers: ADMIN })).json()).fields?.[f]?.stringValue ?? '';
const shot = (pg, name) => pg.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
const waitFor = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(300); } return false; };
const now = Date.now();

const superUid = (await (await newAccount('super@test.local')).json()).localId;
shopIs('kings-orton', 'kings-barbers-ltd');
await seedPlatform(superUid, { 'hampton-vale': { status: 'live', queue: 1, name: 'Hampton Barbers', place: '110 Four Chimneys Crescent', phone: '01733 247848', hours: '', directionsUrl: '', updatedAt: now } });
await put('menus/hampton-vale', { json: JSON.stringify([{ name: 'Cuts', items: [{ name: 'Gents Cut', price: '£19', note: '' }] }]), visit: JSON.stringify({ notice: 'Closed for training on Monday', overrides: [{ date: '2099-12-26', open: '10:00', close: '14:00', closed: false }] }), updatedAt: now });

const browser = await launch();
try {
  // ---------- Super admin: businesses ----------
  const S = await open(await browser.createBrowserContext(), '/super/?emulator', LAPTOP, 'super-biz');
  await signIn(S, '#su-signin', 'super@test.local');
  ok(await waitText(S, '[data-biz="hampton-barbers"] [data-biz-name]', /Hampton Barbers/), 'Hampton Barbers shows as a business with its shop', await txt(S, '[data-cards]').then((t) => t.slice(0, 80)));
  await S.$eval('[data-new-biz]', (d) => { d.open = true; });
  await setValue(S, '[data-add-biz] input[name=name]', 'Kings Barbers Ltd');
  ok(await S.$eval('[data-add-biz] input[name=id]', (e) => e.value) === 'kings-barbers-ltd', 'the business id is made from its name');
  await S.select('[data-add-biz] select[name=prices]', 'shared');
  await submit(S, '[data-add-biz]');
  ok(await waitFor(async () => (await field('businesses/kings-barbers-ltd', 'name')) === 'Kings Barbers Ltd'), 'super admin adds a business');
  ok(await field('@kings-barbers-ltd/businesses/kings-barbers-ltd', 'name') === 'Kings Barbers Ltd' && await field('@kings-barbers-ltd/site/owner', 'uid') === superUid, 'and it has a database of its own');
  ok(await waitText(S, '[data-biz-msg]', /Now add its first shop/), 'it then asks for the business’s first shop');
  ok(await S.$eval('[data-biz-pick]', (e) => e.value) === 'kings-barbers-ltd', 'the new business is picked for the next shop');
  await setValue(S, '[data-add-shop] input[name=name]', 'Kings Orton');
  await setValue(S, '[data-add-shop] input[name=id]', 'kings-orton');
  await submit(S, '[data-add-shop]');
  ok(await waitFor(async () => (await field('shops/kings-orton', 'biz')) === 'kings-barbers-ltd'), 'the shop is added under that business');
  ok(await field('@kings-barbers-ltd/shops/kings-orton', 'name') === 'Kings Orton', 'and is in that owner’s database');
  ok(await waitFor(async () => Boolean(await field('menus/kings-orton', 'json'))), 'the new shop gets its own copy of the default price list');
  ok(await waitText(S, '[data-biz="kings-barbers-ltd"]', /Kings Orton/), 'its card shows under the business');
  ok(/one price list for all its shops/.test(await txt(S, '[data-biz="kings-barbers-ltd"] [data-biz-line]')), 'the business shows it uses one price list');
  await setValue(S, '[data-add-shop] input[name=name]', 'No Business');
  await setValue(S, '[data-add-shop] input[name=id]', 'no-business');
  await S.select('[data-biz-pick]', '');
  await submit(S, '[data-add-shop]');
  ok(await waitText(S, '[data-add-msg]', /Choose the business/), 'a shop cannot be added without a business');
  await shot(S, '1-super-businesses');

  // ---------- the shop's own website ----------
  const W = await open(await browser.createBrowserContext(), '/embed/demo.html?shop=hampton-vale&emulator=8080', PHONE, 'website');
  ok(await waitText(W, '[data-cq="prices"]', /Gents Cut £19/), 'the website shows the shop’s prices from ChairQueue', await txt(W, '[data-cq="prices"]'));
  ok(await waitText(W, '[data-cq="name"]', /Hampton Barbers/), 'and its name');
  ok(await waitText(W, '[data-cq="notice"]', /Closed for training/), 'and its notice');
  ok(await waitText(W, '[data-cq="dates"]', /26 Dec/), 'and its special opening dates');
  ok(await waitText(W, '[data-cq="wait"]', /Not opened today|wait|Walk|Busy|cutting/i), 'and the live wait', await txt(W, '[data-cq="wait"]'));
  await shot(W, '2-shop-website');
  await put('menus/hampton-vale', { json: JSON.stringify([{ name: 'Cuts', items: [{ name: 'Gents Cut', price: '£21', note: '' }] }]), updatedAt: now });
  await W.reload({ waitUntil: 'load' });
  ok(await waitText(W, '[data-cq="prices"]', /£21/), 'a newly published price shows on the website, with no rebuild');
  const json = await W.evaluate(() => window.ChairQueue.load('kings-orton'));
  ok(json.business.name === 'Kings Barbers Ltd' && json.business.sharedPrices === true, 'a website built its own way gets the same data as JSON', JSON.stringify(json.business));
} finally {
  await browser.close();
}
process.exit(report());
