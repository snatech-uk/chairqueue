// Every role, the way a demo goes: the super admin, a shop owner, the front desk, a barber and
// a customer, each on the screen they really use (laptop or phone), against the Firebase
// emulators (never the real project). It checks that each screen says which role is signed
// in and offers only that role's things, that the loyalty card is easy to find and gets
// stamped, and that customers can choose any arrival time and any alert time.
//   npm run build && npm run test:roles      (pictures of every screen go in .check/roles/)
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, signIn, newAccount, confirmEmail, readBoard, PHONE, LAPTOP } from './harness.mjs';
import { seed as put, seedBusiness, seedPlatform, seedShop, seedStaff, seedSuper, shopIs, url } from './where.mjs';

const OUT = path.resolve(process.argv[2] ?? '.check', 'roles');
await mkdir(OUT, { recursive: true });
const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const enc = (v) => typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) };
const read = async (p) => { const d = await (await fetch(url(p), { headers: ADMIN })).json(); return d.fields ?? null; };
const shot = (pg, name) => pg.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
// The site header names who is signed in and their role, on every page.
const bar = (pg) => txt(pg, '[data-hd-me]');
const now = Date.now();

// ---------- the people ----------
const uidOf = async (email) => (await (await newAccount(email)).json()).localId;
const superUid = await uidOf('super@test.local');
await seedPlatform(superUid, { 'hampton-vale': { loyalty: 6, offer: 10, tryOn: 0 } });
const staff = { 'owner@shop.test': ['Ali', 'admin', ''], 'desk@shop.test': ['Desk', 'desk', ''], 'barber@shop.test': ['Jay', 'barber', 'b1'] };
for (const [email, [name, role, b]] of Object.entries(staff)) await seedStaff(await uidOf(email), { email, name, shop: 'hampton-vale', b, role, at: now });

