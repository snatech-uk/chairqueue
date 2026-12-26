// A new partner shop, start to finish: the super admin adds the shop, sends the partner
// agreement, the shop owner proves their email and signs, the super admin countersigns and
// makes them the shop owner, picks the shop's features, and makes it live.
//   firebase emulators:exec --only auth,firestore --project hampton-barbers "node scripts/test-onboarding.mjs"
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, signIn, newAccount, LAPTOP } from './harness.mjs';

const DOCS = 'http://127.0.0.1:8080/v1/projects/hampton-barbers/databases/(default)/documents';
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const dec = (v) => 'integerValue' in v ? Number(v.integerValue) : 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null
  : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)])) : v;
const read = async (path) => { const d = await (await fetch(`${DOCS}/${path}`, { headers: ADMIN })).json(); return d.fields ? dec({ mapValue: { fields: d.fields } }) : null; };
const opened = (pg) => pg.waitForFunction(() => { const b = document.querySelector('[data-body]'); return b && !b.hidden; }, { timeout: 20000, polling: 300 }).then(() => true, () => false);

// HB_SHOTS=folder saves pictures of Super admin along the way, to look at.
const shot = (pg, name) => (process.env.HB_SHOTS ? pg.screenshot({ path: `${process.env.HB_SHOTS}/${name}.png`, fullPage: true }) : null);
const browser = await launch();
let code = 1;
try {
  const made = await (await newAccount('owner@test.local')).json();
  await fetch(`${DOCS}/site?documentId=owner`, { method: 'POST', headers: ADMIN, body: JSON.stringify({ fields: { uid: { stringValue: made.localId } } }) });
  // Every shop belongs to a business: the partner's business is added first.
  await fetch(`${DOCS}/businesses?documentId=fade-lab-ltd`, { method: 'POST', headers: ADMIN, body: JSON.stringify({ fields: { name: { stringValue: 'Fade Lab Ltd' }, prices: { stringValue: 'shop' }, updatedAt: { integerValue: String(Date.now()) } } }) });
  const own = await browser.createBrowserContext();
  const S = await open(own, '/super/?emulator', LAPTOP, 'super');
  await signIn(S, '#su-signin');
  ok(await opened(S), 'super admin: signs in and Super admin opens');

  // ---------- 1. add the shop ----------
  await S.$eval('[data-new-shop]', (d) => { d.open = true; });
  await S.waitForSelector('[data-biz-pick] option[value="fade-lab-ltd"]', { timeout: 15000 });
  await S.select('[data-biz-pick]', 'fade-lab-ltd');
  await setValue(S, '[data-add-shop] input[name=name]', 'Fade Lab');
  await setValue(S, '[data-add-shop] input[name=area]', 'Orton');
  ok((await S.$eval('[data-add-shop] input[name=id]', (i) => i.value)) === 'fade-lab-orton', 'add: the web address is suggested from the name and area');
  await setValue(S, '[data-add-shop] input[name=id]', 'Hampton Vale!');
  await submit(S, '[data-add-shop]');
  ok(await waitText(S, '[data-add-msg]', /lower-case letters/), 'add: a bad web address is refused', await txt(S, '[data-add-msg]'));
  await setValue(S, '[data-add-shop] input[name=id]', 'hampton-vale');
  await submit(S, '[data-add-shop]');
  ok(await waitText(S, '[data-add-msg]', /already a shop/), 'add: a web address in use is refused', await txt(S, '[data-add-msg]'));
  await setValue(S, '[data-add-shop] input[name=id]', 'fade-lab');
  await setValue(S, '[data-add-shop] input[name=place]', '5 Test Street, Orton, Peterborough');
  await setValue(S, '[data-add-shop] input[name=phone]', '01733 111222');
  await submit(S, '[data-add-shop]');
  ok(await waitText(S, '[data-add-msg]', /^Added/), 'add: the shop is added', await txt(S, '[data-add-msg]'));
  const shop = await read('shops/fade-lab');
  ok(shop?.status === 'setup' && shop?.name === 'Fade Lab' && shop?.area === 'Orton' && shop?.queue === 1, 'add: saved as being set up', JSON.stringify(shop));
  ok(await waitText(S, '[data-shop="fade-lab"] h2', /^Fade Lab$/) && await waitText(S, '[data-shop="fade-lab"] [data-status-chip]', /Being set up/), 'add: its card appears at once, marked as being set up');
  ok(await waitText(S, '[data-shop="fade-lab"] [data-step="agree"]', /Not sent yet/), 'onboarding: step 1 says the agreement is not sent', await txt(S, '[data-shop="fade-lab"] [data-onboard]'));
  ok(!(await S.$eval('[data-shop="fade-lab"] [data-unbuilt]', (e) => e.hidden)), 'onboarding: it says the shop’s own pages come with the next site update');

  await shot(S, 'onboarding-1-added');

  // ---------- 2. send the agreement ----------
  const G = await open(own, '/agreement/?shop=fade-lab&emulator', LAPTOP, 'agreement-owner');
  await G.waitForSelector('[data-new-form]', { visible: true, timeout: 20000 });
  ok(await G.waitForFunction(() => document.querySelector('[data-shop-pick]').value === 'fade-lab', { timeout: 10000, polling: 300 }).then(() => true, () => false), 'agreement: opens on the new shop');
  const fill = { businessName: 'Fade Lab Ltd', ownerName: 'Pat Owner', partnerEmail: 'pat@test.local', shopAddress: '5 Test Street, Orton', providerAddress: '1 SNA Tech Way', signerName: 'Saeed Murrad', setupFee: '0', monthlyFee: '49', tryOnLimit: '100', startDate: '1 January 2027', firstPayment: '1 February 2027', payDay: '1st' };
  for (const [k, v] of Object.entries(fill)) await setValue(G, `[data-new-form] [name=${k}]`, v);
  await submit(G, '[data-new-form]');
  ok(await waitText(G, '[data-new-msg]', /^Sent/), 'agreement: the super admin sends it to the shop owner’s email', await txt(G, '[data-new-msg]'));
  await S.reload({ waitUntil: 'load' });
  await opened(S);
  ok(await waitText(S, '[data-shop="fade-lab"] [data-step="agree"]', /Waiting for Pat Owner to sign/), 'onboarding: step 1 now waits for the signature', await txt(S, '[data-shop="fade-lab"] [data-step="agree"]'));

  // ---------- 3. the shop owner signs, with no shop login ----------
  const pat = await (await newAccount('pat@test.local')).json();
  const partner = await browser.createBrowserContext();
  const P = await open(partner, '/agreement/?emulator', LAPTOP, 'agreement-partner');
  await signIn(P, '#ag-signin', 'pat@test.local');
  ok(await waitText(P, '[data-account]', /Confirm your email/), 'partner: an email login is first asked to confirm its email', await txt(P, '[data-status]'));
  await fetch(`${AUTH}/projects/hampton-barbers/accounts:update`, { method: 'POST', headers: ADMIN, body: JSON.stringify({ localId: pat.localId, emailVerified: true }) });
  await tap(P, '[data-recheck]');
  await P.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => {});
  await sleep(1500);
  ok(await waitText(P, '[data-status]', /read your agreement and sign/), 'partner: after confirming, they see their agreement', await txt(P, '[data-status]'));
  await P.$eval('[data-sign] input[name=ok]', (c) => { c.checked = true; });
  await submit(P, '[data-sign]');
  ok(await waitText(P, '[data-status]', /^Signed/), 'partner: signs it', await txt(P, '[data-status]'));

  // ---------- 4. countersign, then make them the shop owner ----------
  await G.reload({ waitUntil: 'load' });
  await G.waitForSelector('[data-counter]', { timeout: 20000 });
  await submit(G, '[data-counter]');
  ok(await waitText(G, '[data-status]', /signed by both.*Super admin/), 'agreement: the super admin countersigns and is pointed to Super admin', await txt(G, '[data-status]'));
  await S.reload({ waitUntil: 'load' });
  await opened(S);
  ok(await waitText(S, '[data-shop="fade-lab"] [data-step="owner"]', /Pat Owner \(pat@test.local\) signed/), 'onboarding: step 2 offers to make the signer the shop owner', await txt(S, '[data-shop="fade-lab"] [data-step="owner"]'));
  await S.waitForSelector('[data-shop="fade-lab"] [data-make-owner]', { timeout: 10000 });
  await shot(S, 'onboarding-2-make-owner');
  await tap(S, '[data-shop="fade-lab"] [data-make-owner]');
  ok(await waitText(S, '[data-shop="fade-lab"] [data-owners]', /Shop owner: Pat Owner/), 'onboarding: Pat is now the shop owner', await txt(S, '[data-shop="fade-lab"] [data-owners]'));
  const staff = await read(`staff/${pat.localId}`);
  ok(staff?.role === 'admin' && staff?.shop === 'fade-lab' && staff?.agreement, 'onboarding: the login is the shop owner of Fade Lab, tied to the agreement', JSON.stringify(staff));

  // ---------- 5. features, offers, live ----------
  await S.$eval('[data-shop="fade-lab"] details', (d) => { d.open = true; });
  const form = '[data-details="fade-lab"]';
  await S.select(`${form} select[name=queue]`, '0');
  await setValue(S, `${form} input[name=offer]`, '10');
  await setValue(S, `${form} input[name=loyalty]`, '8');
  await S.select(`${form} select[name=tryOn]`, '1');
  await submit(S, form);
  ok(await waitText(S, `${form} [data-savebar]`, /Saved|Published/), 'features: published with the Publish button', await txt(S, `${form} [data-savebar]`));
  let saved = await read('shops/fade-lab');
  ok(saved.queue === 0 && saved.offer === 10 && saved.loyalty === 8 && saved.tryOn === 1 && saved.status === 'setup', 'features: online queue off, 10% member discount, loyalty 8, try-on on', JSON.stringify(saved));
  await tap(S, '[data-shop="fade-lab"] [data-go-live]');
  ok(await S.waitForFunction(() => document.querySelector('[data-shop="fade-lab"] [data-onboard]').hidden, { timeout: 10000, polling: 300 }).then(() => true, () => false), 'live: the getting-started steps go away', await txt(S, '[data-shop="fade-lab"] [data-onboard]'));
  saved = await read('shops/fade-lab');
  ok(saved.status === 'live', 'live: the shop is live', JSON.stringify(saved));

  // ---------- 6. the new shop owner signs in to their desk ----------
  // (Their queue desk lists Fade Lab once the site has been rebuilt with it; here, their login's role.)
  const D = await open(partner, '/agreement/?emulator', LAPTOP, 'partner-again');
  ok(await waitText(D, '[data-status]', /Your partner agreement with SNA Tech/) && await waitText(D, '[data-nav]', /Queue desk/), 'shop owner: their login is now Fade Lab’s shop owner', await txt(D, '[data-status]'));
  code = report();
} catch (e) {
  ok(false, 'the test ran to the end', String(e?.message ?? e));
  code = report();
} finally {
  await browser.close();
}
process.exit(code);
