// For the tests: which database a record is in, on the local emulators (never a real project).
// ChairQueue's own records are in the main database; everything inside a shop is in its owner's.
// A path may say so itself: '@biz-a/customers/x' is that owner's copy, '@/shops/x' the main list.
export const P = 'demo-chairqueue';
export const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
export const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const bizOfShop = new Map([['hampton-vale', 'hampton-barbers'], ['kings', 'kings'], ['rivergate', 'kings']]);
export const shopIs = (shop, biz) => bizOfShop.set(shop, biz);
export const bizOf = (shop) => bizOfShop.get(shop) ?? 'hampton-barbers';
const INSIDE = ['boards', 'menus', 'tryonShops', 'tickets', 'aiShops', 'gbpLinks'];
export function split(path) {
  const m = /^@([^/]*)\/(.*)$/.exec(path);
  if (m) return [m[1] || '(default)', m[2]];
  const [top, id] = path.split('/');
  return [INSIDE.includes(top) ? bizOf(id) : top === 'bizMenus' ? id : top === 'staff' ? 'hampton-barbers' : '(default)', path];
}
export const root = (db = '(default)') => `http://127.0.0.1:8080/v1/projects/${P}/databases/${db}/documents`;
export const url = (path) => { const [db, p] = split(path); return `${root(db)}/${p}`; };
export const name = (path) => { const [db, p] = split(path); return `projects/${P}/databases/${db}/documents/${p}`; };
export const enc = (v) => v === null ? { nullValue: null }
  : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'string' ? { stringValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
// Saves a record past the rules, as the server would.
export async function seed(path, data) {
  const r = await fetch(url(path), { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: enc(data).mapValue.fields }) });
  if (!r.ok) throw new Error(`seed ${path}: ${r.status} ${await r.text()}`);
}
// What the server does when a business is added, a shop saved, and a login made.
export async function seedBusiness(biz, more = {}) {
  const now = Date.now(), d = { name: biz, prices: 'shop', createdAt: now, updatedAt: now, ...more };
  await seed(`@${biz}/businesses/${biz}`, d);
  await seed(`@/businesses/${biz}`, d);
}
export async function seedShop(shop, biz, more = {}) {
  shopIs(shop, biz);
  const d = { name: shop, place: 'x', phone: '', hours: '', directionsUrl: '', status: 'live', queue: 1, updatedAt: Date.now(), ...more, biz };
  await seed(`@${biz}/shops/${shop}`, d);
  await seed(`@/shops/${shop}`, d);
}
export async function seedSuper(uid, bizs) {
  for (const db of ['', ...bizs]) await seed(`@${db}/site/owner`, { uid });
}
export async function seedStaff(uid, d) {
  const biz = bizOf(d.shop);
  await seed(`@${biz}/staff/${uid}`, d);
  await seed(`@/logins/${uid}`, { biz, shop: d.shop, role: d.role });
}
// The three shops the browser tests use: Hampton under one owner, Kings and Rivergate under another. Details stay as in site.ts.
export const TEST_SHOPS = {
  'hampton-vale': { name: 'Hampton Barbers', area: 'Hampton Vale', place: '110 Four Chimneys Crescent, Hampton Vale, Peterborough PE7 8FH', phone: '01733 247848' },
  kings: { name: 'Kings Barbers', area: 'Orton', place: 'Orton, Peterborough' },
  rivergate: { name: 'Rivergate Barbers', area: 'Rivergate', place: 'Rivergate Shopping Centre, Peterborough' },
};
export async function seedPlatform(superUid, more = {}) {
  await seedSuper(superUid, ['hampton-barbers', 'kings']);
  for (const [shop, d] of Object.entries(TEST_SHOPS)) {
    if ((await fetch(url(`shops/${shop}`), { headers: ADMIN })).ok) continue; // the test has set it up already
    if (shop !== 'rivergate') await seedBusiness(bizOf(shop), { name: d.name });
    await seedShop(shop, bizOf(shop), { ...d, ...(more[shop] ?? {}) });
  }
}
// An account made with an email and password can do nothing as a customer until its email is
// confirmed. This marks it so (as pressing the link in the email does) and signs in again, because
// a sign-in says whether the email was confirmed when it was made.
export async function proven(uid, email, password = 'test-pass-1') {
  await fetch(`${AUTH}/projects/${P}/accounts:update`, { method: 'POST', headers: ADMIN, body: JSON.stringify({ localId: uid, emailVerified: true }) });
  return fetch(`${AUTH}/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
}
// Presses the link in the newest "confirm your email" sent to this address.
export async function pressEmailLink(email) {
  for (let i = 0; i < 40; i++) {
    const { oobCodes = [] } = await (await fetch(`${AUTH.replace(/\/identitytoolkit.*/, '')}/emulator/v1/projects/${P}/oobCodes`)).json();
    const mail = oobCodes.filter((c) => c.requestType === 'VERIFY_EMAIL' && c.email === email).at(-1);
    if (mail) return (await fetch(mail.oobLink, { redirect: 'manual' })).status < 400; // it then goes on to our page
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}
