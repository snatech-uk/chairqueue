// The customer side as a first-time visitor meets it: the sign-in page on a small phone, making an
// account, confirming the email, forms that point at what is wrong, and downloading your details.
//   npm run build:test && npm run test:customer
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, signIn, newAccount, confirmEmail, readBoard, BASE, LAPTOP, ORIGIN, PHONE } from './harness.mjs';
import { ADMIN, P, pressEmailLink, seed, url } from './where.mjs';

const OUT = path.resolve(process.argv[2] ?? '.check');
mkdirSync(OUT, { recursive: true });
const SMALL = { ...PHONE, width: 375, height: 667 };
const shown = (pg, sel) => pg.$eval(sel, (e) => e.getClientRects().length > 0).catch(() => false);
const appears = (pg, sel, ms = 15000) => pg.waitForFunction((s) => { const e = document.querySelector(s); return e && e.getClientRects().length > 0; }, { timeout: ms }, sel).then(() => true, () => false);
const shot = async (pg, name) => { await sleep(300); await pg.screenshot({ path: `${OUT}/customer-${name}.png` }); };
const wrongBox = (pg) => pg.evaluate(() => { const bad = [...document.querySelectorAll('[aria-invalid="true"]')].filter((e) => e.getClientRects().length); return bad.map((b) => `${b.name}${document.activeElement === b ? ' (cursor in it)' : ''}`).join(', '); });
const under = (pg, box, msg) => pg.evaluate((b, m) => { const x = document.querySelector(b).getBoundingClientRect(), y = document.querySelector(m).getBoundingClientRect(); return y.top >= x.bottom - 1 && y.top - x.bottom < 24; }, box, msg);