const browser = await launch();
try {
  // ---------- super admin (laptop, then phone) ----------
  const S = await open(await browser.createBrowserContext(), '/super/?emulator', LAPTOP, 'super');
  await signIn(S, '#su-signin', 'super@test.local');
  ok(await waitText(S, '[data-hd-me]', /Super admin/), 'super admin: the header says Super admin', await bar(S));
  ok(await waitText(S, '[data-shop="hampton-vale"] [data-feats]', /Loyalty card On: 6 paid haircuts, then 1 free/), 'super admin: the loyalty card shows as on, at a glance', await txt(S, '[data-shop="hampton-vale"] [data-feats]'));
  ok(/First-visit discount 10% off/.test(await txt(S, '[data-shop="hampton-vale"] [data-feats]')) && /Haircut try-on Off/.test(await txt(S, '[data-shop="hampton-vale"] [data-feats]')), 'super admin: the discount is on and try-on is off');
  await shot(S, '1-super-admin-laptop');
  await tap(S, '[data-shop="hampton-vale"] [data-edit-feats]');
  await sleep(600);
  ok(await S.$eval('[data-shop="hampton-vale"] .u-sshop__edit', (d) => d.open), 'super admin: tapping a feature opens the shop’s switches');
  await S.setViewport(PHONE);
  await sleep(500);
  await shot(S, '1-super-admin-phone');

  // ---------- shop owner (laptop) ----------
  const O = await open(await browser.createBrowserContext(), '/admin/live/?emulator', LAPTOP, 'shop-owner');
  await signIn(O, '#qd-signin', 'owner@shop.test');
  ok(await waitText(O, '[data-hd-me]', /Ali\s*Shop owner/), 'shop owner: the header says Ali, Shop owner', await bar(O));
  ok(await waitText(O, '[data-banner]', /not open yet/), 'shop owner: is told today’s queue is not open');
  await tap(O, '[data-open]');
  ok(await waitText(O, '#qd-status', /Live/), 'shop owner: opens today’s queue', await txt(O, '#qd-status'));
  ok(await O.$eval('[data-reports-link]', (a) => !a.hidden), 'shop owner: can see Reports');
  await tap(O, '[data-view-link="settings"]');
  ok(await waitText(O, '[data-desk-feats]', /Loyalty card On: 6 paid haircuts, then the next one is free/), 'shop owner: Settings shows the loyalty card is on and how it works', await txt(O, '[data-desk-feats]'));
  await shot(O, '2-shop-owner-settings-laptop');
  await tap(O, '[data-view-link="team"]');
  ok(await O.waitForSelector('[data-logins]:not([hidden])', { timeout: 10000 }).then(() => true, () => false), 'shop owner: can manage staff logins');
  await shot(O, '2-shop-owner-barbers-laptop');
  await tap(O, '[data-view-link="queue"]');
  await O.setViewport(PHONE);
  await sleep(500);
  await shot(O, '2-shop-owner-phone');

  // ---------- front desk (laptop) ----------
  const D = await open(await browser.createBrowserContext(), '/admin/live/?emulator', LAPTOP, 'desk');
  await signIn(D, '#qd-signin', 'desk@shop.test');
  ok(await waitText(D, '[data-hd-me]', /Desk\s*Front desk/), 'front desk: the header says Front desk', await bar(D));
  ok(await D.$eval('[data-reports-link]', (a) => a.hidden), 'front desk: does not see Reports');
  await setValue(D, '[data-add] input', 'Walk-in Will');
  await submit(D, '[data-add]');
  ok(await waitText(D, '[data-queue]', /Walk-in Will/), 'front desk: adds a walk-in', await txt(D, '[data-queue]'));
  await shot(D, '3-front-desk-laptop');
  const DR = await open(await browser.createBrowserContext(), '/admin/reports/?emulator', LAPTOP, 'desk-reports');
  await signIn(DR, '#rp-signin', 'desk@shop.test').catch(() => {});
  await sleep(4000);
  ok(!/£\d/.test(await txt(DR, 'main')), 'front desk: the takings page shows no money', (await txt(DR, 'main')).slice(0, 200));
  await shot(DR, '3-front-desk-reports-refused');

  // ---------- barber (phone) ----------
  const B = await open(await browser.createBrowserContext(), '/barber/?shop=hampton-vale&emulator', PHONE, 'barber');
  await signIn(B, '#bp-signin', 'barber@shop.test');
  ok(await waitText(B, '[data-hd-me]', /Jay\s*Barber/), 'barber: the header says Jay, Barber', await bar(B));
  await shot(B, '4-barber-phone');
  const BS = await open(await browser.createBrowserContext(), '/super/?emulator', PHONE, 'barber-super');
  await signIn(BS, '#su-signin', 'barber@shop.test');
  await sleep(4000);
  ok(await BS.$eval('[data-body]', (b) => b.hidden || !b.offsetParent).catch(() => true), 'barber: Super admin stays closed to a barber');
  ok(await waitText(BS, '.cq-guard', /super admin/i), 'barber: Super admin shows a clear “not for your role” page', await txt(BS, 'main'));

  // ---------- customer (phone) ----------
  const C = await open(await browser.createBrowserContext(), '/queue/hampton-vale/?emulator', PHONE, 'customer');
  ok(await waitText(C, '[data-loyal]', /Loyalty card: after 6 paid haircuts, the next one is free/), 'customer: the queue page says the shop has a loyalty card', await txt(C, '[data-loyal]'));
  await C.waitForSelector('[data-join]:not([disabled])', { timeout: 15000 });
  await tap(C, '[data-join]');
  await C.waitForSelector('#join-dialog [data-step="signin"]:not([hidden])', { timeout: 15000 });
  await tap(C, '#join-dialog [data-si="mode"]');
  await setValue(C, '#join-dialog [data-si-form] input[name=email]', 'sam@test.local');
  await setValue(C, '#join-dialog [data-si-form] input[name=password]', 'test-pass-1');
  await submit(C, '#join-dialog [data-si-form]');
  await confirmEmail(C, 'sam@test.local', '#join-dialog');
  await C.waitForSelector('#join-dialog [data-step="profile"]:not([hidden])', { timeout: 15000 });
  await setValue(C, '[data-profile-form] input[name=name]', 'Sam');
  await setValue(C, '[data-profile-form] input[name=mobile]', '07700 900123');
  await submit(C, '[data-profile-form]');
  await C.waitForSelector('#join-dialog [data-step="join"]:not([hidden])', { timeout: 15000 });
  ok(/45 min/.test(await txt(C, '[data-join-form]')) && /1 hour/.test(await txt(C, '[data-join-form]')) && /Other/.test(await txt(C, '[data-join-form]')), 'customer: can say 45 minutes, 1 hour or any other time');
  await C.$eval('[data-join-form] input[name=eta][value=other]', (i) => { i.checked = true; i.dispatchEvent(new Event('change', { bubbles: true })); });
  ok(await C.$eval('[data-eta-other]', (e) => !e.hidden), 'customer: “Other” opens a box for the minutes');
  await setValue(C, '[data-join-form] input[name=etaOther]', '500');
  await submit(C, '[data-join-form]');
  ok(await waitText(C, '[data-join-error]', /1 to 180/), 'customer: more than 3 hours is refused with a clear message', await txt(C, '[data-join-error]'));
  await setValue(C, '[data-join-form] input[name=etaOther]', '75');
  await shot(C, '5-customer-join-phone');
  await submit(C, '[data-join-form]');
  ok(await waitText(C, '[data-ticket]', /Your number 2/), 'customer: gets number 2', (await txt(C, '[data-ticket]')).slice(0, 160));
  const sam = Object.entries((await readBoard())?.t ?? {}).find(([, k]) => k.src === 'web');
  ok(sam?.[1].eta === 75, 'customer: the shop holds the place for 75 minutes away', JSON.stringify(sam?.[1]));
  // Turn alerts: the customer picks when the first one comes.
  const hasAlerts = await C.$('[data-alerts]');
  if (hasAlerts) {
    ok(/about 20 minutes to your turn/.test(await txt(C, '[data-alerts]')), 'alerts: 20 minutes unless the customer chooses', await txt(C, '[data-alerts]'));
    await tap(C, '[data-lead="45"]');
    ok(await waitText(C, '[data-alerts]', /about 45 minutes to your turn, again at about 10 minutes/), 'alerts: choosing 45 minutes changes the promise', await txt(C, '[data-alerts]'));
    await setValue(C, '[data-lead-own]', '90');
    ok(await waitText(C, '[data-alerts]', /about 90 minutes to your turn/), 'alerts: any time can be typed, e.g. 90 minutes', await txt(C, '[data-alerts]'));
    await setValue(C, '[data-lead-own]', '5');
    ok(await waitText(C, '[data-alerts]', /about 5 minutes to your turn, when you’re next/), 'alerts: a short time skips the 10-minute reminder', await txt(C, '[data-alerts]'));
  } else ok(false, 'alerts: the ticket offers turn alerts');
  await shot(C, '5-customer-ticket-phone');

  // The customer joins the loyalty card on their account page.
  const A = await C.browserContext().newPage();
  await A.setViewport(PHONE);
  await C.close();
  const CA = await open(A.browserContext(), '/account/?emulator', PHONE, 'customer-account');
  await A.close();
  ok(await waitText(CA, '[data-loyal]', /Join the loyalty card/, 20000), 'customer: My account offers the loyalty card', (await txt(CA, '[data-loyal]')).slice(0, 200));
  await tap(CA, '[data-loyal-join]');
  ok(await waitText(CA, '[data-loyal]', /0 of 6|You have joined/), 'customer: joins the loyalty card', (await txt(CA, '[data-loyal]')).slice(0, 200));
  await shot(CA, '5-customer-account-loyalty-phone');

  // ---------- the visit: arrive, called by the barber, finished at the desk ----------
  const Q = await open(CA.browserContext(), '/queue/hampton-vale/?emulator', PHONE, 'customer-2');
  await Q.waitForSelector('[data-here]', { timeout: 15000 });
  // "I'm here" checks the phone is at the shop; away from it, the desk marks them arrived.
  await tap(Q, '[data-here]');
  await sleep(1500);
  ok(/at the shop|desk|door/i.test(await txt(Q, '[data-ticket]')), 'customer: “I’m here” away from the shop says to ask the desk or scan the door code', (await txt(Q, '[data-ticket]')).slice(0, 240));
  await D.waitForSelector(`[data-arrived="${sam[0]}"]`, { timeout: 10000 });
  await tap(D, `[data-arrived="${sam[0]}"]`);
  ok(await waitText(Q, '[data-ticket]', /Take a seat/, 15000), 'front desk: marks the customer arrived, and their phone says take a seat', (await txt(Q, '[data-ticket]')).slice(0, 160));
  // Walk-in Will (number 1) goes to barber 2 at the desk; the barber then calls Sam (number 2).
  await tap(D, '[data-call="b2"]');
  await sleep(1500);
  if (await B.$('[data-me="b1"]')) { await tap(B, '[data-me="b1"]'); await sleep(1000); }
  if (await B.$('[data-shift="on"]')) { await tap(B, '[data-shift="on"]'); await sleep(1500); }
  const onShift = await waitText(B, '[data-chair]', /Sam|Call/, 10000);
  if (!onShift) { console.log('STAFF', JSON.stringify((await readBoard())?.staff), await B.evaluate(() => [...document.querySelectorAll('[data-shift]')].map((b) => b.outerHTML + (b.getBoundingClientRect().height)).join(' || '))); await shot(B, 'debug-barber'); console.log('BARBER STATUS', await txt(B, '#bp-status'), '|', await txt(B, 'main')); }
  ok(onShift, 'barber: on shift, Sam is next for them', (await txt(B, '[data-chair]')).slice(0, 160));
  await tap(B, '[data-call]');
  ok(await waitText(Q, '[data-ticket]', /your turn/i, 15000), 'customer: is told it is their turn', (await txt(Q, '[data-ticket]')).slice(0, 160));
  await B.waitForSelector('[data-finish]', { timeout: 15000 });
  await shot(B, '4-barber-calling-phone');
  await tap(B, '[data-finish]');
  await B.waitForSelector('dialog.pay[open]', { timeout: 10000 });
  ok(/Loyalty card: 0 of 6/.test(await txt(B, 'dialog.pay')), 'barber: the payment screen shows the loyalty card', (await txt(B, 'dialog.pay')).slice(0, 300));
  await shot(B, '4-barber-payment-loyalty-phone');
  await tap(B, '.pay [data-svc="0"]');
  await tap(B, '.pay [data-pay="cash"]');
  await tap(B, '.pay [data-save]');
  await sleep(2500);
  const samUid = sam?.[0];
  const card = samUid ? await read(`boards/hampton-vale/loyalty/${samUid}`) : null;
  ok(card && Number(card.stamps?.integerValue) === 1, 'loyalty: the paid cut stamps the card (1 of 6)', JSON.stringify(card));
  const CA2 = await open(CA.browserContext(), '/account/?emulator', PHONE, 'customer-account-2');
  ok(await waitText(CA2, '[data-loyal]', /1 of 6/, 20000), 'customer: My account shows 1 of 6 and the visit', (await txt(CA2, '[data-loyal]')).slice(0, 200));
  await shot(CA2, '5-customer-account-after-visit-phone');
} catch (e) {
  ok(false, 'CRASH', String(e?.stack ?? e).slice(0, 400));
}
await browser.close();
process.exit(report());
