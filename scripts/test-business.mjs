// Checks that every business (a shop owner's company, with one or more shops) is sealed off from
// every other one, against the Firebase emulators (never the real project). Run: npm run test:business
// Who is who:
//   super        the super admin (site/owner)
//   aOwner       shop owner of business A (shops a-north and a-south)
//   aCo          a co-admin at A
//   aDesk        front desk at a-north only
//   aRoam        front desk at A with all branches
//   bOwner       shop owner of business B (shop b-high)
import * as Q from '../src/lib/board.ts';
import { ADMIN as KEY, AUTH, P, enc, name as NAME, proven, root, url, seed, seedBusiness, seedShop, seedStaff, seedSuper, shopIs } from './where.mjs';

const commitUrl = (path) => url(path).replace(/\/documents\/.*$/, '/documents:commit');
const res = [];
const ok = (c, label, detail = '') => res.push(`${c ? 'PASS' : 'FAIL'}  ${label}${!c && detail ? ': ' + detail : ''}`);
const allowed = (status, label) => ok(status === 200, label, `got ${status}`);
const refused = (status, label) => ok(status === 401 || status === 403, label, `got ${status}`);
const call = async (method, url, body, token) => (await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).status;
const signUp = async (email) => {
  const j = await (await fetch(`${AUTH}/accounts:signUp?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'test-pass-1', returnSecureToken: true }) })).json();
  return { token: (await (await proven(j.localId, email)).json()).idToken, uid: j.localId, email }; // its email is confirmed
};
const ADMIN = { token: 'owner' }; // the emulator's administrator: seeds data past the rules
const put = (who, path, data) => call('POST', commitUrl(path), { writes: [{ update: { name: NAME(path), fields: enc(data).mapValue.fields } }] }, who?.token);
const patch = (who, path, data, mask) => call('POST', commitUrl(path), { writes: [{ update: { name: NAME(path), fields: enc(data).mapValue.fields }, updateMask: { fieldPaths: mask }, currentDocument: { exists: true } }] }, who?.token);
const get = (who, path) => call('GET', url(path), undefined, who?.token);
const del = (who, path) => call('DELETE', url(path), undefined, who?.token);
const list = (who, shop) => call('POST', `${root('biz-a')}:runQuery`, { structuredQuery: { from: [{ collectionId: 'staff' }], where: { fieldFilter: { field: { fieldPath: 'shop' }, op: 'EQUAL', value: { stringValue: shop } } } } }, who?.token);
const now = Date.now();
const listShop = (who, shop) => call('POST', `${root('biz-a')}:runQuery`, { structuredQuery: { from: [{ collectionId: 'staff' }], where: { fieldFilter: { field: { fieldPath: 'shop' }, op: 'EQUAL', value: { stringValue: shop } } } } }, who?.token);
const [sup, aOwner, aCo, aDesk, aRoam, bOwner, nb1, nb2] = await Promise.all(['super', 'aowner', 'aco', 'adesk', 'aroam', 'bowner', 'nb1', 'nb2'].map((n) => signUp(`${n}@biz.test`)));
const shop = (name, biz) => ({ name, place: 'x', phone: '', hours: '', directionsUrl: '', status: 'live', queue: 1, biz, updatedAt: now });
const login = (who, role, shopId, extra = {}) => ({ email: who.email, name: who.email.split('@')[0], shop: shopId, b: '', role, at: now, ...extra });
const priced = (name) => ({ json: JSON.stringify([{ name: 'Cuts', items: [{ name, price: '£15', note: '' }] }]), updatedAt: now });

// ---------- businesses ----------
await seedSuper(sup.uid, ['biz-a', 'biz-b']);
for (const [s, b] of [['a-north', 'biz-a'], ['a-south', 'biz-a'], ['b-high', 'biz-b']]) shopIs(s, b);
refused(await put(sup, 'businesses/biz-a', { name: 'A Barbers Ltd', prices: 'shop', createdAt: now, updatedAt: now }), 'a business is made by the server, with its database, not from a browser');
await seedBusiness('biz-a', { name: 'A Barbers Ltd' });
await seedBusiness('biz-b', { name: 'B Cuts' });
allowed(await patch(sup, '@biz-a/businesses/biz-a', { name: 'A Barbers', updatedAt: now }, ['name', 'updatedAt']), 'the super admin renames one, in its own database');
allowed(await patch(sup, 'businesses/biz-a', { name: 'A Barbers', updatedAt: now }, ['name', 'updatedAt']), 'and on the public list');
for (const db of ['', '@biz-a/']) allowed(await put(sup, `${db}shops/a-north`, shop('A North', 'biz-a')), `super admin adds a shop under business A (${db ? 'its owner’s database' : 'the public list'})`);
for (const db of ['', '@biz-a/']) allowed(await put(sup, `${db}shops/a-south`, shop('A South', 'biz-a')), 'and a second branch');
for (const db of ['', '@biz-b/']) allowed(await put(sup, `${db}shops/b-high`, shop('B High St', 'biz-b')), 'and a shop under business B');
refused(await put(sup, 'shops/x-shop', shop('X', 'no-such-biz')), 'a shop cannot belong to a business that does not exist');
refused(await put(sup, 'shops/a-south', shop('A South', 'biz-b')), 'a shop cannot be moved to another business');
refused(await put(sup, '@biz-b/shops/a-south', shop('A South', 'biz-a')), 'or be put in another owner’s database');
allowed(await get(null, 'businesses/biz-a'), 'anyone can read a business’s name');

for (const [who, shopId, role, extra] of [[aOwner, 'a-north', 'admin', {}], [aCo, 'a-north', 'coadmin', {}], [aDesk, 'a-north', 'desk', {}], [aRoam, 'a-north', 'desk', { all: true }], [bOwner, 'b-high', 'admin', {}]]) {
  await put(ADMIN, `@${shopId.startsWith('a') ? 'biz-a' : 'biz-b'}/staff/${who.uid}`, login(who, role, shopId, { biz: shopId.startsWith('a') ? 'biz-a' : 'biz-b', ...extra }));
}
refused(await put(aOwner, 'businesses/biz-a', { name: 'Renamed', prices: 'shop', createdAt: now, updatedAt: now }), 'a shop owner cannot change business records');

// ---------- the queue at each branch ----------
for (const s of ['a-north', 'a-south', 'b-high']) await put(ADMIN, `boards/${s}`, { ...Q.openToday(null, now), staff: { b1: { name: 'Jay', chair: 1, on: true, brk: false, done: 0, at: now } } });
allowed(await patch(aOwner, 'boards/a-south', { note: 'Back at 2', updatedAt: now }, ['note', 'updatedAt']), 'A’s owner runs every A branch');
allowed(await patch(aCo, 'boards/a-south', { avg: 22, updatedAt: now }, ['avg', 'updatedAt']), 'A’s co-admin too');
allowed(await patch(aDesk, 'boards/a-north', { online: false, updatedAt: now }, ['online', 'updatedAt']), 'a branch’s front desk runs its branch');
refused(await patch(aDesk, 'boards/a-south', { online: false, updatedAt: now }, ['online', 'updatedAt']), 'but not the other branch');
allowed(await patch(aRoam, 'boards/a-south', { online: true, updatedAt: now }, ['online', 'updatedAt']), 'a login with all branches works every A branch');
refused(await patch(aRoam, 'boards/b-high', { online: false, updatedAt: now }, ['online', 'updatedAt']), 'but never business B');
refused(await patch(aOwner, 'boards/b-high', { note: 'hi', updatedAt: now }, ['note', 'updatedAt']), 'A’s owner cannot touch B’s queue');
refused(await patch(bOwner, 'boards/a-north', { note: 'hi', updatedAt: now }, ['note', 'updatedAt']), 'B’s owner cannot touch A’s queue');

// ---------- a customer's name and mobile, at the branch they are queueing at ----------
const [cust, other] = await Promise.all(['cust', 'other'].map((n) => signUp(`${n}@biz.test`)));
for (const c of [cust, other]) await put(ADMIN, `@biz-a/customers/${c.uid}`, { name: 'Sam', email: c.email, mobile: '07700900123', at: now, seen: now });
const south = { ...Q.openToday(null, now), staff: { b1: { name: 'Jay', chair: 1, on: true, brk: false, done: 0, at: now } } };
await put(ADMIN, 'boards/a-south', { ...south, seq: 1, t: { [cust.uid]: { n: 1, s: 'way', at: now, eta: 10, src: 'web' } } });
const at = (who, shopId) => put(who, `@biz-a/staff/${who.uid}/now/shop`, { shop: shopId, at: now });
for (const [who, name] of [[aOwner, 'A’s owner'], [aRoam, 'a login with all branches']]) {
  allowed(await at(who, 'a-south'), `${name} notes they are at the other branch`);
  allowed(await get(who, `@biz-a/customers/${cust.uid}`), `${name} can look up a customer in that branch’s queue`);
  refused(await get(who, `@biz-a/customers/${other.uid}`), 'but not a customer who is not in it');
  await put(ADMIN, `boards/a-south/loyalty/${other.uid}`, { at: now, stamps: 1, visits: 1, free: 0, last: now, lv: 'x' });
  allowed(await get(who, `@biz-a/customers/${other.uid}`), `${name} can name the holder of that branch’s loyalty card`);
  await del(ADMIN, `boards/a-south/loyalty/${other.uid}`);
}
refused(await at(aDesk, 'a-south'), 'a one-branch login cannot say it is at another branch');
refused(await get(aDesk, `@biz-a/customers/${cust.uid}`), 'or look up that branch’s customers');
refused(await at(bOwner, 'a-south'), 'B’s owner cannot say they are at an A shop');
refused(await get(bOwner, `@biz-a/customers/${cust.uid}`), 'or look up A’s customers');
refused(await put(aOwner, `@biz-a/staff/${aRoam.uid}/now/shop`, { shop: 'a-north', at: now }), 'nobody can write where someone else is working');
await put(ADMIN, `@biz-a/staff/${aRoam.uid}`, login(aRoam, 'desk', 'a-north', { biz: 'biz-a' }));
refused(await get(aRoam, `@biz-a/customers/${cust.uid}`), 'losing “All our shops” closes the other branch’s customers at once');
await put(ADMIN, `@biz-a/staff/${aRoam.uid}`, login(aRoam, 'desk', 'a-north', { biz: 'biz-a', all: true }));

// ---------- money ----------
await put(ADMIN, 'boards/a-south/sales/s1', { n: 1, b: 'b1', bn: 'Jay', svc: 'Cut', price: 1500, pay: 'cash', at: now, day: '2026-12-21', by: aDesk.uid });
await put(ADMIN, 'boards/a-south/private/pay', { rules: {}, updatedAt: now });
allowed(await get(aOwner, 'boards/a-south/sales/s1'), 'A’s owner sees takings at every A branch');
refused(await get(bOwner, 'boards/a-south/sales/s1'), 'B’s owner cannot see A’s takings');
refused(await get(aDesk, 'boards/a-south/private/pay'), 'A’s branch desk cannot see the barbers’ percentages');
refused(await get(bOwner, 'boards/a-south/private/pay'), 'B cannot see A’s percentages');

// ---------- the team ----------
allowed(await put(aOwner, `@biz-a/staff/${nb1.uid}`, login(nb1, 'barber', 'a-south', { biz: 'biz-a', b: 'b2' })), 'A’s owner adds a barber at another A branch');
refused(await put(aOwner, `@biz-a/staff/${nb2.uid}`, login(nb2, 'barber', 'b-high', { biz: 'biz-b', b: 'b2' })), 'A’s owner cannot add anyone to B');
refused(await put(aOwner, `@biz-a/staff/${nb2.uid}`, login(nb2, 'barber', 'a-south', { biz: 'biz-b', b: 'b2' })), 'a login cannot be filed under another business');
allowed(await put(aOwner, `@biz-a/staff/${nb2.uid}`, login(nb2, 'desk', 'a-north', { biz: 'biz-a', all: true })), 'A’s owner can give a login all branches');
await del(ADMIN, `@biz-a/staff/${nb2.uid}`);
await put(ADMIN, `@biz-a/staff/${aDesk.uid}`, login(aDesk, 'staff', 'a-north', { biz: 'biz-a', perms: ['queue', 'team', 'settings'] }));
refused(await put(aDesk, `@biz-a/staff/${nb2.uid}`, login(nb2, 'staff', 'a-north', { biz: 'biz-a', perms: ['queue'], all: true })), 'a one-branch login cannot give anyone all branches');
allowed(await put(aDesk, `@biz-a/staff/${nb2.uid}`, login(nb2, 'staff', 'a-north', { biz: 'biz-a', perms: ['queue'] })), 'it can add a login at its own branch');
allowed(await put(aOwner, `@biz-a/staff/${nb2.uid}`, login(nb2, 'staff', 'a-north', { biz: 'biz-a', b: 'b1', perms: ['queue', 'chair', 'reports', 'team', 'settings', 'prices'] })), 'a custom login can have every permission ticked');
refused(await put(aDesk, `@biz-a/staff/${nb1.uid}`, login(nb1, 'barber', 'a-south', { biz: 'biz-a', b: 'b3' })), 'but not change one at the other branch');
await put(ADMIN, `@biz-a/staff/${aDesk.uid}`, login(aDesk, 'desk', 'a-north', { biz: 'biz-a' }));
allowed(await listShop(aOwner, 'a-south'), 'A’s owner lists the team at every A branch');
refused(await listShop(bOwner, 'a-south'), 'B’s owner cannot list A’s team');
refused(await get(bOwner, `@biz-a/staff/${aOwner.uid}`), 'B cannot read A’s logins');

// ---------- prices ----------
allowed(await put(aOwner, 'menus/a-south', priced('South Cut')), 'A’s owner sets prices at every A branch');
refused(await put(bOwner, 'menus/a-south', priced('Hack')), 'B cannot change A’s prices');
refused(await put(aDesk, 'menus/a-north', priced('Cheap')), 'A’s front desk cannot change prices');
allowed(await put(aOwner, 'bizMenus/biz-a', priced('Shared Cut')), 'A’s owner sets the price list shared by all A shops');
refused(await put(bOwner, 'bizMenus/biz-a', priced('Hack')), 'B cannot change A’s shared list');
refused(await put(aRoam, 'bizMenus/biz-a', priced('Hack')), 'a desk with all branches still cannot change prices');
allowed(await put(sup, 'bizMenus/biz-b', priced('B Cut')), 'the super admin can set any business’s shared list');
refused(await put(aOwner, 'bizMenus/no-such-biz', priced('X')), 'no shared list for a business that does not exist');
refused(await put(aOwner, '@biz-b/menus/a-south', priced('X')), 'nothing of A’s can be written in B’s database, even by A’s owner');
allowed(await get(null, 'bizMenus/biz-a'), 'anyone can read a business’s shared list (it goes on its shops’ websites)');

console.log(res.join('\n'));
console.log(`\n${res.filter((r) => r.startsWith('PASS')).length} of ${res.length} passed`);
process.exit(res.some((r) => !r.startsWith('PASS')) ? 1 : 0);
