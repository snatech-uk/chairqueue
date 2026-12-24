// The test shop every chapter starts from, on the Firebase emulators only: an owner, named
// barbers, the three shops' details, and a customer account or two.
import { renameBarber, open, signIn, waitText, setValue, submit, tap, sleep, newAccount } from '../harness.mjs';
import { LAPTOP } from './kit.mjs';

export const DOCS = 'http://127.0.0.1:8080/v1/projects/hampton-barbers/databases/(default)/documents';
export const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
export const str = (v) => ({ stringValue: v }), int = (v) => ({ integerValue: String(v) });
export const BARBERS = { b1: 'Danny', b2: 'Ali', b3: 'Marcus' };

export async function customer(email, name, mobile = '07700900123') {
  const made = await (await newAccount(email)).json();
  await fetch(`${DOCS}/customers/${made.localId}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: { name: str(name), email: str(email), mobile: str(mobile), at: int(1), seen: int(Date.now()) } }) });
  return made.localId;
}
export async function shops({ offer = 10, tryOn = 9 } = {}) {
  for (const [id, nm, o, t] of [['hampton-vale', 'Hampton Barbers', offer, tryOn], ['kings', 'Kings Barbers', 0, 3], ['rivergate', 'Rivergate Barbers', 0, 3]]) {
    await fetch(`${DOCS}/shops/${id}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: { name: str(nm), place: str(''), phone: str(''), hours: str(''), directionsUrl: str(''), offer: int(o), tryOn: int(t), tryCap: int(0), updatedAt: int(Date.now()) } }) });
  }
}

// Opens the queue desk as the owner, opens today's queue and names the barbers.
// `walkIns` are added in order; `seat` calls that many barbers (chair 1 first).
export async function openDesk(browser, { walkIns = [], seat = 0, shop = '' } = {}) {
  await newAccount('owner@test.local');
  const D = await open(await browser.createBrowserContext(), `/admin/live/?emulator${shop ? `&shop=${shop}` : ''}`, LAPTOP, 'desk');
  await signIn(D, '#qd-signin');
  await waitText(D, '[data-hd-email]', /owner@test\.local/);
  await D.waitForSelector('[data-open]', { timeout: 20000 });
  await tap(D, '[data-open]');
  await waitText(D, '#qd-status', /Live for everyone/);
  for (const [id, nm] of Object.entries(BARBERS)) { await renameBarber(D, id, nm); await sleep(400); }
  for (const nm of walkIns) { await setValue(D, '[data-add] input', nm); await submit(D, '[data-add]'); await sleep(500); }
  for (const b of Object.keys(BARBERS).slice(0, seat)) { await tap(D, `[data-call="${b}"]`); await sleep(600); }
  return D;
}

// A customer who already has an account, signed in on their own phone, takes a ticket.
// `here` joins from the code on the shop's door; otherwise they say they are `eta` minutes away.
export async function signedInPhone(browser, email, name, vp) {
  await customer(email, name);
  const ctx = await browser.createBrowserContext();
  const A = await open(ctx, '/account/?emulator', vp, `account-${name}`);
  await setValue(A, '[data-si-form] input[name=email]', email);
  await setValue(A, '[data-si-form] input[name=password]', 'test-pass-1');
  await submit(A, '[data-si-form]');
  await A.waitForSelector('[data-next]:not([hidden])', { timeout: 15000 });
  await A.close();
  return ctx;
}
export async function joinOnline(ctx, vp, name, { eta = 10, here = false, shop = 'hampton-vale' } = {}) {
  const P = await open(ctx, `/queue/${shop}/?emulator${here ? '&here=1' : ''}`, vp, `phone-${name}`);
  await P.waitForSelector('[data-join]:not([disabled])', { timeout: 20000 });
  await tap(P, '[data-join]');
  await P.waitForSelector('#join-dialog [data-step="join"]:not([hidden])', { timeout: 15000 });
  if (!here) await tap(P, `#join-dialog input[name=eta][value="${eta}"]`);
  await submit(P, '[data-join-form]');
  await P.waitForSelector('[data-ticket]:not([hidden])', { timeout: 15000 });
  return P;
}
// The id of today's ticket with this number.
export async function ticketId(n, shop = 'hampton-vale') {
  const { readBoard } = await import('../harness.mjs');
  const b = await readBoard(shop);
  return Object.entries(b.t).find(([, k]) => k.n === n)?.[0];
}

// Five weeks of believable test sales for one shop (the same generator the reports use for examples),
// written straight into the emulator so the takings pages have real records to show.
export const SERVICES = [['Gents Cut', 1700], ['Skin Fade', 2000], ['Gents Cut with Cut Throat', 2000], ['Wash & Cut', 2200], ['Crew Cut', 1200], ['Beard Trim', 1000], ['Cut & Beard', 2600], ['Father & Son', 3000], ['Children 5–15', 1300], ['Students 16–18', 1500], ['Over 65s', 1200]].map(([name, price]) => ({ name, price }));
export async function seedSales(shop = 'hampton-vale') {
  const S = await import('../../src/lib/sales.ts');
  const { londonDay } = await import('../../src/lib/board.ts');
  const staff = Object.entries(BARBERS).map(([id, label], i) => ({ id, label, chair: i + 1 }));
  const now = Date.now();
  const sales = S.exampleSales(shop, staff, SERVICES, now, londonDay(now), 35).map((x) => ({ ...x, id: x.id.replace(/^ex-/, 'seed-') }));
  const enc = (v) => typeof v === 'number' ? { integerValue: String(Math.round(v)) } : { stringValue: String(v) };
  const base = 'projects/hampton-barbers/databases/(default)/documents';
  for (let i = 0; i < sales.length; i += 300) {
    const writes = sales.slice(i, i + 300).map((x) => ({ update: { name: `${base}/boards/${shop}/sales/${x.id}`, fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, enc(v)])) } }));
    await fetch(`http://127.0.0.1:8080/v1/${base}:commit`, { method: 'POST', headers: ADMIN, body: JSON.stringify({ writes }) });
  }
  return sales.length;
}