const browser = await launch();
try {
  await newAccount('owner@test.local');
  const ctx = await browser.createBrowserContext();

  // ---------- the sign-in page ----------
  const S = await open(ctx, '/signin/?emulator', SMALL, 'signin');
  const edges = () => S.$$eval('.si-page__card h1, .si-page__card input, .si-page__card button', (els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width).reduce((a, r) => ({ left: Math.min(a.left, r.left), right: Math.max(a.right, r.right) }), { left: 999, right: 0 }));
  const e1 = await edges();
  ok(e1.left >= 16 && e1.right <= 375 - 16, 'sign in: at 375 wide there is room at both edges', JSON.stringify(e1));
  ok(await txt(S, '[data-si-title]') === 'Sign in to ChairQueue', 'sign in: the heading says sign in');
  await tap(S, '[data-si="mode"]');
  ok(await txt(S, '[data-si-title]') === 'Create your free account', 'sign up: the heading changes with the form', await txt(S, '[data-si-title]'));
  const cut = await S.$eval('[data-si-form] input[name=password]', (i) => { const c = document.createElement('canvas').getContext('2d'), s = getComputedStyle(i); c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; return { text: c.measureText(i.placeholder).width, room: i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), says: i.placeholder }; });
  ok(cut.text <= cut.room && /At least 8 characters/.test(await txt(S, '[data-si-form]')), 'sign up: the password box says all it has to, with the rule beside it', JSON.stringify(cut));
  await shot(S, 'signup-375');
  await setValue(S, '[data-si-form] input[name=email]', 'x@test.local');
  await setValue(S, '[data-si-form] input[name=password]', 'short');
  await submit(S, '[data-si-form]');
  ok(await waitText(S, '[data-si-msg]', /at least 8 characters/) && await wrongBox(S) === 'password (cursor in it)', 'sign up: a short password is pointed at', await wrongBox(S));
  await tap(S, '[data-si="mode"]');
  ok(await txt(S, '[data-si-title]') === 'Sign in to ChairQueue', 'sign up: and going back changes the heading back');
  // Hidden inside someone else's page.
  await S.goto(`${ORIGIN}${BASE}/find-a-barber/`, { waitUntil: 'load' });
  ok((await S.$eval('[data-acct-cta]', (a) => a.getAttribute('href'))).endsWith('/account/?new=1'), 'front page: "Create my free account" goes to the form for a new account');
  await S.close();

  // ---------- a security check on every page, and the menu's pictures ----------
  const dist = process.env.HB_DIST ?? 'dist-test';
  const pages = readdirSync(dist, { recursive: true }).map(String).filter((f) => f.endsWith('index.html') && !/^(embed|_)/.test(f));
  const lacking = pages.filter((f) => { const h = readFileSync(path.join(dist, f), 'utf8'); return h.includes('class="skip"') && !(h.includes('Content-Security-Policy') && h.includes('name="referrer"')); });
  ok(pages.length > 20 && !lacking.length, 'security: every page carries the rules a page can set for itself', `${pages.length} pages, without: ${lacking.join(' ')}`);
  ok(['signin', 'account', 'admin/live', 'super'].every((f) => /if \(self !== top\)/.test(readFileSync(path.join(dist, f, 'index.html'), 'utf8'))) && !/if \(self !== top\)/.test(readFileSync(path.join(dist, 'index.html'), 'utf8')), 'security: sign-in, account and staff screens refuse to run inside another website');
  const H = await open(ctx, '/find-a-barber/?emulator', PHONE, 'menu');
  const menu = await H.$$eval('[data-hd-nav] a', (as) => as.map((a) => `${a.textContent.trim()}:${a.querySelector('svg path')?.getAttribute('d') ? 'icon' : 'NO ICON'}`));
  ok(menu.some((m) => /barber shops/i.test(m)) && menu.every((m) => m.endsWith(':icon')), 'menu: every item has its picture, "For barber shops" too', menu.join(', '));
  await H.close();

  // ---------- "Create my free account" ----------
  const A = await open(ctx, '/account/?new=1&emulator', PHONE, 'account');
  ok(await A.$eval('[data-si-box]', (b) => b.dataset.siMode) === 'new' && await txt(A, '[data-out-title]') === 'Create your free account', 'new account: it opens on the form for a new account', await txt(A, '[data-out-title]'));
  await setValue(A, '[data-si-form] input[name=email]', 'pat@test.local');
  await setValue(A, '[data-si-form] input[name=password]', 'test-pass-1');
  await submit(A, '[data-si-form]');
  ok(await appears(A, '[data-confirm-box]') && !(await shown(A, '[data-details]')) && !(await shown(A, '[data-next]')), 'confirm email: a new email account waits for the link');
  await shot(A, 'confirm-email');
  // The link is pressed (in the email, on any device): the page carries on without a tap.
  ok(await pressEmailLink('pat@test.local'), 'confirm email: the email was sent by itself');
  ok(await appears(A, '[data-details]', 12000) && !(await shown(A, '[data-confirm-box]')), 'confirm email: once the link is pressed, the page carries on by itself');

  // ---------- the form points at what is wrong ----------
  await submit(A, '[data-details]');
  ok(await waitText(A, '[data-msg]', /first name/) && await wrongBox(A) === 'name (cursor in it)' && await under(A, '[data-details] input[name=name]', '[data-msg]'), 'my account: a missing name: its box is marked, with the message under it', await wrongBox(A));
  await setValue(A, '[data-details] input[name=name]', 'Pat');
  ok(await wrongBox(A) === '', 'my account: the mark goes as soon as something is typed');
  for (const [typed, why] of [['', /add your mobile number/], ['00000000000', /not a mobile number/], ['07777777777', /not a mobile number/], ['12345678901', /not a mobile number/], ['01733 247848', /not a mobile number/]]) {
    await setValue(A, '[data-details] input[name=mobile]', typed);
    await submit(A, '[data-details]');
    ok(await waitText(A, '[data-msg]', why, 4000) && await wrongBox(A) === 'mobile (cursor in it)' && await under(A, '[data-details] input[name=mobile]', '[data-msg]'), `my account: ${typed || 'no number'} is refused, and the mobile box is marked`, `${await txt(A, '[data-msg]')} | ${await wrongBox(A)}`);
  }
  await shot(A, 'wrong-mobile');
  await setValue(A, '[data-details] input[name=mobile]', '+44 (0)7700 900321');
  await submit(A, '[data-details]');
  ok(await waitText(A, '[data-msg]', /^Saved\. You can now join a queue\.$/) && await A.$eval('[data-details] input[name=mobile]', (i) => i.value) === '+447700900321' && await wrongBox(A) === '', 'my account: a real number is saved', await txt(A, '[data-msg]'));
  await submit(A, '[data-details]');
  ok(await waitText(A, '[data-msg]', /^Nothing has changed, so there is nothing to save\.$/, 5000), 'my account: pressing save with nothing changed does not say "Saved"', await txt(A, '[data-msg]'));
  ok(!/everything we hold about you/i.test(await txt(A, '[data-details]')) && /Privacy notice/.test(await txt(A, '[data-details]')), 'my account: the form no longer claims three details are everything');

  // ---------- downloading your details ----------
  const uid = (await (await fetch(url('customers'), { headers: ADMIN })).json()).documents[0].name.split('/').pop();
  await seed(`customers/${uid}`, { name: 'Pat <b>', email: 'pat@test.local', mobile: '+447700900321', at: Date.now(), seen: Date.now(), biz: ['hampton-barbers'] });
  await seed('shops/hampton-vale', { name: 'Hampton Barbers', status: 'live', queue: 1, loyalty: 6, biz: 'hampton-barbers', updatedAt: Date.now() });
  await seed(`boards/hampton-vale/loyalty/${uid}`, { at: Date.now(), stamps: 2, visits: 2, free: 0, last: Date.now(), lv: 'v1' });
  await seed(`boards/hampton-vale/loyalty/${uid}/visits/v1`, { at: Date.now(), day: '2026-12-20', svc: 'Skin fade', bn: 'Jay', free: false });
  await seed(`tryonUsers/${uid}/months/all`, { n: { total: 2 }, until: 1 });
  await A.evaluate(() => { window.files = []; const make = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => window.files.push({ type: b.type, t })); return make(b); }; HTMLAnchorElement.prototype.click = function () { window.fileName = this.download; }; });
  await tap(A, '[data-download]');
  ok(await waitText(A, '[data-tools-msg]', /were downloaded/), 'download: it says so next to the button', await txt(A, '[data-tools-msg]'));
  await sleep(300);
  const page = await A.evaluate(() => ({ ...window.files[0], name: window.fileName }));
  ok(page.type === 'text/html' && page.name === 'chairqueue-my-details.html' && /^<!doctype html>/.test(page.t) && !/[{}]"/.test(page.t.replace(/<style>.*?<\/style>/s, '')), 'download: the file is a page to read, not code', page.name);
  const D = await ctx.newPage();
  await D.setViewport(PHONE);
  await D.setContent(page.t);
  const read = await txt(D, 'main');
  ok(/First name Pat <b>/.test(read) && /Mobile number \+447700900321/.test(read) && /Stamps now 2/.test(read) && /Skin fade Jay/.test(read) && /used 2 free previews/.test(read) && /You are not in a queue/.test(read), 'download: it lists the details, loyalty card, visits and previews in words', read.slice(0, 700));
  ok(await D.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'download: and it fits a phone');
  await shot(D, 'my-details-page');
  await D.close();
  await tap(A, '[data-download-json]');
  await A.waitForFunction(() => window.files.length > 1, { timeout: 10000 });
  const data = await A.evaluate(() => ({ ...window.files[1], name: window.fileName }));
  ok(data.name.endsWith('.json') && JSON.parse(data.t).details.name === 'Pat <b>', 'download: the data file is still there for moving to another service');
  await A.close();

  // ---------- an unconfirmed account cannot fill the queue or take previews ----------
  const O = await open(await browser.createBrowserContext(), '/admin/live/?emulator', LAPTOP, 'desk');
  await signIn(O, '#qd-signin');
  await O.waitForSelector('[data-open]', { visible: true, timeout: 20000 });
  await tap(O, '[data-open]'); await sleep(1500);
  await newAccount('made-up@test.local', 'test-pass-1', false);
  const Q = await open(await browser.createBrowserContext(), '/queue/hampton-vale/?join=1&emulator', PHONE, 'queue');
  await appears(Q, '#join-dialog [data-step="signin"]');
  await signIn(Q, '#join-dialog [data-si-form]', 'made-up@test.local');
  ok(await appears(Q, '#join-dialog [data-confirm-box]') && !(await shown(Q, '[data-profile-form]')) && !(await shown(Q, '[data-join-form]')) && !Object.keys((await readBoard()).t ?? {}).length, 'queue: an unconfirmed email account cannot take a ticket');
  await shot(Q, 'queue-confirm');
  const box = await Q.evaluate(() => { const d = document.querySelector('#join-dialog .u-sheet__in').getBoundingClientRect(); return [...document.querySelectorAll('#join-dialog [data-confirm-box] *')].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= d.left && r.right <= d.right + 1); }); });
  ok(box, 'queue: the confirm step fits the join box');
  await confirmEmail(Q, 'made-up@test.local', '#join-dialog');
  ok(await appears(Q, '[data-profile-form]'), 'queue: once confirmed, it goes on to the two details');
  await setValue(Q, '[data-profile-form] input[name=name]', 'Fay');
  await setValue(Q, '[data-profile-form] input[name=mobile]', '11111111111');
  await submit(Q, '[data-profile-form]');
  ok(await waitText(Q, '[data-profile-error]', /not a mobile number/) && await wrongBox(Q) === 'mobile (cursor in it)', 'queue: a made-up number is refused there too', await txt(Q, '[data-profile-error]'));
  await setValue(Q, '[data-profile-form] input[name=mobile]', '07700 900555');
  await submit(Q, '[data-profile-form]');
  ok(await appears(Q, '[data-join-form]'), 'queue: and a real one goes through');
  await submit(Q, '[data-join-form]');
  let took = false;
  for (let i = 0; i < 20 && !took; i++) { await sleep(400); took = Object.keys((await readBoard()).t ?? {}).length === 1; }
  ok(took, 'queue: the confirmed customer takes a ticket straight away, with no reload');

  // ---------- try a haircut, on a computer ----------
  await seed('shops/hampton-vale', { name: 'Hampton Barbers', status: 'live', queue: 1, tryOn: 1, biz: 'hampton-barbers', updatedAt: Date.now() });
  const T = await open(Q.browserContext(), '/try/hampton-vale/?emulator', LAPTOP, 'try');
  await appears(T, '[data-consent]');
  await tap(T, '[data-consent] input[name=ok]');
  await submit(T, '[data-consent]');
  ok(await appears(T, '[data-choose]') && !(await T.$('[data-take]')), 'try: a computer offers "Choose a photo" only, with no selfie button that just opens files');
  await shot(T, 'try-computer');
} finally { await browser.close(); }
process.exit(report());
