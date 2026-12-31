// A busy Saturday at Hampton Barbers on the Firebase emulators, with long names and every kind
// of login: super admin, shop owner (signed agreement), co-admin, front desk, barber, a custom
// login that only sees takings, a customer with a loyalty card and a brand-new customer.
// Every password is test-pass-1; emails are <who>@layout.test. Shared by test-layout and test-attack.
import { ADMIN, P, proven, seed as put, seedPlatform, seedStaff, url } from './where.mjs';

export async function seedBusy() {
  // Every email is confirmed already, as Google's are.
  const account = async (email) => { const { localId } = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'test-pass-1', returnSecureToken: true }) })).json(); await proven(localId, email); return localId; };

  // Start from empty emulators, so the test can run again and again.
  await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' });
  for (const biz of ['hampton-barbers', 'kings']) await fetch(`http://127.0.0.1:8080/emulator/v1/projects/${P}/databases/${biz}/documents`, { method: 'DELETE' });
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${P}/accounts`, { method: 'DELETE' });
  const now = Date.now();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const uid = {};
  for (const who of ['super', 'owner', 'co', 'desk', 'barber', 'money', 'sam', 'newcust']) uid[who] = await account(`${who}@layout.test`);
  await seedPlatform(uid.super, { 'hampton-vale': { name: 'Hampton Barbers', area: 'Hampton Vale', place: '110 Four Chimneys Crescent, Hampton Vale, Peterborough PE7 8FH', phone: '01733 247848', hours: 'Mon to Sat 9am to 7pm, Sun 10am to 4pm', directionsUrl: '', status: 'live', queue: 1, loyalty: 6, offer: 10, tryOn: 1, tryCap: 0, website: '', updatedAt: now } });
  await put('agreements/ag1', { shop: 'hampton-vale', status: 'active', title: 'ChairQueue partner agreement', version: '1', body: 'Terms.', hash: 'x', partnerEmail: 'owner@layout.test', ownerName: 'Ali Khan', createdAt: now, createdBy: uid.super, signed: { uid: uid.owner, email: 'owner@layout.test', name: 'Ali Khan', at: now, hash: 'x' }, counter: { uid: uid.super, name: 'Saeed', at: now } });
  const staff = { owner: ['Ali Khan', 'admin', '', { agreement: 'ag1' }], co: ['Bilal', 'coadmin', ''], desk: ['Front Desk', 'desk', ''], barber: ['Jay', 'barber', 'b1'], money: ['Accountant', 'staff', '', { perms: ['reports'] }] };
  for (const [k, [name, role, b, extra]] of Object.entries(staff)) await seedStaff(uid[k], { email: `${k}@layout.test`, name, shop: 'hampton-vale', b, role, at: now, ...(extra ?? {}) });
  const t = {};
  const names = ['Maximilian Alexander', 'Sam', 'Oluwaseun', 'Jo', 'Christopher-James', 'Ahmed', 'Lee', 'Tom'];
  names.forEach((n, i) => { t[`w${i}`] = { n: i + 1, s: i < 2 ? 'chair' : i < 6 ? 'here' : 'way', at: now - (40 - i * 4) * 60000, src: i % 3 ? 'desk' : 'web', eta: 20, ...(i < 2 ? { b: `b${i + 1}`, ct: now - (i + 1) * 9 * 60000 } : {}), ...(i >= 2 && i < 6 ? { arr: now - (30 - i * 3) * 60000 } : {}) }; });
  t[uid.sam] = { n: 9, s: 'way', at: now - 5 * 60000, src: 'web', eta: 30 };
  await put('boards/hampton-vale', { v: 2, day, online: true, seq: 9, avg: 20, mode: 'auto', note: 'Card payments welcome. Back from lunch at 2pm.', done: 14, updatedAt: now, call: null, obs: { m: 0, k: 0 },
    staff: { b1: { name: 'Jay', chair: 1, on: true, brk: false, done: 6 }, b2: { name: 'Maximilian-Alexandr', chair: 2, on: true, brk: false, done: 5 }, b3: { name: 'Kev', chair: 3, on: true, brk: true, done: 3 }, b4: { name: 'Dan', chair: 4, on: false, brk: false, done: 0 } }, t });
  for (const [id, n] of Object.entries({ w0: names[0], w1: names[1], w2: names[2], w4: names[4] })) await put(`boards/hampton-vale/names/${id}`, { name: n, at: now });
  await put(`customers/${uid.sam}`, { name: 'Sam', email: 'sam@layout.test', mobile: '07700900123', at: now, seen: now, biz: ['hampton-barbers'] });
  await put(`@hampton-barbers/customers/${uid.sam}`, { name: 'Sam', email: 'sam@layout.test', mobile: '07700900123', at: now, seen: now });
  await put(`boards/hampton-vale/names/${uid.sam}`, { name: 'Sam', at: now });
  await put(`boards/hampton-vale/loyalty/${uid.sam}`, { at: now - 9e8, stamps: 4, visits: 4, free: 0, last: now - 9e7 });
  for (let i = 0; i < 12; i++) await put(`boards/hampton-vale/sales/s${i}`, { shop: 'hampton-vale', day, at: now - i * 18e5, ts: new Date(now - i * 18e5).toISOString().replace(/\.\d+Z/, 'Z'), b: `b${(i % 2) + 1}`, bn: i % 2 ? 'Maximilian-Alexandr' : 'Jay', chair: (i % 2) + 1, n: i + 1, src: 'desk', svc: i % 3 ? 'Gents Skin Fade' : 'Gents Cut', price: i % 3 ? 1800 : 1500, pay: i % 2 ? 'cash' : 'online', wait: 10, mins: 22, by: uid.desk });


  return { uid, now, day, put, url, ADMIN };
}
