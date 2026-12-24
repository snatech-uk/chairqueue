// Trying to break ChairQueue on purpose, the way real people do by accident: the wrong person
// opening the wrong page, sneaky links, double taps, the back button, refreshing mid-way,
// leaving with unsaved changes, silly input, a stopped queue, a slow phone network and
// co-admins trying to change the shop owner. Runs against the Firebase emulators only.
//   npm run build && npm run test:attack
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, readBoard } from './harness.mjs';
import { seedBusy } from './seed-busy.mjs';

const { uid, DOCS, ADMIN } = await seedBusy();
const Q = '?emulator';
const read = async (p) => (await (await fetch(`${DOCS}/${p}`, { headers: ADMIN })).json());
const list = async (p) => (await (await fetch(`${DOCS}/${p}?pageSize=300`, { headers: ADMIN })).json()).documents ?? [];
const visible = (pg, sel) => pg.$eval(sel, (e) => Boolean(e.offsetParent) && getComputedStyle(e).visibility !== 'hidden').catch(() => false);
const path = (pg) => new URL(pg.url()).pathname;

// Signs in on the one sign-in page and returns where it landed.
async function signInPage(ctx, who, next = '') {
  const pg = await open(ctx, `/signin/${Q}${next ? `&next=${encodeURIComponent(next)}` : ''}`, { width: 1280, height: 900 }, `signin-${who}`);
  await pg.waitForSelector('#si-form input[name=email]', { timeout: 15000 });
  await setValue(pg, '#si-form input[name=email]', `${who}@layout.test`);
  await setValue(pg, '#si-form input[name=password]', 'test-pass-1');
  await Promise.all([pg.waitForNavigation({ timeout: 20000 }).catch(() => {}), submit(pg, '#si-form')]);
  await sleep(1500);
  return pg;
}
const ctxs = {};
const as = async (who) => (ctxs[who] ??= await (async () => { const c = await browser.createBrowserContext(); const p = await signInPage(c, who); await p.close(); return c; })());
const withQ = (p) => { const [a, h] = p.split('#'); return `${a}${a.includes('?') ? '&emulator' : Q}${h ? `#${h}` : ''}`; };
const page = async (who, p, vp = { width: 1280, height: 900 }) => open(who === 'guest' ? await browser.createBrowserContext() : await as(who), withQ(p), vp, who);

const browser = await launch();
try {
  // ---------- 1. The wrong person on the wrong page ----------
  const wrong = [
    ['sam', '/admin/live/', 'a customer on the queue desk'],
    ['sam', '/super/', 'a customer on super admin'],
    ['barber', '/super/', 'a barber on super admin'],
    ['barber', '/admin/reports/', 'a barber on the takings'],
    ['desk', '/admin/reports/', 'the front desk on the takings'],
    ['desk', '/super/', 'the front desk on super admin'],
    ['money', '/barber/', 'a takings-only login on the barber panel'],
    ['owner', '/super/', 'a shop owner on super admin'],
    ['desk', '/admin/', 'the front desk on the price list'],
  ];
  for (const [who, p, label] of wrong) {
    const pg = await page(who, p);
    const shown = await pg.waitForSelector('.cq-guard', { visible: true, timeout: 12000 }).then(() => true, () => false);
    const text = shown ? await txt(pg, '.cq-guard') : (await txt(pg, 'main')).slice(0, 120);
    ok(shown && /Go to/.test(text), `wrong page: ${label} sees a clear "not for you" page with a way home`, text.slice(0, 160));
    ok(!/£\d/.test(await txt(pg, 'main')), `wrong page: ${label} sees no takings`);
    await pg.close();
  }
  // Signed out on a staff page: told to sign in, not a blank page.
  for (const p of ['/admin/live/', '/super/', '/admin/reports/', '/barber/']) {
    const pg = await page('guest', p);
    const form = await pg.waitForSelector('main form input[type=password]', { visible: true, timeout: 12000 }).then(() => true, () => false);
    ok(form || await visible(pg, '.cq-guard'), `signed out: ${p} asks you to sign in`);
    ok(await visible(pg, '[data-hd-signin]'), `signed out: ${p} shows the Sign in button in the header`);
    await pg.browserContext().close();
  }

  // ---------- 2. Sign-in links that try to send people elsewhere ----------
  for (const next of ['https://evil.example/', '//evil.example/x', 'javascript:alert(1)', '/\\evil.example']) {
    const c = await browser.createBrowserContext();
    const pg = await signInPage(c, 'desk', next);
    const u = new URL(pg.url());
    ok(u.origin === new URL(process.env.HB_ORIGIN).origin && path(pg) === '/admin/live/', `sign-in: next=${next} cannot send the front desk off the site`, pg.url());
    await c.close();
  }
  {
    const c = await browser.createBrowserContext();
    const pg = await signInPage(c, 'owner', '/admin/reports/');
    ok(path(pg) === '/admin/reports/', 'sign-in: a safe next page is honoured (owner to the takings)', pg.url());
    await c.close();
  }
  {
    const c = await browser.createBrowserContext();
    const pg = await open(c, `/signin/${Q}`, { width: 390, height: 844 }, 'bad-password');
    await pg.waitForSelector('#si-form input[name=email]');
    await setValue(pg, '#si-form input[name=email]', 'desk@layout.test');
    await setValue(pg, '#si-form input[name=password]', 'wrong-password');
    await submit(pg, '#si-form');
    ok(await waitText(pg, '#si-form, main', /password|not right|wrong|match/i, 10000), 'sign-in: a wrong password says so plainly', (await txt(pg, 'main')).slice(0, 200));
    ok(path(pg) === '/signin/', 'sign-in: and stays on the sign-in page');
    await c.close();
  }

  // ---------- 3. Signing out, then the back button ----------
  {
    const c = await browser.createBrowserContext();
    const pg = await signInPage(c, 'desk');
    ok(await waitText(pg, '[data-hd-me]', /Front desk/), 'header: the front desk sees their name and role', await txt(pg, '[data-hd-me]'));
    await tap(pg, '[data-hd-me]');
    ok(await visible(pg, '[data-hd-out]'), 'header: the account menu has Sign out');
    await Promise.all([pg.waitForNavigation({ timeout: 15000 }).catch(() => {}), tap(pg, '[data-hd-out]')]);
    await sleep(1500);
    ok(await visible(pg, '[data-hd-signin]'), 'sign out: the header shows Sign in again', pg.url());
    await pg.goBack({ waitUntil: 'load' }).catch(() => {});
    await sleep(3000);
    ok(!/Walk-in|Maximilian/.test(await txt(pg, 'main')), 'sign out: the back button does not show the queue any more', (await txt(pg, 'main')).slice(0, 160));
    await c.close();
  }

  // ---------- 3b. A weak connection never changes who someone is ----------
  {
    const c = await browser.createBrowserContext();
    const pg = await signInPage(c, 'desk');
    await waitText(pg, '[data-hd-me]', /Front desk/);
    const cdp = await pg.createCDPSession();
    await cdp.send('Network.enable');
    await cdp.send('Network.setBlockedURLs', { urls: ['*127.0.0.1:8080*'] });
    await pg.reload({ waitUntil: 'load' });
    await sleep(14000); // long enough for a read to give up
    ok(!(await pg.$('.cq-guard')) && !/Customer/.test(await txt(pg, '[data-hd-me]')), 'weak connection: the front desk is not told they are a customer', await txt(pg, '[data-hd-me]'));
    await cdp.send('Network.setBlockedURLs', { urls: [] });
    ok(await waitText(pg, '[data-queue]', /Maximilian|Walk-in/, 40000) && /Front desk/.test(await txt(pg, '[data-hd-me]')), 'weak connection: the desk carries on by itself when the internet returns', (await txt(pg, '[data-queue]')).slice(0, 120));
    await c.close();
  }

  // ---------- 4. Double taps and refreshing ----------
  {
    const D = await page('desk', '/admin/live/');
    await D.waitForSelector('[data-add] input', { timeout: 15000 });
    const before = Object.keys((await readBoard()).t).length;
    await setValue(D, '[data-add] input', 'Double Dan');
    await D.$eval('[data-add]', (f) => { f.requestSubmit(); f.requestSubmit(); f.requestSubmit(); });
    await sleep(3000);
    const after = Object.values((await readBoard()).t);
    ok(after.length === before + 1, 'double tap: pressing Add three times adds one walk-in', `${before} -> ${after.length}`);
    await D.reload({ waitUntil: 'load' });
    ok(await waitText(D, '[data-queue]', /Double Dan/), 'refresh: the walk-in is still there after a refresh');

    // Settings: nothing changes until Save; Save twice saves once; silly numbers refused.
    await D.goto(`${process.env.HB_ORIGIN}/admin/live/${Q}#settings`, { waitUntil: 'load' });
    await D.waitForSelector('[data-settings] input[name=avg]', { visible: true, timeout: 15000 });
    await sleep(1500);
    const avg0 = Number((await readBoard()).avg);
    await setValue(D, '[data-settings] input[name=avg]', '35');
    await sleep(800);
    ok(Number((await readBoard()).avg) === avg0, 'settings: typing a new value changes nothing until Save');
    ok(await waitText(D, '[data-savebar]', /Unsaved changes/), 'settings: the bar says Unsaved changes', await txt(D, '[data-savebar]'));
    await tap(D, '[data-settings-cancel]');
    ok(await D.$eval('[data-settings] input[name=avg]', (i) => i.value) === String(avg0), 'settings: Cancel puts the saved value back');
    await setValue(D, '[data-settings] input[name=avg]', '500');
    await submit(D, '[data-settings]');
    ok(await waitText(D, '[data-savebar]', /5 to 90/), 'settings: 500 minutes per cut is refused with a clear message', await txt(D, '[data-savebar]'));
    await setValue(D, '[data-settings] input[name=avg]', 'abc');
    await submit(D, '[data-settings]');
    ok(Number((await readBoard()).avg) === avg0, 'settings: letters instead of a number save nothing');
    await setValue(D, '[data-settings] input[name=avg]', '25');
    await D.$eval('[data-settings]', (f) => { f.requestSubmit(); f.requestSubmit(); });
    ok(await waitText(D, '[data-savebar]', /Saved|All changes saved/), 'settings: Save works', await txt(D, '[data-savebar]'));
    ok(Number((await readBoard()).avg) === 25, 'settings: the shop now uses 25 minutes', String((await readBoard()).avg));
    // Leaving with unsaved changes asks first.
    await setValue(D, '[data-settings] input[name=note]', 'Closing early today');
    await D.evaluate(() => { window.__asked = 0; window.confirm = () => { window.__asked++; return false; }; });
    await D.$eval('[data-view-link="queue"]', (a) => a.click());
    await sleep(800);
    const asked = await D.evaluate(() => window.__asked > 0);
    ok(asked, 'settings: switching tab with unsaved changes asks first');
    ok(await D.$eval('[data-view="settings"]', (v) => !v.hidden), 'settings: and saying no keeps you on Settings with your typing');
    ok((await readBoard()).note !== 'Closing early today', 'settings: the unsaved note did not go live');
    await D.close();
  }

  // ---------- 5. Team: co-admins and the main shop owner ----------
  {
    const C = await page('co', '/admin/live/#team');
    await C.waitForSelector(`[data-login="${uid.owner}"]`, { timeout: 15000 });
    const ownerRow = await txt(C, `[data-login="${uid.owner}"]`);
    ok(/Managed by ChairQueue/.test(ownerRow) && !(await C.$(`[data-login="${uid.owner}"] [data-edit-login], [data-login="${uid.owner}"] [data-remove-login]`)), 'team: a co-admin gets no Edit or Remove on the main shop owner', ownerRow);
    ok(!(await C.$(`[data-login="${uid.co}"] [data-remove-login]`)), 'team: nobody can remove their own login by accident');
    // Adding a person: double tap Create, a 200-letter name, a takings-only custom role.
    await tap(C, '[data-new-person]');
    await C.waitForSelector('[data-person-dlg][open]');
    await setValue(C, '[data-person-form] input[name=name]', 'A'.repeat(200));
    await setValue(C, '[data-person-form] input[name=email]', 'books@layout.test');
    await setValue(C, '[data-person-form] input[name=password]', 'books-pass-1');
    await C.$eval('[data-pd-role]', (s) => { s.value = 'staff'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await C.$$eval('[data-pd-perms] input', (l) => l.forEach((i) => { i.checked = i.value === 'reports'; i.dispatchEvent(new Event('change', { bubbles: true })); }));
    await C.$eval('[data-person-form]', (f) => { f.requestSubmit(); f.requestSubmit(); });
    await sleep(5000);
    const books = (await list('staff')).filter((d) => d.fields?.email?.stringValue === 'books@layout.test');
    ok(books.length === 1, 'team: pressing Create twice makes one login', String(books.length));
    ok((books[0]?.fields?.name?.stringValue ?? '').length <= 30, 'team: a 200-letter name is cut to 30 letters', String(books[0]?.fields?.name?.stringValue?.length));
    ok(JSON.stringify(books[0]?.fields?.perms ?? {}).includes('reports') && books[0]?.fields?.role?.stringValue === 'staff', 'team: the new login has only "takings"', JSON.stringify(books[0]?.fields ?? {}).slice(0, 200));
    // An empty custom role is refused.
    await tap(C, '[data-new-person]');
    await C.waitForSelector('[data-person-dlg][open]');
    await setValue(C, '[data-person-form] input[name=name]', 'Nobody');
    await setValue(C, '[data-person-form] input[name=email]', 'nothing@layout.test');
    await C.$eval('[data-pd-role]', (s) => { s.value = 'staff'; s.dispatchEvent(new Event('change', { bubbles: true })); });
    await C.$$eval('[data-pd-perms] input', (l) => l.forEach((i) => { i.checked = false; }));
    await submit(C, '[data-person-form]');
    ok(await waitText(C, '[data-pd-msg]', /Tick at least one/), 'team: a custom role with nothing ticked is refused', await txt(C, '[data-pd-msg]'));
    await C.close();

    // The new takings-only login: sign in, lands on the takings, cannot open the queue desk.
    const bc = await browser.createBrowserContext();
    const B = await open(bc, `/signin/${Q}`, { width: 1280, height: 900 }, 'books');
    await B.waitForSelector('#si-form input[name=email]');
    await setValue(B, '#si-form input[name=email]', 'books@layout.test');
    await setValue(B, '#si-form input[name=password]', 'books-pass-1');
    await Promise.all([B.waitForNavigation({ timeout: 20000 }).catch(() => {}), submit(B, '#si-form')]);
    await sleep(1500);
    ok(path(B) === '/admin/reports/', 'team: the takings-only login lands on the takings', B.url());
    await bc.close();
  }

  // ---------- 6. A stopped queue ----------
  {
    const O = await page('owner', '/admin/live/');
    await O.waitForSelector('[data-stop]', { timeout: 15000 });
    await tap(O, '[data-stop]');
    await sleep(2500);
    ok((await readBoard()).online === false, 'stopped queue: the owner stops the queue');
    const C = await page('guest', '/queue/hampton-vale/', { width: 390, height: 844, isMobile: true, hasTouch: true });
    ok(await waitText(C, 'main', /closed/i), 'stopped queue: the customer page says the queue is closed', (await txt(C, 'main')).slice(0, 200));
    const joinable = await C.$eval('[data-join]', (b) => !b.disabled && Boolean(b.offsetParent)).catch(() => false);
    ok(!joinable, 'stopped queue: there is no Join button to press');
    await C.browserContext().close();
    await tap(O, '[data-reopen]');
    await sleep(2500);
    ok((await readBoard()).online === true, 'stopped queue: and Reopen opens it again');
    await O.close();
  }

  // ---------- 7. A slow phone network ----------
  {
    const c = await browser.createBrowserContext();
    const pg = await c.newPage();
    const cdp = await pg.createCDPSession();
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 20 * 1024 });
    await pg.close();
    const S = await open(c, `/queue/hampton-vale/${Q}`, { width: 390, height: 844, isMobile: true, hasTouch: true }, 'slow');
    ok(await waitText(S, 'main', /min|waiting|Join/i, 30000), 'slow network: the customer page still loads and shows the wait');
    await c.close();
  }

  // ---------- 8. The agreement: owner sees their signed copy; super admin sees who signed ----------
  {
    const O = await page('owner', '/agreement/');
    ok(await waitText(O, 'main', /Ali Khan/), 'agreement: the shop owner can open their signed agreement any time', (await txt(O, 'main')).slice(0, 200));
    await O.close();
    const S = await page('super', '/agreement/');
    ok(await waitText(S, 'main', /Ali Khan|owner@layout\.test/), 'agreement: the super admin sees who signed it', (await txt(S, 'main')).slice(0, 200));
    await S.close();
  }
} catch (e) { ok(false, 'CRASH', String(e?.stack ?? e).slice(0, 600)); }
await browser.close();
report();
