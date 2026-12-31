// Walks the sign-in journey the way a real person would, on a phone: a new customer from the
// front page, a returning customer, the owner and a barber. At every step it checks that the
// screen says the step worked and what to do next, and saves a picture of it in .check/.
//   firebase emulators:exec --only auth,firestore --project hampton-barbers "node scripts/test-account.mjs"
import { mkdirSync } from 'node:fs';
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, signIn, newAccount, confirmEmail, PHONE } from './harness.mjs';
import { seedStaff } from './where.mjs';

const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const OUT = '.check';
mkdirSync(OUT, { recursive: true });
const str = (v) => ({ stringValue: v }), int = (v) => ({ integerValue: String(v) });
const shown = (pg, sel) => pg.$eval(sel, (e) => e.getBoundingClientRect().height > 0 && !e.closest('[hidden]')).catch(() => false);
const appears = (pg, sel, ms = 20000) => pg.waitForFunction((s) => { const e = document.querySelector(s); return e && !e.hidden && e.getBoundingClientRect().height > 0; }, { timeout: ms }, sel).then(() => true, () => false);
const fits = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
let n = 0;
const shot = async (pg, name) => { n += 1; await pg.evaluate(() => window.scrollTo(0, 0)); await sleep(350); await pg.screenshot({ path: `${OUT}/walk-${String(n).padStart(2, '0')}-${name}.png` }); };

