// Three shops, three roles: the owner's panel, a shop admin who sees one shop only, shop
// details the owner can change, and a busy shop pointing customers to a quieter branch.
//   firebase emulators:exec --only auth,firestore --project hampton-barbers "node scripts/test-shops.mjs"
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, signIn, newAccount, addLogin, PHONE, LAPTOP } from './harness.mjs';

const DOCS = 'http://127.0.0.1:8080/v1/projects/hampton-barbers/databases/(default)/documents';
const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const shown = (pg, sel) => pg.$eval(sel, (e) => e.getBoundingClientRect().height > 0 && !e.closest('[hidden]')).catch(() => false);
const view = (pg, name) => pg.evaluate((v) => { const links = [...document.querySelectorAll(`[data-view-link="${v}"]`)]; (links.find((l) => l.getBoundingClientRect().width > 0) ?? links[0]).click(); }, name);

const browser = await launch();
try {
  const made = await (await newAccount('owner@test.local')).json();
  await fetch(`${DOCS}/site?documentId=owner`, { method: 'POST', headers: ADMIN, body: JSON.stringify({ fields: { uid: { stringValue: made.localId } } }) });
  const own = await browser.createBrowserContext();

  // ---------- the owner's panel ----------
  const S = await open(own, '/super/?emulator', LAPTOP, 'owner-panel');
  await signIn(S, '#su-signin');
  ok(await S.waitForFunction(() => { const b = document.querySelector('[data-body]'); return b && !b.hidden; }, { timeout: 20000 }).then(() => true, () => false), 'owner: signs in and the panel opens');
  const names = await S.$$eval('[data-shop] h2', (hs) => hs.map((h) => h.textContent.trim()));
  ok(names.join() === 'Hampton Barbers,Kings Barbers,Rivergate Barbers', 'owner: sees all three shops on one screen', names.join());
  ok(await waitText(S, '[data-shop="kings"] [data-state]', /Not opened today/), 'owner: a shop whose queue is not open says so', await txt(S, '[data-shop="kings"] [data-state]'));
  const links = await S.$$eval('[data-shop="kings"] .u-links a', (as) => as.map((a) => `${a.textContent.trim()}=${a.getAttribute('href').replace(/^.*chairqueue/, '')}`));
  ok(links.join(' ') === 'Queue and barbers=/admin/live/?shop=kings Takings=/admin/reports/?shop=kings Prices=/admin/?shop=kings View as…=/super/?shop=kings#view-as Website=/kings-barbers/ Customer page=/queue/kings/ Shop TV=/board/kings/ Door poster=/poster/kings/', 'owner: each shop has its own links', links.join(' '));

  // ---------- the owner changes a shop's details ----------
  await S.$eval('[data-shop="kings"] details', (d) => { d.open = true; });
  const form = '[data-details="kings"]';
  await setValue(S, `${form} input[name=name]`, '');
  await submit(S, form);
  ok(await waitText(S, `${form} .u-savebar__msg`, /needs a name/), 'details: a shop cannot be saved without a name', await txt(S, `${form} .u-savebar__msg`));
  await setValue(S, `${form} input[name=name]`, 'Kings Barbers Orton');
  await setValue(S, `${form} input[name=place]`, '12 Test Road, Orton, Peterborough');
  await setValue(S, `${form} input[name=phone]`, '01733 555000');
  await setValue(S, `${form} input[name=hours]`, 'Mon to Sat 9am to 6pm');
  await submit(S, form);
  ok(await waitText(S, `${form} .u-savebar__msg`, /^(Saved|Published)/), 'details: the owner saves a new name, address, phone and hours', await txt(S, `${form} .u-savebar__msg`));
  ok(await waitText(S, '[data-shop="kings"] h2', /^Kings Barbers Orton$/), 'details: the panel shows the new name at once');
  const visitor = await browser.createBrowserContext();
  const QK = await open(visitor, '/queue/kings/?emulator', PHONE, 'kings-queue');
  ok(await waitText(QK, '.u-shopbar', /Kings Barbers Orton/) && await waitText(QK, '.u-shopcard', /12 Test Road/), 'details: the customer page shows the new name and address', await txt(QK, '.u-shopbar'));

  // ---------- the owner opens two shops and makes a shop admin ----------
  const A = await open(own, '/admin/live/?shop=kings&emulator', LAPTOP, 'owner-desk');
  await A.waitForSelector('[data-open]', { visible: true, timeout: 20000 });
  ok((await A.$$eval('[data-tab]', (bs) => bs.filter((b) => !b.hidden).length)) === 3 && await A.$eval('[data-tab="kings"]', (b) => b.getAttribute('aria-pressed') === 'true'), 'owner: the desk shows all three shops and opens on the one asked for');
  await tap(A, '[data-open]');
  await waitText(A, '#qd-status', /Live for everyone/);
  ok(await waitText(S, '[data-shop="kings"] [data-state]', /^(?!Not opened)/) && await waitText(S, '[data-shop="kings"] [data-n="shop"]', /^0$/), 'owner: the panel follows a shop being opened, without a refresh', await txt(S, '[data-shop="kings"] [data-state]'));
  await view(A, 'team');
  await addLogin(A, { name: 'Kay', email: 'kay@test.local', password: 'admin-pass-1', role: 'coadmin' });
  ok(await waitText(A, '[data-login-msg]', /Login created for Kay/), 'owner: makes a shop admin for Kings', await txt(A, '[data-login-msg]'));
  ok(await waitText(A, '[data-login-list]', /Kay kay@test\.local · Co-admin/), 'owner: the login list says who is a shop admin, and where', (await txt(A, '[data-login-list]')).slice(0, 120));

  // ---------- the shop admin: one shop only ----------
  const kay = await browser.createBrowserContext();
  const K = await open(kay, '/admin/live/?emulator', LAPTOP, 'shop-admin-desk');
  await signIn(K, '#qd-signin', 'kay@test.local', 'admin-pass-1');
  await K.waitForSelector('[data-add]', { visible: true, timeout: 20000 });
  await sleep(800);
  const tabs = await K.$$eval('[data-tab]', (bs) => bs.filter((b) => !b.hidden).map((b) => b.dataset.tab));
  ok(tabs.join() === 'kings', 'shop admin: the desk shows their own shop only', tabs.join());
  await setValue(K, '[data-add] input', 'Walker');
  await submit(K, '[data-add]');
  ok(await waitText(K, '[data-queue]', /1 Walker/), 'shop admin: runs their own shop’s queue', (await txt(K, '[data-queue]')).slice(0, 60));
  ok(await waitText(S, '[data-shop="kings"] [data-n="shop"]', /^1$/), 'owner: sees that walk-in on the panel straight away');
  await view(K, 'team');
  await K.waitForSelector('[data-new-person]', { visible: true, timeout: 15000 });
  await tap(K, '[data-new-person]');
  const opts = await K.$$eval('[data-pd-role] option', (os) => os.map((o) => o.value));
  ok(opts.join() === 'barber,desk,coadmin,staff', 'co-admin: can add barbers, the front desk, co-admins and custom logins, but never a shop owner', opts.join());
  await tap(K, '[data-person-dlg] [data-dlg-cancel]');
  const KR = await open(kay, '/admin/reports/?emulator', LAPTOP, 'shop-admin-reports');
  ok(await KR.waitForFunction(() => { const b = document.querySelector('[data-tiles]'); return b && b.getBoundingClientRect().height > 0; }, { timeout: 20000 }).then(() => true, () => false), 'shop admin: can open the takings');
  const sel = await KR.$eval('#rp-shop', (s) => ({ value: s.value, open: [...s.options].filter((o) => !o.disabled).map((o) => o.value).join() }));
  ok(sel.value === 'kings' && sel.open === 'kings', 'shop admin: the takings are for their own shop only', JSON.stringify(sel));
  const KS = await open(kay, '/super/?emulator', LAPTOP, 'shop-admin-super');
  ok(await waitText(KS, '.cq-guard', /super admin/i) && !(await shown(KS, '[data-body]')), 'shop admin: cannot open the owner’s panel', await txt(KS, 'main'));
  const KP = await open(kay, '/admin/?emulator', LAPTOP, 'shop-admin-prices');
  ok(await waitText(KP, '[data-adm-title]', /Prices: Kings Barbers Orton/) && await KP.waitForSelector('#editor .item', { timeout: 15000 }).then(() => true, () => false), 'co-admin: the prices page opens on their own shop’s list', await txt(KP, '[data-adm-title]'));
  for (const pg of [KR, KS, KP]) await pg.close(); // the local emulator allows only a few open connections per browser
  // Kay cuts no hair: with no chair of their own, the barber panel asks which shop and which barber.
  const staffDocs = (await (await fetch(`${DOCS}/staff?pageSize=20`, { headers: ADMIN })).json()).documents ?? [];
  const kayDoc = staffDocs.find((d) => d.fields.email.stringValue === 'kay@test.local');
  await fetch(`${DOCS}/staff/${kayDoc.name.split('/').pop()}?updateMask.fieldPaths=b`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: { b: { stringValue: '' } } }) });
  const KB = await open(kay, '/barber/?shop=kings&emulator', PHONE, 'shop-admin-barber');
  await KB.waitForFunction(() => document.querySelectorAll('[data-setup] [data-shop]').length > 0, { timeout: 20000 }).catch(() => {});
  await sleep(1500);
  const pick = await KB.$$eval('[data-setup] [data-shop]', (bs) => bs.map((b) => b.dataset.shop));
  ok(pick.join() === 'kings', 'shop admin: the barber panel offers their own shop only', pick.join());

  // ---------- a busy shop points to a quieter branch ----------
  const AH = await open(own, '/admin/live/?shop=hampton-vale&emulator', LAPTOP, 'owner-desk-hampton');
  await AH.waitForSelector('[data-open]', { visible: true, timeout: 20000 });
  await tap(AH, '[data-open]');
  await waitText(AH, '#qd-status', /Live for everyone/);
  for (let i = 0; i < 14; i++) { await submit(AH, '[data-add]'); await sleep(350); }
  await waitText(AH, '[data-stats]', /In the shop 14/);
  const C = await open(await browser.createBrowserContext(), '/queue/hampton-vale/?emulator', PHONE, 'busy-customer');
  ok(await waitText(C, '[data-suggest]', /Busy here right now\. Kings Barbers Orton has .*12 Test Road.*Join there/) && await shown(C, '[data-suggest]'), 'suggestion: a busy shop’s customer page points to the quieter branch', await txt(C, '[data-suggest]'));
  ok((await C.$eval('[data-suggest]', (a) => a.getAttribute('href'))).includes('/queue/kings/'), 'suggestion: and links straight to that branch’s queue');
  ok(await waitText(C, '[data-shop-key="kings"]', /Quicker/) && !/Quicker/.test(await C.$eval('[data-shop-key="rivergate"]', (e) => e.innerText)), 'suggestion: a branch that is not open today is never suggested', await C.$eval('[data-shop-key="rivergate"]', (e) => e.innerText.replace(/\s+/g, ' ')));
  const QQ = await open(await browser.createBrowserContext(), '/queue/kings/?emulator', PHONE, 'quiet-customer');
  await sleep(1500);
  ok(!(await shown(QQ, '[data-suggest]')), 'suggestion: the quiet shop does not send customers away');
  const H = await open(await browser.createBrowserContext(), '/?emulator', PHONE, 'front-page');
  ok(await waitText(H, '[data-shop="kings"]', /Quickest now/) && await shown(H, '[data-shop="kings"] [data-best]') && await waitText(H, '[data-shop="rivergate"]', /Online queue not started yet/), 'front page: lists the three shops, marks the quickest, and says which is not open', (await H.$eval('[data-shop="kings"]', (e) => e.innerText)).replace(/\s+/g, ' ').slice(0, 90));
  const all = [S, A, K, KB, H];
  // ---------- member discount: 10% off a member's first visit at Kings, once ----------
  for (const pg of [QK, C, QQ, AH]) await pg.close().catch(() => {}); // the local emulator allows few open connections
  const kingsSales = async () => ((await (await fetch(`${DOCS}/boards/kings/sales?pageSize=50`, { headers: ADMIN })).json()).documents ?? []).map((d) => ({ n: Number(d.fields.n.integerValue), price: Number(d.fields.price.integerValue), disc: d.fields.disc ? Number(d.fields.disc.integerValue) : 0 }));
  await setValue(S, `${form} input[name=offer]`, '80');
  await submit(S, form);
  ok(await waitText(S, `${form} .u-savebar__msg`, /between 0 and 50/), 'discount: the owner cannot set more than 50 percent', await txt(S, `${form} .u-savebar__msg`));
  await setValue(S, `${form} input[name=offer]`, '10');
  await submit(S, form);
  ok(await waitText(S, `${form} .u-savebar__msg`, /^(Saved|Published)/), 'discount: the owner switches on 10% for Kings');
  await H.reload({ waitUntil: 'load' });
  ok(await waitText(H, '[data-shop="kings"] .hm-offer', /Members get 10 ?% off their first visit/) && await shown(H, '[data-shop="kings"] .hm-offer') && !(await shown(H, '[data-shop="rivergate"] .hm-offer')), 'discount: the front page shows it for Kings only', await txt(H, '[data-shop="kings"] .hm-offer'));
  const M = await open(await browser.createBrowserContext(), '/queue/kings/?join=1&emulator', PHONE, 'member');
  ok(await waitText(M, '[data-offer]', /Members get 10% off their first visit here/) && await shown(M, '[data-offer]'), 'discount: a visitor is told members get 10% off', await txt(M, '[data-offer]'));
  await M.waitForSelector('#join-dialog [data-step="signin"]:not([hidden])', { timeout: 15000 });
  await tap(M, '#join-dialog [data-si="mode"]');
  await setValue(M, '#join-dialog [data-si-form] input[name=email]', 'member@test.local');
  await setValue(M, '#join-dialog [data-si-form] input[name=password]', 'test-pass-1');
  await submit(M, '#join-dialog [data-si-form]');
  await M.waitForSelector('#join-dialog [data-step="profile"]:not([hidden])', { timeout: 15000 });
  await setValue(M, '[data-profile-form] input[name=name]', 'Mo');
  await setValue(M, '[data-profile-form] input[name=mobile]', '07700 900321');
  await submit(M, '[data-profile-form]');
  await M.waitForSelector('#join-dialog [data-step="join"]:not([hidden])', { timeout: 15000 });
  await submit(M, '[data-join-form]');
  ok(await waitText(M, '[data-ticket]', /Your ticket/) && await waitText(M, '[data-offer]', /You get 10% off this visit as a new member/), 'discount: the member’s ticket says they get 10% off this visit', await txt(M, '[data-offer]'));
  // The shop admin serves the walk-in first: no member discount is offered for a walk-in.
  await K.bringToFront(); // a background tab does not run visibility polling
  await view(K, 'queue');
  await K.waitForSelector('[data-call="b1"]', { visible: true, timeout: 15000 });
  await tap(K, '[data-call="b1"]');
  await K.waitForSelector('[data-finish="b1"]', { visible: true, timeout: 15000 });
  await tap(K, '[data-finish="b1"]');
  await K.waitForSelector('dialog.pay[open]', { timeout: 8000 });
  ok((await K.$$('.pay [data-member]')).length === 0, 'discount: a walk-in is not offered the member discount');
  await tap(K, '.pay [data-svc="0"]'); await tap(K, '.pay [data-pay="cash"]'); await tap(K, '.pay [data-save]');
  await waitText(K, '.staff-toast', /Number 1 finished: £17 cash/);
  // Then the member: marked as arrived, called, and finished with the discount.
  await K.waitForSelector('[data-queue] [data-arrived]', { visible: true, timeout: 15000 });
  await tap(K, '[data-queue] [data-arrived]');
  await waitText(K, '[data-queue]', /Mo .*In the shop/);
  await K.waitForSelector('[data-call="b1"]', { visible: true, timeout: 15000 });
  await tap(K, '[data-call="b1"]');
  await K.waitForSelector('[data-finish="b1"]', { visible: true, timeout: 15000 });
  await tap(K, '[data-finish="b1"]');
  await K.waitForSelector('dialog.pay[open]', { timeout: 8000 });
  ok(/Member’s first visit: 10% off/.test(await txt(K, '.pay')) && await K.$eval('.pay [data-member]', (c) => c.checked), 'discount: the payment step offers the member’s 10% off, already ticked', (await txt(K, '.pay')).slice(0, 90));
  await tap(K, '.pay [data-svc="0"]');
  ok(await K.$eval('.pay input[name=price]', (i) => i.value) === '15.30', 'discount: £17 becomes £15.30', await K.$eval('.pay input[name=price]', (i) => i.value));
  await tap(K, '.pay [data-member]');
  ok(await K.$eval('.pay input[name=price]', (i) => i.value) === '17', 'discount: unticking it puts the full price back', await K.$eval('.pay input[name=price]', (i) => i.value));
  await tap(K, '.pay [data-member]');
  await tap(K, '.pay [data-pay="cash"]'); await tap(K, '.pay [data-save]');
  ok(await waitText(K, '.staff-toast', /Number 2 finished: £15\.30 cash, 10% member discount/), 'discount: the cut is recorded at £15.30 with the discount', await txt(K, '.staff-toast'));
  await sleep(1200);
  const sold = await kingsSales();
  ok(sold.some((x) => x.n === 2 && x.price === 1530 && x.disc === 10) && sold.some((x) => x.n === 1 && x.price === 1700 && x.disc === 0), 'discount: the saved sales are £15.30 with 10% and £17 with none', JSON.stringify(sold));
  const KR2 = await open(kay, '/admin/reports/?emulator', LAPTOP, 'shop-admin-reports-2');
  ok(await waitText(KR2, '[data-tiles]', /1 member discount/), 'discount: the shop admin’s report counts the discount given', (await txt(KR2, '[data-tiles]')).slice(0, 80));
  await KR2.close();
  // The same member comes back: no discount the second time.
  await M.bringToFront();
  await M.reload({ waitUntil: 'load' });
  await sleep(1500);
  await M.evaluate(() => document.querySelector('[data-done]')?.click());
  ok(await M.waitForFunction(() => document.querySelector('[data-offer]')?.hidden === true, { timeout: 15000 }).then(() => true, () => false), 'discount: once used, the member is no longer shown the offer', await txt(M, '[data-offer]'));
  await M.waitForSelector('[data-join]:not([disabled])', { timeout: 15000 });
  await tap(M, '[data-join]');
  await M.waitForSelector('#join-dialog [data-step="join"]:not([hidden])', { timeout: 15000 });
  await submit(M, '[data-join-form]');
  await waitText(M, '[data-ticket]', /Your ticket/);
  await K.bringToFront();
  await K.waitForSelector('[data-queue] [data-arrived]', { visible: true, timeout: 15000 });
  await tap(K, '[data-queue] [data-arrived]');
  await waitText(K, '[data-queue]', /Mo .*In the shop/);
  await K.waitForSelector('[data-call="b1"]', { visible: true, timeout: 15000 });
  await tap(K, '[data-call="b1"]');
  await K.waitForSelector('[data-finish="b1"]', { visible: true, timeout: 15000 });
  await tap(K, '[data-finish="b1"]');
  await K.waitForSelector('dialog.pay[open]', { timeout: 8000 });
  ok((await K.$$('.pay [data-member]')).length === 0, 'discount: on their second visit the payment step offers no discount');
  await tap(K, '.pay [data-svc="0"]'); await tap(K, '.pay [data-pay="online"]'); await tap(K, '.pay [data-save]');
  ok(await waitText(K, '.staff-toast', /Number 3 finished: £17 online$|Number 3 finished: £17 online Change/), 'discount: and the full price is recorded', await txt(K, '.staff-toast'));
  all.push(M);

  let demo = '';
  for (const pg of all) { const t = await pg.evaluate(() => document.body.innerText); const m = t.match(/.{0,30}\bdemo\b.{0,30}/i); if (m) demo += `${pg.url().replace(/^.*chairqueue/, '')}: ${m[0]} | `; }
  ok(!demo, 'no page says "demo" anywhere', demo);
} catch (e) {
  ok(false, 'the test ran to the end', String(e.stack ?? e).slice(0, 500));
}
const failed = report();
await browser.close();
process.exit(failed);
