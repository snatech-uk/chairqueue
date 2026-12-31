// Turn alerts from start to finish, on the local emulators (auth, Firestore and functions):
// a customer turns alerts on from their ticket, the shop runs its queue, and the server sends
// "about 20 minutes", "about 10 minutes", "you're next" and "it's your turn" to the phone.
// A stand-in for the phone's message service on this computer receives the real encrypted
// messages and opens them with the phone's key, so each message's words are checked.
// Also: the service worker shows a message, the site can be installed as an app, the database
// rules keep alert addresses private, and the address is deleted when the ticket closes.
//
//   npm run build
//   firebase emulators:exec --config firebase.alt-ports.json --only auth,firestore,functions --project hampton-barbers \
//     "HB_AUTH=9391 HB_FS=8391 HB_FN=5391 HB_ORIGIN=http://127.0.0.1:4599 node --import ./scripts/ports.mjs scripts/test-turn-alerts.mjs .check"
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, stat, mkdtemp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { launch, open, sleep, tap, txt, waitText, editBoard, ok, report, errs, PHONE, ORIGIN, BASE, DIST, MIME } from './harness.mjs';
import { shops, openDesk, signedInPhone, joinOnline, ticketId, customer, url, ADMIN } from './video/setup.mjs';

const ece = createRequire(import.meta.url)('../functions/node_modules/http_ece');
const shotDir = process.argv[2];
const here = new URL(ORIGIN);
if (here.hostname !== '127.0.0.1') throw new Error('Run with HB_ORIGIN=http://127.0.0.1:4599: the service worker needs a secure address.');

// ---- the site, served from a real address (the service worker script is fetched from here) ----
const site = http.createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, ORIGIN).pathname);
  let f = path.join(DIST, p.slice(BASE.length));
  if (p.endsWith('/')) f = path.join(f, 'index.html');
  try { await stat(f); res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] ?? 'application/octet-stream' }); res.end(await readFile(f)); }
  catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => site.listen(Number(here.port), '127.0.0.1', r));

// ---- a stand-in for the phone maker's message service ----
const tmp = await mkdtemp(path.join(os.tmpdir(), 'cq-push-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=127.0.0.1', '-days', '1', '-keyout', `${tmp}/k.pem`, '-out', `${tmp}/c.pem`], { stdio: 'ignore' });
const phoneKey = crypto.createECDH('prime256v1'); phoneKey.generateKeys();
const phoneAuth = crypto.randomBytes(16);
const got = [];
let answer = 201;
const service = https.createServer({ key: await readFile(`${tmp}/k.pem`), cert: await readFile(`${tmp}/c.pem`) }, (req, res) => {
  const parts = [];
  req.on('data', (c) => parts.push(c));
  req.on('end', () => {
    try {
      const msg = JSON.parse(ece.decrypt(Buffer.concat(parts), { version: 'aes128gcm', privateKey: phoneKey, authSecret: phoneAuth }).toString());
      got.push({ ...msg, signed: /^vapid t=.+, k=.+/.test(req.headers.authorization ?? ''), urgency: req.headers.urgency });
    } catch (e) { got.push({ error: String(e.message) }); }
    res.writeHead(answer); res.end();
  });
});
await new Promise((r) => service.listen(5897, '127.0.0.1', r));
const ENDPOINT = 'https://127.0.0.1:5897/send/sam';
const waitFor = async (stage, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { const m = got.find((x) => x.stage === stage); if (m) return m; await sleep(250); } return null; };

