// The faults found in the December 2026 test report, each checked in the browser so that it stays
// fixed. Against the Firebase emulators (never the real project):
//   npm run build && npm run build:test && npm run test:report
// "New Cuts" is a shop added after the site was built: it has no pages of its own and no place on the map.
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, signIn, newAccount, readBoard, editBoard, LAPTOP, PHONE, TV } from './harness.mjs';
import { ADMIN, seed, seedBusiness, seedPlatform, seedShop, seedStaff, seedSuper, url } from './where.mjs';
import { joinOnline, signedInPhone } from './video/setup.mjs';

const OUT = `${process.argv[2] ?? '.check'}/report`;
await mkdir(OUT, { recursive: true });
const shot = (pg, name) => pg.screenshot({ path: `${OUT}/${name}.png` });
const uidOf = async (email) => (await (await newAccount(email)).json()).localId;
const now = Date.now(), today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const superUid = await uidOf('super@test.local');
await seedPlatform(superUid);
await seedBusiness('new-cuts', { name: 'New Cuts Ltd' });
await seedShop('new-cuts', 'new-cuts', { name: 'New Cuts' });
await seedSuper(superUid, ['hampton-barbers', 'kings', 'new-cuts']);
const login = async (email, name, role, more = {}) => seedStaff(await uidOf(email), { email, name, shop: 'hampton-vale', b: '', role, at: now, ...more });
await login('boss@shop.test', 'Ali', 'admin');
await login('co@shop.test', 'Cora', 'coadmin');
await login('desk@shop.test', 'Dee', 'desk');
await login('chair@shop.test', 'Bo', 'barber', { b: 'b1' });
// Two services on one sale: £17 and £10 on the shop's own list.
await seed('menus/hampton-vale', { json: JSON.stringify([{ name: 'Cuts', items: [{ name: 'Gents Cut', price: '£17' }, { name: 'Beard Trim', price: '£10' }] }]), visit: '{}', updatedAt: now });
await seed('boards/hampton-vale/sales/s1', { shop: 'hampton-vale', day: today, at: now, b: 'b1', bn: 'Danny', chair: 1, n: 1, src: 'desk', svc: 'Gents Cut + Beard Trim', price: 2700, pay: 'cash', wait: 1, mins: 20 });

// ---------- 12: the agreement ----------
{
  const { agreementText, defaultFields } = await import('../src/data/agreement.ts');
  const f = defaultFields({ name: 'New Cuts', place: 'x', phone: '' });
  const other = agreementText(f), first = agreementText(f, true);
  ok(!/founding|known each other/i.test(other) && /Your price is fixed for 12 months/.test(other), '12: a new shop’s agreement has no founding partner wording');
  ok(/known each other/.test(first) && /founding partner price is fixed/i.test(first), '12: the first shop’s agreement keeps it');
}
// ---------- 5: files of the version before stay online for a week ----------
{
  const dir = await mkdtemp(path.join(os.tmpdir(), 'cq-old-')), sh = (cmd, args, env = {}) => execFileSync(cmd, args, { cwd: dir, env: { ...process.env, ...env }, stdio: 'pipe' }).toString();
  const put = async (f, t) => { await mkdir(path.dirname(path.join(dir, f)), { recursive: true }); await writeFile(path.join(dir, f), t); };
  const keep = path.resolve('scripts/keep-old-files.mjs'), day = 86_400_000;
  sh('git', ['init', '-q']);
  for (const f of ['now', 'old', 'recent', 'ancient']) await put(`_astro/${f}.js`, f);
  await put('cq-files.json', JSON.stringify({ '_astro/recent.js': Date.now() - 2 * day, '_astro/ancient.js': Date.now() - 8 * day }));
  sh('git', ['add', '-A']); sh('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.test', 'commit', '-qm', 'live']);
  await put('dist/_astro/now.js', 'now');
  sh('node', [keep, 'dist'], { CQ_LIVE_REF: 'HEAD' });
  const files = (await readdir(path.join(dir, 'dist/_astro'))).sort().join();
  const note = JSON.parse(await readFile(path.join(dir, 'dist/cq-files.json'), 'utf8'));
  ok(files === 'now.js,old.js,recent.js' && Object.keys(note).sort().join() === '_astro/old.js,_astro/recent.js' && note['_astro/recent.js'] < Date.now() - day, '5: a publish keeps the files of the last week, and no older', files);
}

