// Travel time from start to finish on the emulators: the customer asks on their ticket, the server
// asks a stand-in for Google's routes, the ticket says when to set off, and the server tells the
// phone when it is time. Also: what is kept, what is not, and what happens when Google is down.
//   npm run build:test && npm run test:travel
import http from 'node:http';
import { launch, open, ok, report, signIn, sleep, tap, txt, waitText, ORIGIN, PHONE } from './harness.mjs';
import { seedBusy } from './seed-busy.mjs';

const asks = [], got = [];
let down = false;
const body = (q) => new Promise((r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => r(JSON.parse(b))); });
const routes = http.createServer(async (q, r) => {
  const b = await body(q); asks.push(b);
  if (down) { r.statusCode = 500; return r.end('{}'); }
  r.end(JSON.stringify({ routes: [b.travelMode === 'DRIVE' ? { duration: '470s', distanceMeters: 3219 } : { duration: '2280s', distanceMeters: 2900 }] }));
}).listen(Number(new URL(process.env.ROUTES_URL).port), '127.0.0.1');
const fcm = http.createServer(async (q, r) => { got.push(await body(q)); r.end('{}'); }).listen(Number(new URL(process.env.FCM_URL).port), '127.0.0.1');

const { uid, day, now, url, ADMIN } = await seedBusy();
const key = async (who) => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${who}@layout.test`, password: 'test-pass-1', returnSecureToken: true }) })).json()).idToken;
const enc = (v) => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
const SAM = await key('sam');
const call = (name, data, token = SAM) => fetch(`http://127.0.0.1:5001/demo-chairqueue/europe-west2/${name}`, { method: 'POST', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const alert = url(`boards/hampton-vale/alerts/${uid.sam}`);
const save = (data) => fetch(`${alert}?${Object.keys(data).map((k) => `updateMask.fieldPaths=${k}`).join('&')}`, { method: 'PATCH', headers: { Authorization: `Bearer ${SAM}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) }) }).then((r) => r.status);
const wait = async (test) => { for (let i = 0; i < 40; i++) { const m = got.find(test); if (m) return m; await sleep(250); } return null; };
const HOME = { latitude: 52.5512345, longitude: -0.2612345, accuracy: 10 };

const browser = await launch();
try {
  // ---------- on the ticket ----------
  const ctx = await browser.createBrowserContext();
  await ctx.overridePermissions(ORIGIN, ['geolocation']);
  const C = await open(ctx, '/signin/?emulator', PHONE, 'customer');
  await signIn(C, '#si-form', 'sam@layout.test');
  await C.waitForFunction(() => location.pathname === '/account/', { timeout: 15000 }).catch(() => {});
  await C.setGeolocation(HOME);
  await C.goto(`${ORIGIN}/queue/hampton-vale/?emulator`, { waitUntil: 'load' });
  ok(await waitText(C, '[data-trip-box]', /How long will it take me to get there\?.*do not keep it/, 15000), 'the ticket offers the travel time and says the location is not kept', await txt(C, '[data-ticket]'));
  ok(asks.length === 0, 'nothing is asked until the customer taps');
  await C.$eval('[data-trip-box]', (e) => e.scrollIntoView({ block: 'center' }));
  await C.screenshot({ path: '.check/travel-0-ask.png' });
  await tap(C, '[data-trip]');
  ok(await waitText(C, '[data-trip-box]', /2\.0 miles to the shop.*8 min\s*by car.*38 min\s*on foot/, 15000), 'the distance, by car and on foot', await txt(C, '[data-trip-box]'));
  ok(/Set off at about \d+:\d\d [ap]m to be there by|Set off now/.test(await txt(C, '[data-trip-box]')), 'and when to set off', await txt(C, '[data-trip-box]'));
  const from = asks[0]?.origin.location.latLng;
  ok(asks.length === 2 && from.latitude === 52.551 && from.longitude === -0.261, 'the map service gets a rounded place', JSON.stringify(asks[0]));
  ok(!/sam|Sam|hampton/i.test(JSON.stringify(asks)), 'and no name, account or shop');
  ok(asks.find((a) => a.travelMode === 'DRIVE')?.routingPreference === 'TRAFFIC_AWARE', 'driving counts the traffic');
  const car = await txt(C, '.u-trip__when');
  await C.$eval('[data-trip-box]', (e) => e.scrollIntoView({ block: 'center' }));
  await C.screenshot({ path: '.check/travel-1-ticket.png', fullPage: true });
  await tap(C, '[data-trip-by="walk"]');
  await sleep(500);
  ok(await C.$eval('[data-trip-by="walk"]', (b) => b.getAttribute('aria-pressed')) === 'true' && await txt(C, '.u-trip__when') !== car, 'walking instead changes when to set off', await txt(C, '.u-trip__when'));
  ok(await C.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the ticket still fits the phone');
  ok(!(await C.evaluate(() => JSON.stringify(localStorage))).includes('52.55'), 'the phone does not keep the place either');

  // ---------- joining ----------
  const N = await open(await (async () => { const c = await browser.createBrowserContext(); await c.overridePermissions(ORIGIN, ['geolocation']); return c; })(), '/signin/?emulator', PHONE, 'new');
  await signIn(N, '#si-form', 'newcust@layout.test');
  await N.waitForFunction(() => location.pathname === '/account/', { timeout: 15000 }).catch(() => {});
  await N.setGeolocation(HOME);
  await N.goto(`${ORIGIN}/queue/hampton-vale/?emulator`, { waitUntil: 'load' });
  await N.waitForSelector('[data-join]:not([disabled])', { timeout: 15000 });
  await tap(N, '[data-join]');
  await N.waitForSelector('[data-profile-form]:not([hidden])', { timeout: 10000 });
  await N.type('[data-profile-form] [name=name]', 'Nia'); await N.type('[data-profile-form] [name=mobile]', '07700900456');
  await tap(N, '[data-profile-submit]');
  await N.waitForSelector('[data-join-form]:not([hidden])', { timeout: 10000 });
  await tap(N, '[data-join-trip] [data-trip]');
  ok(await waitText(N, '[data-join-trip]', /2\.0 miles.*We’ve filled in .*, so you arrive around/, 15000), 'joining: the time is worked out and filled in', await txt(N, '[data-join-trip]'));
  const eta = await N.$eval('[name=etaOther]', (i) => Number(i.value));
  ok(eta >= 10 && eta <= 180, 'with a time that suits the queue', String(eta));
  await N.screenshot({ path: '.check/travel-2-join.png' });
  await tap(N, '[data-join-submit]');
  ok(await waitText(N, '[data-trip-box]', /2\.0 miles.*by car/, 15000), 'and the new ticket already has the travel time', await txt(N, '[data-ticket]'));

  // ---------- the server: what is accepted ----------
  ok((await call('travelTime', { shop: 'hampton-vale', from: [52.5, -0.2], to: [52.53, -0.27] }, null)).status === 401, 'only someone signed in can ask');
  ok((await call('travelTime', { shop: 'hampton-vale', from: ['a', 1] })).status === 400 && (await call('travelTime', { shop: 'nowhere', from: [52.5, -0.2] })).status === 400, 'a place that is not one, or an unknown shop, is refused');
  down = true;
  const rough = (await call('travelTime', { shop: 'hampton-vale', from: [52.551, -0.261], to: [52.5325525, -0.2769699] })).result;
  ok(rough?.about === true && rough.car.mins > 3 && rough.walk.mins > 20, 'when the map service is down, a rough time from the distance', JSON.stringify(rough));
  down = false;
  const month = new Date().toISOString().slice(0, 7);
  const count = await (await fetch(url(`travelMonths/${month}`), { headers: ADMIN })).json();
  ok(Object.keys(count.fields ?? {}).join() === 'n', 'the server keeps a count for the month and nothing else', JSON.stringify(count.fields));
  await fetch(url(`travelMonths/${month}`), { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: { n: enc(4500) } }) });
  const before = asks.length;
  ok((await call('travelTime', { shop: 'hampton-vale', from: [52.551, -0.261], to: [52.5325525, -0.2769699] })).result?.about === true && asks.length === before, 'at the month’s limit it stops asking, so it stays free');
  let last; for (let i = 0; i < 14; i++) last = await call('travelTime', { shop: 'hampton-vale', from: [52.551, -0.261], to: [52.5325525, -0.2769699] });
  ok(last.status === 429, 'one customer cannot ask over and over', String(last.status));

  // ---------- told to set off, and the Android card ----------
  const trip = { by: 'car', car: 1, foot: 38, far: 3219 };
  const base = { day, at: now, name: 'Hampton Barbers', page: '/queue/hampton-vale/', lead: 1, fcm: 'app-token:0123456789_abcdefghij' };
  ok(await save({ ...base, car: 20 }) === 403 && await save({ ...base, ...trip, by: 'bus' }) === 403 && await save({ ...base, ...trip, far: 9e6 }) === 403, 'a journey that is not one is refused');
  ok(await save({ ...base, ...trip, lat: 52 }) === 403, 'and so is a place');
  ok(await save({ ...base, ...trip, card: true }) === 200, 'the distance, the minutes and the way are kept');
  await call('queueMoved', { shop: 'hampton-vale' });
  const card = await wait((m) => m.data?.card);
  const state = card && JSON.parse(card.data.card);
  ok(state?.step === 1 && /^Set off at about /.test(state.detail) && state.trip === '2.0 miles · 1 min by car · 38 min on foot' && !card.notification && card.android.priority === 'high' && card.data.shop === 'Hampton Barbers', 'Android gets the card, as data the app draws', JSON.stringify(card));
  ok(!got.some((m) => m.data?.stage === 'go' || m.data?.stage === 'trip'), 'too early to set off, and no second message on top of the card');
  await fetch(alert, { method: 'DELETE', headers: ADMIN });
  await save({ ...base, ...trip }); await call('queueMoved', { shop: 'hampton-vale' });
  const note = await wait((m) => m.data?.stage === 'trip');
  ok(/^Set off at about/.test(note?.notification.title ?? '') && /2\.0 miles away: 1 min by car or 38 min on foot\. About \d+ minutes to your turn/.test(note.notification.body), 'without the card, a message with the distance, both times and the time left', JSON.stringify(note));
  await save({ card: true });
  await save({ car: 60 });
  await call('queueMoved', { shop: 'hampton-vale' });
  const go = await wait((m) => m.data?.stage === 'go');
  ok(/^Time to set off for Hampton Barbers$/.test(go?.notification.title ?? '') && /2\.0 miles away: 1 hr by car or 38 min on foot\. About \d+ minutes to your turn/.test(go.notification.body), 'time to set off: told, with the journey', JSON.stringify(go));
  ok(await wait((m) => m.data?.card && m.data.card !== 'end' && JSON.parse(m.data.card).stage === 'go'), 'and the card changes to say so');
  await call('queueMoved', { shop: 'hampton-vale' }); await sleep(1000);
  ok(got.filter((m) => m.data?.stage === 'go').length === 1, 'told once');
  await fetch(`${url('boards/hampton-vale')}?updateMask.fieldPaths=${encodeURIComponent(`t.\`${uid.sam}\``)}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: {} }) });
  await call('queueMoved', { shop: 'hampton-vale' });
  ok(await wait((m) => m.data?.card === 'end'), 'the ticket is over: the card is taken away');
  await sleep(500);
  ok((await fetch(alert, { headers: ADMIN })).status === 404, 'and the journey is deleted with it');
} finally { await browser.close(); routes.close(); fcm.close(); }
process.exit(report());