const browser = await launch();
try {
  // The owner, and one barber login at Kings, as the owner would have set them up.
  const owner = await (await newAccount('owner@test.local')).json();
  const barber = await (await newAccount('omar@test.local', 'barber-pass-1')).json();
  await seedStaff(barber.localId, { email: 'omar@test.local', name: 'Omar', shop: 'kings', b: 'b1', role: 'barber', at: Date.now() });

  // ---------- a new customer, starting on the front page ----------
  const ctx = await browser.createBrowserContext();
  const F = await open(ctx, '/find-a-barber/?emulator', PHONE, 'front');
  ok(/Create my free account/.test(await txt(F, '[data-acct-cta]')), 'new customer: the front page offers "Sign in" and "Create my free account"', await txt(F, '[data-acct]'));
  await shot(F, 'front-page-signed-out');
  const A = await open(ctx, '/account/?emulator', PHONE, 'account');
  ok(await appears(A, '[data-signed-out]') && /Sign in, or create your free account/.test(await txt(A, '[data-signed-out]')) && /need it to take a place in a queue/.test(await txt(A, '[data-signed-out]')), 'new customer: the account page says what the account is for', (await txt(A, '[data-signed-out]')).slice(0, 120));
  ok(!(await shown(A, '[data-hello]')) && !(await shown(A, '[data-details]')) && !(await shown(A, '[data-next]')), 'new customer: nothing else is shown until they sign in');
  await shot(A, 'account-signed-out');
  await tap(A, '[data-si="mode"]');
  await setValue(A, '[data-si-form] input[name=email]', 'pat@test.local');
  await setValue(A, '[data-si-form] input[name=password]', 'customer-pass-1');
  await submit(A, '[data-si-form]');
  ok(await appears(A, '[data-confirm-email]') && /emailed a link to pat@test\.local/.test(await txt(A, '[data-confirm-email]')) && !(await shown(A, '[data-details]')) && !(await shown(A, '[data-next]')) && !(await shown(A, '[data-hello]')), 'new customer: an email account first has to confirm its email, and nothing else can be done yet', await txt(A, '[data-confirm-email]'));
  await tap(A, '[data-confirm="check"]');
  ok(await waitText(A, '[data-confirm-msg]', /Not confirmed yet/), 'new customer: saying the link was pressed when it was not changes nothing', await txt(A, '[data-confirm-msg]'));
  await shot(A, 'confirm-your-email');
  await confirmEmail(A, 'pat@test.local');
  ok(await appears(A, '[data-hello]') && await waitText(A, '[data-hello-title]', /^You are signed in\. One more step$/), 'new customer: after creating the account, the page says "You are signed in. One more step"', await txt(A, '[data-hello-title]'));
  ok(/Signed in as pat@test\.local/.test(await txt(A, '[data-hello-sub]')) && /Add your first name and mobile below, then you can join a queue/.test(await txt(A, '[data-hello-sub]')), 'new customer: and says which account, and exactly what to do next', await txt(A, '[data-hello-sub]'));
  const steps1 = await A.$$eval('[data-steps] li', (ls) => ls.map((l) => `${l.textContent.replace(/\s+/g, ' ').trim()}:${l.className}`).join(' | '));
  ok(/Sign in:is-done/.test(steps1) && /Your details:is-now/.test(steps1) && /Join a queue:$/.test(steps1), 'new customer: three steps show sign-in done, details next, joining still to come', steps1);
  ok(await shown(A, '[data-details]') && /^Step 2: your details$/.test(await txt(A, '[data-details-title]')) && /Save and continue/.test(await txt(A, '[data-save]')) && !(await shown(A, '[data-next]')), 'new customer: the details form is the next thing on the page, labelled step 2');
  ok(!(await shown(A, '[data-signed-out]')) && await fits(A), 'new customer: the sign-in form is gone, and the page fits the phone');
  await shot(A, 'signed-in-one-more-step');
  await submit(A, '[data-details]');
  ok(await waitText(A, '[data-msg]', /Please add your first name/), 'new customer: an empty form is not accepted, with a clear reason', await txt(A, '[data-msg]'));
  await setValue(A, '[data-details] input[name=name]', 'Pat');
  await setValue(A, '[data-details] input[name=mobile]', '07700 900321');
  await submit(A, '[data-details]');
  ok(await waitText(A, '[data-hello-title]', /^Details saved\. You are all set, Pat$/), 'new customer: saving says "Details saved. You are all set, Pat" at the top of the page', await txt(A, '[data-hello-title]'));
  ok(/Pick a barber shop below to join its queue/.test(await txt(A, '[data-hello-sub]')) && await waitText(A, '[data-msg]', /^Saved\. You can now join a queue\.$/), 'new customer: and tells them the next step is to pick a shop', `${await txt(A, '[data-hello-sub]')} | ${await txt(A, '[data-msg]')}`);
  const steps2 = await A.$$eval('[data-steps] li', (ls) => ls.map((l) => `${l.textContent.replace(/\s+/g, ' ').trim()}:${l.className}`).join(' | '));
  ok(/Your details:is-done/.test(steps2) && /Join a queue:is-now/.test(steps2), 'new customer: the steps move on to "Join a queue"', steps2);
  await sleep(900);
  ok(await A.evaluate(() => { const h = document.querySelector('[data-hello]').getBoundingClientRect(); return h.top >= 0 && h.top < window.innerHeight * 0.5; }), 'new customer: the confirmation is on screen after saving, not scrolled out of sight');
  ok(await A.evaluate(() => { const next = document.querySelector('[data-next]'), form = document.querySelector('[data-details]'); return !next.hidden && next.getBoundingClientRect().top < form.getBoundingClientRect().top && next.getBoundingClientRect().top < window.innerHeight; }), 'new customer: the list of shops comes straight after the confirmation, above the details form, without scrolling');
  ok(await A.$eval('[data-msg]', (m) => m.classList.contains('is-ok')) && (await A.evaluate(() => (document.querySelector('main').innerText.match(/Signed in as pat@test\.local/g) ?? []).length)) === 1, 'new customer: the saved message is shown as a success, and "Signed in as" appears once, not twice');
  await shot(A, 'details-saved-all-set');
  ok(await appears(A, '[data-next]') && (await A.$$eval('[data-next] [data-shop]', (ls) => ls.length)) === 3 && /What would you like to do\?/.test(await txt(A, '[data-next]')), 'new customer: "What would you like to do?" lists the three barber shops');
  ok(await waitText(A, '[data-shop="hampton-vale"] [data-n="label"]', /Online queue not started yet/) && /See the queue/.test(await txt(A, '[data-shop="hampton-vale"] [data-n="go"]')), 'new customer: each shop shows its queue status and a button to go there', await txt(A, '[data-shop="hampton-vale"]'));
  await A.evaluate(() => document.querySelector('[data-next]').scrollIntoView({ block: 'start' }));
  await sleep(400);
  n += 1; await A.screenshot({ path: `${OUT}/walk-${String(n).padStart(2, '0')}-what-next-shops.png` });
  const href = await A.$eval('[data-shop="kings"] [data-n="go"]', (a) => a.getAttribute('href'));
  ok(/\/queue\/kings\/$/.test(href), 'new customer: the shop button leads to that shop’s queue page', href);
  const Q = await open(ctx, '/queue/kings/?emulator', PHONE, 'queue-after');
  ok(await waitText(Q, '[data-acct-btn]', /^My account$/), 'new customer: on the shop’s queue page they are still signed in', await txt(Q, '[data-acct-btn]'));
  await shot(Q, 'shop-queue-page-signed-in');
  const F2 = await open(ctx, '/find-a-barber/?emulator', PHONE, 'front-again');
  ok(/Go to my account/.test(await txt(F2, '[data-acct-cta]')), 'new customer: back on the front page, "Sign in" has become "My account"', await txt(F2, '[data-acct]'));
  await shot(F2, 'front-page-signed-in');

  // ---------- the same customer comes back another day ----------
  for (const pg of [F, A, Q, F2]) await pg.close(); // the local emulator allows only a few open connections per browser
  const A2 = await open(ctx, '/account/?emulator&shop=kings', PHONE, 'returning');
  ok(await waitText(A2, '[data-hello-title]', /^You are all set, Pat$/) && /^My details$/.test(await txt(A2, '[data-details-title]')) && /Save my details/.test(await txt(A2, '[data-save]')), 'returning customer: greeted by name, with their details ready to change', await txt(A2, '[data-hello-title]'));
  ok((await A2.$eval('[data-next] [data-shop]', (li) => li.dataset.shop)) === 'kings', 'returning customer: the shop they came from is listed first');
  await setValue(A2, '[data-details] input[name=mobile]', '07700 900999');
  await submit(A2, '[data-details]');
  ok(await waitText(A2, '[data-msg]', /^Saved\. Your details are up to date\.$/) && await waitText(A2, '[data-hello-title]', /^Details saved\. You are all set, Pat$/), 'returning customer: changing a detail is confirmed in words', await txt(A2, '[data-msg]'));
  await tap(A2, '[data-out]');
  ok(await appears(A2, '[data-signed-out]') && await waitText(A2, '[data-status]', /Sign in to see your account/) && !(await shown(A2, '[data-hello]')) && !(await shown(A2, '[data-next]')), 'returning customer: signing out puts the sign-in back and hides everything else');
  const F3 = await open(ctx, '/find-a-barber/?emulator', PHONE, 'front-out');
  ok(/Create my free account/.test(await txt(F3, '[data-acct-cta]')), 'returning customer: and the front page offers a new account again', await txt(F3, '[data-acct-cta]'));

  // ---------- the owner ----------
  const octx = await browser.createBrowserContext();
  const O = await open(octx, '/account/?emulator', PHONE, 'owner');
  await signIn(O, '[data-si-form]');
  ok(await waitText(O, '[data-hello-title]', /^You are signed in as the owner$/) && /Your screens are just below/.test(await txt(O, '[data-hello-sub]')), 'owner: told plainly "You are signed in as the owner"', await txt(O, '[data-hello-title]'));
  const olinks = await O.$$eval('[data-staff-links] a', (as) => as.map((a) => `${a.textContent.trim()}=${a.getAttribute('href').replace(/^.*chairqueue/, '')}`).join(' '));
  ok(olinks === 'Super admin=/super/ Queue desk=/admin/live/ Takings and reports=/admin/reports/ Prices=/admin/ Barber panel=/barber/ Partner agreements=/agreement/', 'owner: gets buttons straight to the owner’s panel, desk, takings, prices and barber panel', olinks);
  ok(!(await shown(O, '[data-details]')) && !(await shown(O, '[data-steps]')) && !(await shown(O, '[data-next]')) && await fits(O), 'owner: is not asked for customer details or shown customer steps');
  ok(!(await shown(O, '[data-delete]')) && await shown(O, '[data-out]') && /^This is the owner’s login, so it cannot be deleted here\.$/.test(await txt(O, '[data-staff-hint]')), 'owner: can sign out, but is not offered "Delete my account", which would lock the owner out');
  await shot(O, 'owner-signed-in');

  // ---------- a barber ----------
  const bctx = await browser.createBrowserContext();
  const B = await open(bctx, '/account/?emulator', PHONE, 'barber');
  await signIn(B, '[data-si-form]', 'omar@test.local', 'barber-pass-1');
  ok(await waitText(B, '[data-hello-title]', /^You are signed in, Omar$/) && /barber at Kings Barbers/.test(await txt(B, '[data-staff-sub]')), 'barber: greeted by name and told which shop the login belongs to', `${await txt(B, '[data-hello-title]')} | ${await txt(B, '[data-staff-sub]')}`);
  const blinks = await B.$$eval('[data-staff-links] a', (as) => as.map((a) => `${a.textContent.trim()}=${a.getAttribute('href').replace(/^.*chairqueue/, '')}`).join(' '));
  ok(blinks === 'My barber panel=/barber/ Queue desk=/admin/live/?shop=kings', 'barber: gets buttons to their barber panel and their own shop’s desk only', blinks);
  ok(!(await shown(B, '[data-details]')) && !(await B.$('[data-staff-links] a[href*="super"]')) && !(await B.$('[data-staff-links] a[href*="reports"]')) && !(await shown(B, '[data-delete]')), 'barber: no customer form, no owner’s panel or takings, and no "Delete my account"');
  await shot(B, 'barber-signed-in');
} finally {
  await browser.close();
}
process.exit(report());