const browser = await launch();
const as = async (email, form, path, vp, tag) => { const pg = await open(await browser.createBrowserContext(), path, vp, tag); await signIn(pg, form, email); return pg; };
const go = async (pg, path) => { await pg.goto(new URL(path, pg.url()).href, { waitUntil: 'load' }); await sleep(1200); };
const box = (pg, sel) => pg.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; }).catch(() => null);
try {
  // ---------- 1: links to a shop added after the build ----------
  const S = await as('super@test.local', '#qd-signin', '/admin/live/?shop=new-cuts&emulator', LAPTOP, 'super');
  await S.waitForSelector('[data-open]', { timeout: 20000 });
  ok(await S.$eval('[data-tab="new-cuts"]', (b) => b.getAttribute('aria-pressed') === 'true').catch(() => false), '1: the queue desk opens on the new shop in the link', await txt(S, 'main').then((t) => t.slice(0, 200)));
  await tap(S, '[data-open]');
  let board = null;
  for (let i = 0; i < 30 && !board; i++) { await sleep(300); board = await readBoard('new-cuts'); }
  ok(board?.day === today && !(await readBoard('hampton-vale'))?.day, '1: opening the queue opens that shop’s, not another’s');
  await go(S, '/admin/live/?shop=no-such-shop&emulator');
  ok(await waitText(S, 'main', /Shop not found/) && !(await box(S, '[data-open]'))?.h, '1: an unknown shop is said to be missing', (await txt(S, 'main')).slice(0, 160));
  await go(S, '/admin/reports/?shop=new-cuts&emulator');
  ok(await S.waitForFunction(() => document.querySelector('#rp-shop').value === 'new-cuts', { timeout: 12000 }).then(() => true, () => false), '1: takings open on the new shop');
  await go(S, '/admin/reports/?shop=no-such-shop&emulator');
  ok(await waitText(S, 'main', /Shop not found/), '1: takings say so when the shop does not exist');
  await go(S, '/admin/?shop=new-cuts&emulator');
  ok(await waitText(S, '[data-adm-title]', /New Cuts/), '1: prices open on the new shop', await txt(S, '[data-adm-title]'));
  // ---------- 11: the Publish bar stays clear of the header ----------
  await S.setViewport(PHONE); await sleep(400);
  await S.evaluate(() => scrollTo(0, 1500)); await sleep(500);
  const hd = await box(S, '.cq-hd'), pub = await box(S, '.adm__pub');
  ok(pub && hd && pub.h > 0 && pub.top >= hd.bottom, '11: the Publish bar is below the header while scrolling', JSON.stringify({ hd, pub }));
  await shot(S, '11-publish');
  await S.setViewport(LAPTOP);
  await go(S, '/admin/?shop=no-such-shop&emulator');
  ok(await waitText(S, 'main', /Shop not found/), '1: prices say so when the shop does not exist');
  await go(S, '/barber/?shop=no-such-shop&emulator');
  ok(await waitText(S, 'main', /Shop not found/), '1: the barber page says so too');

  // ---------- 2 and 6: takings before the queue is opened ----------
  await go(S, '/admin/reports/?shop=hampton-vale&emulator');
  ok(await waitText(S, '[data-svcs]', /Gents Cut 1 £17/) && /Beard Trim 1 £10/.test(await txt(S, '[data-svcs]')), '6: a sale of two services is split by their prices', await txt(S, '[data-svcs]'));
  const rows = await S.$$eval('[data-pct]', (e) => e.length);
  ok(rows >= 3, '2: the barbers’ percentages are there before today’s queue is opened', String(rows));

  // ---------- 3, 4, 8, 10, 16: super admin ----------
  await go(S, '/super/?emulator');
  await S.waitForSelector('[data-va-shop]');
  ok(await S.waitForFunction(() => [...document.querySelector('[data-va-shop]').options].some((o) => o.value === 'new-cuts'), { timeout: 12000 }).then(() => true, () => false), '3: the new shop is in View as');
  await S.select('[data-va-shop]', 'new-cuts'); await sleep(1200);
  const list = await txt(S, '[data-va-list]');
  ok(!/A customer/.test(list), '3: no customer page is offered that does not exist yet', list.slice(0, 200));
  ok(/Barber on chair 1/.test(list) && /Barber on chair 2/.test(list), '10: barbers without a name are told apart by chair', list.slice(0, 300));
  const chips = () => S.$$eval('.u-sshop--new', (ds) => ds.map((d) => [...d.querySelectorAll('summary .u-btn span')].filter((x) => x.offsetParent).map((x) => x.textContent).join()));
  const shut = await chips();
  await S.$$eval('.u-sshop--new', (ds) => ds.forEach((d) => { d.open = true; }));
  ok(shut.every((t) => t === 'Open') && (await chips()).every((t) => t === 'Close'), '4: the button says Close once the panel is open', `${shut} / ${await chips()}`);
  ok(Boolean(await S.$('.u-sshop--new input[name=geo]')), '16: adding a shop asks for its position on the map');

  // ---------- 7: the desk and the TV when customers cannot join by phone ----------
  await seedShop('kings', 'kings', { name: 'Kings Barbers', status: 'paused' });
  const T = await open(await browser.createBrowserContext(), '/board/kings/?emulator', TV, 'tv');
  ok(!(await box(T, '.tv__qr'))?.h && /Ask your barber for a number/.test(await txt(T, 'main')), '7: a paused shop’s TV has no code to scan', (await txt(T, 'main')).slice(0, 200));
  await shot(T, '7-tv');
  const T2 = await open(await browser.createBrowserContext(), '/board/hampton-vale/?emulator', TV, 'tv2');
  ok((await box(T2, '.tv__qr'))?.h > 0, '7: a live shop’s TV still has it');
  await T.close(); await T2.close();

  // ---------- 14, 15, 19, 20: the team ----------
  const B = await as('boss@shop.test', '#qd-signin', '/admin/live/?emulator', LAPTOP, 'boss');
  await B.waitForSelector('[data-open]', { timeout: 20000 });
  await tap(B, '[data-open]'); await sleep(1500);
  ok(await waitText(B, '[data-team]', /Cora/).catch(() => false) || /Cora/.test(await B.$eval('main', (e) => e.textContent)), 'the team is listed');
  const invite = async (name) => {
    await B.evaluate((n) => { const row = [...document.querySelectorAll('.u-member')].find((r) => r.textContent.includes(n)); [...row.querySelectorAll('button')].find((b) => /Invite/.test(b.textContent)).click(); }, name);
    await sleep(500);
    return B.$eval('[data-invite-text]', (t) => t.value);
  };
  const dee = await invite('Dee'), cora = await invite('Cora'), bo = await invite('Bo');
  ok(/\/admin\/live\//.test(dee) && !/\/barber\//.test(dee) && !/the one I gave you/.test(dee), '19: the front desk invite opens the queue desk', dee);
  ok(!/shop owner login|agreement/i.test(cora) && /\/admin\/live\//.test(cora), '20: a co-admin is not invited as a shop owner', cora);
  ok(/\/barber\//.test(bo), '19: a barber’s invite still opens the barber page', bo);
  await B.evaluate(() => { const row = [...document.querySelectorAll('.u-member')].find((r) => r.textContent.includes('Bo')); [...row.querySelectorAll('button')].find((b) => /Edit access/.test(b.textContent)).click(); });
  await B.waitForSelector('[data-person-dlg][open]');
  await setValue(B, '[data-person-form] [data-pd-role]', 'staff');
  const ticks = await B.$$eval('[data-person-form] input[type=checkbox]:checked', (e) => e.map((x) => x.value || x.name));
  ok(ticks.length === 0, '14: changing a barber to custom access starts with nothing ticked', ticks.join());
  await B.evaluate(() => document.querySelector('[data-person-dlg]').close());

  // ---------- 8 and 18: the customer ----------
  const ctx = await signedInPhone(browser, 'sam@test.local', 'Sam', PHONE);
  const P = await joinOnline(ctx, PHONE, 'Sam', { here: true });
  ok(await P.$eval('[data-live="barbers"]', (e) => e.textContent) === '0', '8: nobody is cutting while the chairs are empty', await txt(P, '[data-live="barbers"]'));
  await sleep(600);
  await P.close();
  await tap(B, '[data-call="b1"]'); await sleep(1200);
  await tap(B, '[data-finish="b1"]');
  await B.waitForSelector('dialog.pay[open]', { timeout: 8000 });
  await tap(B, '.pay [data-svc="0"]'); await tap(B, '.pay [data-pay="cash"]'); await tap(B, '.pay [data-save]');
  await sleep(1500);
  const P2 = await open(ctx, '/queue/hampton-vale/?emulator', PHONE, 'sam-again');
  ok(await waitText(P2, '[data-ticket]', /All done, Sam/), '18: served with the page closed: thanked, not told the place lapsed', await txt(P2, '[data-ticket]'));
  await tap(P2, '[data-done]');
  // A place that did lapse still says so.
  await P2.close();
  const P3 = await joinOnline(ctx, PHONE, 'Sam', { eta: 10 });
  ok(Boolean(await P3.$('[data-here]')), '16: a shop on the map offers “I’m here”');
  const uid = Object.keys((await readBoard()).t)[0];
  await editBoard({ [`t.\`${uid}\`.at`]: Date.now() - 60 * 60_000, updatedAt: Date.now() });
  ok(await waitText(P3, '[data-ticket]', /no longer in the queue/), '18: a place that lapsed still says so', await txt(P3, '[data-ticket]'));
  await P3.close(); // and it does not stop them joining elsewhere (below)
  // ---------- 16: a shop with no place on the map ----------
  await seedShop('kings', 'kings', { name: 'Kings Barbers' });
  const K = await as('super@test.local', '#qd-signin', '/admin/live/?shop=kings&emulator', LAPTOP, 'kings');
  await K.waitForSelector('[data-open]', { timeout: 20000 });
  await tap(K, '[data-open]'); await sleep(1500);
  const Q = await joinOnline(ctx, PHONE, 'Sam', { eta: 10, shop: 'kings' }).catch(() => null);
  ok(Q && !(await Q.$('[data-here]')) && /scan the code on the door, or tell your barber you’re number 1/.test(await txt(Q, '[data-ticket]')), '16: a shop not on the map says how to check in, with no button that cannot work', Q ? await txt(Q, '[data-ticket]') : 'could not join');
  if (Q) await shot(Q, '16-no-map');

  // ---------- 5: a page from an older version fetches itself again, once ----------
  {
    const pg = await (await browser.createBrowserContext()).newPage();
    let loads = 0;
    const html = (await readFile('dist-test/find-a-barber/index.html', 'utf8')).replace('</head>', '<script type="module" src="/_astro/gone-from-the-site.js"></script></head>');
    await pg.setRequestInterception(true);
    pg.on('request', (r) => {
      const page = r.url().endsWith('/find-a-barber/');
      if (page && r.method() === 'GET') loads++;
      r.respond(page ? { status: 200, contentType: 'text/html', body: r.method() === 'HEAD' ? '' : html } : { status: 404, body: '' });
    });
    await pg.goto('http://127.0.0.1:4599/find-a-barber/'); await sleep(3000);
    ok(loads === 2, '5: a page whose files are gone loads itself again, once only', String(loads));
    await pg.close();
  }

  // ---------- 9: the red bar and the bottom menu ----------
  await go(S, '/super/?emulator');
  await S.waitForSelector('[data-va]');
  const n = await S.$$eval('[data-va]', (bs) => bs.findIndex((b) => /^Front desk/.test(b.textContent.trim())));
  await Promise.all([S.waitForNavigation({ timeout: 20000 }), tap(S, `[data-va="${n}"]`)]);
  await S.setViewport(PHONE);
  await S.waitForSelector('[data-viewas-bar]'); await sleep(1500);
  const bar = await box(S, '[data-viewas-bar]'), menu = await box(S, '.u-tabbar');
  ok(menu?.h > 0 && bar.bottom <= menu.top, '9: the red bar leaves the bottom menu free', JSON.stringify({ bar, menu }));
  await shot(S, '9-viewing-as');
} finally { await browser.close(); }
process.exit(report());