const alertDoc = async (uid) => { const r = await fetch(url(`boards/hampton-vale/alerts/${uid}`), { headers: ADMIN }); return r.status === 200 ? (await r.json()).fields : null; };
const signInToken = async (email) => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'test-pass-1', returnSecureToken: true }) })).json()).idToken;
// The phone that changes the queue tells the server, as the site does.
const change = async (fields) => { await editBoard(fields); await fetch('http://127.0.0.1:5001/demo-chairqueue/europe-west2/queueMoved', { method: 'POST', headers: { Authorization: `Bearer ${await signInToken('sam@test.local')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { shop: 'hampton-vale' } }) }); };
const shot = async (pg, name) => { if (shotDir) await pg.screenshot({ path: `${shotDir}/alerts-${name}.png`, fullPage: true }); };

const browser = await launch();
try {
  await shops();
  // ---- the site can be installed as an app ----
  {
    const F = await open(browser.defaultBrowserContext(), '/', PHONE, 'front'); // not a private window: Chrome never offers to install from one
    await F.waitForFunction(() => navigator.serviceWorker?.controller || navigator.serviceWorker?.getRegistration().then((r) => Boolean(r?.active)), { timeout: 15000 }).catch(() => {});
    const cdp = await F.createCDPSession();
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    ok(installabilityErrors.length === 0, 'the site can be installed as an app', JSON.stringify(installabilityErrors));
    const m = await cdp.send('Page.getAppManifest');
    ok(/"display": "standalone"/.test(m.data) && (m.errors ?? []).length === 0, 'the app manifest opens full screen, with no errors', JSON.stringify(m.errors));
    ok(await F.$eval('[data-mine-ticket]', (el) => el.hidden), 'the front page shows no ticket link to someone without a ticket');
    await F.close();
  }

  // Six walk-ins; Tom, Ravi and Jake are in the chairs. Sam joins online, ten minutes away.
  const D = await openDesk(browser, { walkIns: ['Tom', 'Ravi', 'Jake', 'Leo', 'Omar', 'Kai'], seat: 3 });
  const ctx = await signedInPhone(browser, 'sam@test.local', 'Sam', PHONE);
  await ctx.overridePermissions(ORIGIN, ['notifications']);
  const P = await joinOnline(ctx, PHONE, 'Sam', { eta: 10 });
  const sam = await ticketId(7);
  ok(Boolean(sam), 'Sam has number 7');

  // ---- turning alerts on ----
  ok(await waitText(P, '[data-alerts]', /Alert me when it’s nearly my turn/, 10000), 'the ticket offers turn alerts', await txt(P, '[data-ticket]'));
  ok(/about 20 minutes to your turn, again at about 10 minutes, when you’re next, and when a barber calls you/.test(await txt(P, '[data-alerts]')), 'it says which alerts will come');
  const fits = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  ok(await fits(P), 'the ticket with the alert button fits the phone screen');
  await shot(P, '1-offer');
  {
    // On an iPhone, in Safari (not yet added to the Home Screen), alerts are not possible yet.
    const I = await ctx.newPage();
    await I.setViewport(PHONE);
    await I.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1');
    await I.evaluateOnNewDocument(() => { delete window.PushManager; });
    await I.goto(`${ORIGIN}${BASE}/queue/hampton-vale/?emulator`, { waitUntil: 'load' });
    ok(await waitText(I, '[data-alerts]', /Add ChairQueue to your Home Screen first: tap the Share button/, 15000), 'an iPhone in Safari is told to add ChairQueue to the Home Screen first', await txt(I, '[data-alerts]'));
    ok(await fits(I), 'the iPhone message fits the phone screen');
    await shot(I, '1b-iphone');
    await I.close();
  }
  // Headless Chrome cannot reach a real message service: the phone's subscription is played
  // by the stand-in above, with a key pair made here so its messages can be opened.
  await P.evaluate((endpoint, p256dh, auth) => {
    const sub = { endpoint, toJSON: () => ({ endpoint, keys: { p256dh, auth } }), unsubscribe: async () => true };
    PushManager.prototype.getSubscription = async () => null;
    PushManager.prototype.subscribe = async () => sub;
  }, ENDPOINT, phoneKey.getPublicKey().toString('base64url'), phoneAuth.toString('base64url'));
  await tap(P, '[data-alerts-on]');
  ok(await waitText(P, '[data-alerts]', /Turn alerts are on/, 15000), 'alerts turn on from the ticket', await txt(P, '[data-alerts]'));
  await shot(P, '2-on');
  const saved = await alertDoc(sam);
  ok(saved?.endpoint?.stringValue === ENDPOINT && saved?.name?.stringValue === 'Hampton Barbers' && saved?.page?.stringValue === `${BASE}/queue/hampton-vale/` && !saved?.sent, 'the phone’s alert address is saved under Sam’s account', JSON.stringify(saved));
  await sleep(2500);
  ok(got.length === 0, 'nothing is sent while the turn is far off', JSON.stringify(got));

  // ---- about 20 minutes ----
  // Cuts are quick today: the shop's usual cut time drops, and the wait with it.
  await change({ avg: 10, updatedAt: Date.now() });
  const m20 = await waitFor('m20');
  ok(m20 && /^About (20|15) minutes to go at Hampton Barbers$/.test(m20.title) && /^Number 7: You’re 4th in line\. Start making your way soon\.$/.test(m20.body), 'about 20 minutes to go: sent, with the number and the place', JSON.stringify(m20 ?? got));
  ok(m20?.signed && m20?.urgency === 'high' && m20?.url === `${BASE}/queue/hampton-vale/` && m20?.tag === 'cq-turn', 'the message is signed, urgent, and opens the ticket', JSON.stringify(m20));

  // ---- about 10 minutes ----
  await change({ [`t.\`${sam}\`.s`]: 'here', [`t.\`${sam}\`.arr`]: Date.now(), avg: 5, updatedAt: Date.now() });
  const m10 = await waitFor('m10');
  ok(m10 && /^(About (5|10) minutes to go|Nearly your turn) at Hampton Barbers$/.test(m10.title) && /Please stay close\.$/.test(m10.body), 'about 10 minutes to go: sent', JSON.stringify(m10 ?? got));

  // ---- you're next: Leo, Omar and Kai are called, and Sam is first in the shop ----
  for (const b of ['b1', 'b2', 'b3']) {
    await tap(D, `[data-finish="${b}"]`);
    await D.waitForSelector('dialog.pay[open]', { timeout: 8000 }); await sleep(300);
    await tap(D, '.pay [data-svc="0"]'); await tap(D, '.pay [data-pay="cash"]'); await tap(D, '.pay [data-save]'); await sleep(900);
    await tap(D, `[data-call="${b}"]`); await sleep(900);
  }
  const nx = await waitFor('next');
  ok(nx?.title === 'You’re next at Hampton Barbers' && nx?.body === 'Number 7: a barber will call you in a moment.', 'you’re next: sent', JSON.stringify(nx ?? got));

  // ---- it's your turn ----
  await tap(D, '[data-finish="b1"]');
  await D.waitForSelector('dialog.pay[open]', { timeout: 8000 }); await sleep(300);
  await tap(D, '.pay [data-svc="0"]'); await tap(D, '.pay [data-pay="cash"]'); await tap(D, '.pay [data-save]'); await sleep(900);
  await tap(D, '[data-call="b1"]');
  const turn = await waitFor('called');
  ok(turn?.title === 'It’s your turn at Hampton Barbers' && /^Number 7: come to chair 1 with Danny\. Your barber is ready for you\.$/.test(turn?.body ?? ''), 'it’s your turn: sent, with the chair and the barber', JSON.stringify(turn ?? got));
  ok(await waitText(P, '[data-ticket]', /It’s your turn/, 10000), 'the ticket on the phone shows it’s their turn');
  const stages = got.map((x) => x.stage);
  ok(JSON.stringify(stages) === JSON.stringify(['m20', 'm10', 'next', 'called']), 'each alert came once, in order, and nothing else', stages.join(', '));
  ok(!got.some((x) => x.error), 'every message could be opened with the phone’s key', JSON.stringify(got.filter((x) => x.error)));

  // ---- the service worker shows a message, and replaces the older one ----
  {
    const cdp = await P.createCDPSession();
    const regs = new Promise((r) => cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { const x = e.registrations.find((g) => g.scopeURL === `${ORIGIN}${BASE}/`); if (x) r(x.registrationId); }));
    await cdp.send('ServiceWorker.enable');
    const registrationId = await Promise.race([regs, sleep(8000).then(() => null)]);
    ok(Boolean(registrationId), 'the service worker is running for the whole site', String(registrationId));
    for (const d of [{ title: 'About 10 minutes to go at Hampton Barbers', body: 'old', stage: 'm10' }, { title: 'It’s your turn at Hampton Barbers', body: 'Number 7: come to chair 1 with Danny.', stage: 'called', url: `${BASE}/queue/hampton-vale/` }]) {
      await cdp.send('ServiceWorker.deliverPushMessage', { origin: ORIGIN, registrationId, data: JSON.stringify(d) });
      await sleep(800);
    }
    const shown = await P.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, keep: n.requireInteraction, url: n.data?.url })));
    ok(shown.length === 1 && shown[0].title === 'It’s your turn at Hampton Barbers' && shown[0].tag === 'cq-turn' && shown[0].keep && shown[0].url === `${BASE}/queue/hampton-vale/`, 'the phone shows the newest alert, replacing the older one', JSON.stringify(shown));
  }

  // ---- privacy: the address is Sam's alone, and goes when the ticket closes ----
  await customer('ali@test.local', 'Ali');
  const ali = await signInToken('ali@test.local');
  const asAli = (method, body) => fetch(url(`boards/hampton-vale/alerts/${sam}`), { method, headers: { Authorization: `Bearer ${ali}`, 'Content-Type': 'application/json' }, body });
  ok((await asAli('GET')).status === 403, 'another customer cannot read Sam’s alert address');
  ok((await asAli('PATCH', JSON.stringify({ fields: { endpoint: { stringValue: 'https://evil.example/x' } } }))).status === 403, 'another customer cannot change it');
  const samToken = await signInToken('sam@test.local');
  const own = await (await fetch(`${url(`boards/hampton-vale/alerts/${sam}`)}?updateMask.fieldPaths=sent`, { method: 'PATCH', headers: { Authorization: `Bearer ${samToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { sent: { arrayValue: {} } } }) })).status;
  ok(own === 403, 'Sam’s own phone cannot reset which alerts were sent', String(own));
  const aliUid = (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:lookup?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: ali }) })).json()).users[0].localId;
  const noTicket = await (await fetch(url(`boards/hampton-vale/alerts/${aliUid}`), { method: 'PATCH', headers: { Authorization: `Bearer ${ali}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { endpoint: { stringValue: ENDPOINT }, p256dh: { stringValue: 'x' }, auth: { stringValue: 'y' }, day: { stringValue: '2026-12-05' }, at: { integerValue: '1' }, name: { stringValue: 'x' }, page: { stringValue: '/' } } }) })).status;
  ok(noTicket === 403, 'nobody without a ticket at the shop can save an alert address', String(noTicket));

  await tap(D, '[data-finish="b1"]');
  await D.waitForSelector('dialog.pay[open]', { timeout: 8000 }); await sleep(300);
  await tap(D, '.pay [data-svc="0"]'); await tap(D, '.pay [data-pay="cash"]'); await tap(D, '.pay [data-save]');
  let gone = false;
  for (let i = 0; i < 40 && !gone; i++) { await sleep(250); gone = !(await alertDoc(sam)); }
  ok(gone, 'when the cut is finished, the alert address is deleted');
  await shot(P, '3-done');

  // ---- a second visit the same day: alerts were on, so they stay on for the new ticket ----
  {
    await waitText(P, '[data-ticket]', /All done, Sam/, 10000);
    await tap(P, '[data-done]');
    got.length = 0;
    await P.waitForSelector('[data-join]:not([disabled])', { timeout: 10000 });
    await tap(P, '[data-join]');
    await P.waitForSelector('#join-dialog [data-step="join"]:not([hidden])', { timeout: 15000 });
    await tap(P, '#join-dialog input[name=eta][value="10"]');
    await P.$eval('[data-join-form]', (f) => f.requestSubmit());
    let again = null;
    for (let i = 0; i < 60 && !again; i++) { await sleep(250); again = await alertDoc(sam); }
    ok(again?.endpoint?.stringValue === ENDPOINT, 'second visit: this phone is registered again by itself', JSON.stringify(again));
    ok(await waitText(P, '[data-alerts]', /Turn alerts are on/, 10000), 'second visit: the ticket says alerts are on, and they are');
    await change({ [`t.\`${sam}\`.s`]: 'here', [`t.\`${sam}\`.arr`]: Date.now(), updatedAt: Date.now() });
    await tap(D, '[data-call="b1"]');
    const called = await waitFor('called');
    ok(/^Number 8: come to chair 1/.test(called?.body ?? ''), 'second visit: it’s your turn is sent for the new number', JSON.stringify(called ?? got));
    await tap(D, '[data-finish="b1"]');
    await D.waitForSelector('dialog.pay[open]', { timeout: 8000 }); await sleep(300);
    await tap(D, '.pay [data-svc="0"]'); await tap(D, '.pay [data-pay="cash"]'); await tap(D, '.pay [data-save]'); await sleep(1500);
  }

  // ---- an address that no longer works is forgotten ----
  {
    const ctx2 = await signedInPhone(browser, 'kim@test.local', 'Kim', PHONE);
    await ctx2.overridePermissions(ORIGIN, []); // notifications blocked on this phone
    const K = await joinOnline(ctx2, PHONE, 'Kim', { here: true });
    ok(await waitText(K, '[data-alerts]', /Alerts are blocked on this phone.*allow notifications for this site/, 10000), 'a phone that blocked notifications is told how to allow them', await txt(K, '[data-alerts]'));
    ok(await fits(K), 'the blocked message fits the phone screen');
    await shot(K, '1c-blocked');
    await ctx2.overridePermissions(ORIGIN, ['notifications']);
    await K.reload({ waitUntil: 'load' });
    await K.waitForSelector('[data-alerts-on]', { timeout: 15000 });
    await K.evaluate((endpoint) => {
      const sub = { endpoint, toJSON: () => ({ endpoint, keys: { p256dh: 'BHVJyNo9txQvWLLndDpE2JVdAhMXHH5WGuuEw3KU0d_i8Xkg8nSiOw8LgUXAMiQe8V9a3C2j3LHQRO9Z9YHcF5U', auth: 'AAAAAAAAAAAAAAAAAAAAAA' } }), unsubscribe: async () => true };
      PushManager.prototype.getSubscription = async () => null;
      PushManager.prototype.subscribe = async () => sub;
    }, 'https://127.0.0.1:5897/send/kim');
    answer = 410; // the phone has turned alerts off in its settings (switching alerts on already sends what is due)
    await tap(K, '[data-alerts-on]');
    await waitText(K, '[data-alerts]', /Turn alerts are on/, 15000);
    const kim = await ticketId(8);
    await change({ avg: 5, updatedAt: Date.now() });
    let forgotten = false;
    for (let i = 0; i < 60 && !forgotten; i++) { await sleep(250); forgotten = !(await alertDoc(kim)); }
    ok(forgotten, 'an alert address the phone has switched off is deleted');
    answer = 201;
  }

  // ---- the front page links to today's ticket ----
  {
    const F = await open(ctx, '/', PHONE, 'front-sam');
    ok(!(await F.$eval('[data-mine-ticket]', (el) => el.hidden)) && /Sam, at Hampton Barbers/.test(await txt(F, '[data-mine-ticket]')), 'the front page offers “Open my ticket” to someone with a ticket today', await txt(F, '[data-mine-ticket]'));
    await shot(F, '4-front');
  }
} finally {
  await browser.close();
  site.close(); service.close();
}
ok(!errs.length, 'no script errors', errs.join(' | '));
process.exit(report());
