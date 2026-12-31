// Checks the database rules for staff permissions (custom roles and co-admins) against the
// Firebase emulators (never the real project). Run:  npm run test:perms
// Who is who:
//   super    the super admin (site/owner)
//   owner    Hampton's shop owner: role 'admin', made after a signed agreement
//   co       a co-admin the shop owner made: everything, except touching the shop owner
//   lead     a custom login with team + queue (can add people, but only with what it has itself)
//   money    a custom login with reports only (sees takings, cannot work the queue)
//   barber, desk   the fixed roles
//   kings    the shop owner of another shop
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
const list = (who, shop) => call('POST', `${root(shop === 'kings' ? 'kings' : 'hampton-barbers')}:runQuery`, { structuredQuery: { from: [{ collectionId: 'staff' }], where: { fieldFilter: { field: { fieldPath: 'shop' }, op: 'EQUAL', value: { stringValue: shop } } } } }, who?.token);
const now = Date.now();

const [sup, owner, co, lead, money, barber, desk, kings, cust, newbie] = await Promise.all(['super', 'owner', 'co', 'lead', 'money', 'barber', 'desk', 'kings', 'cust', 'newbie'].map((n) => signUp(`${n}@perm.test`)));
const login = (who, role, extra = {}) => ({ email: who.email, name: who.email.split('@')[0], shop: 'hampton-vale', b: '', role, at: now, ...extra });

// ---------- seed: the super admin, Hampton's signed agreement and its shop owner ----------
await seedSuper(sup.uid, ['hampton-barbers', 'kings']);
await seedBusiness('hampton-barbers');
await seedBusiness('kings');
await seedShop('kings', 'kings', { name: 'Kings' });
await seedShop('hampton-vale', 'hampton-barbers', { name: 'Hampton Barbers', place: 'x', phone: '', hours: '', directionsUrl: '', status: 'live', queue: 1, loyalty: 6, offer: 0, updatedAt: now });
await put(ADMIN, 'agreements/a1', { shop: 'hampton-vale', status: 'active', signed: { uid: owner.uid, email: owner.email, name: 'Owner' } });
refused(await put(sup, `staff/${owner.uid}`, login(owner, 'admin', { agreement: 'a1' })), 'no browser makes a shop owner, not even the super admin’s (the server does)');
await seedStaff(owner.uid, login(owner, 'admin', { agreement: 'a1' }));
allowed(await put(sup, `@kings/staff/${kings.uid}`, login(kings, 'desk', { shop: 'kings' })), 'super admin adds a login at another shop');

// ---------- the shop owner builds their team ----------
allowed(await put(owner, `staff/${co.uid}`, login(co, 'coadmin')), 'shop owner makes a co-admin (full access)');
allowed(await put(owner, `staff/${barber.uid}`, login(barber, 'barber', { b: 'b1' })), 'shop owner adds a barber');
allowed(await put(owner, `staff/${desk.uid}`, login(desk, 'desk')), 'shop owner adds a front desk login');
allowed(await put(owner, `staff/${lead.uid}`, login(lead, 'staff', { perms: ['team', 'queue'] })), 'shop owner adds a custom login: team + queue');
allowed(await put(co, `staff/${money.uid}`, login(money, 'staff', { perms: ['reports'] })), 'co-admin adds a custom login: reports only');
refused(await put(owner, `staff/${newbie.uid}`, login(newbie, 'staff', { perms: [] })), 'a custom login must have at least one permission');
refused(await put(owner, `staff/${newbie.uid}`, login(newbie, 'staff', { perms: ['queue', 'god-mode'] })), 'an unknown permission is refused');
refused(await put(owner, `staff/${newbie.uid}`, login(newbie, 'boss')), 'an unknown role is refused');
refused(await put(owner, `staff/${newbie.uid}`, login(newbie, 'admin')), 'a shop owner cannot make a second shop owner (only the super admin can)');
refused(await put(owner, `staff/${newbie.uid}`, login(newbie, 'desk', { shop: 'kings' })), 'a shop owner cannot add logins at another shop');
refused(await put(owner, `staff/${owner.uid}`, login(owner, 'admin', { agreement: 'a1', name: 'Renamed' })), 'nobody can change their own login');

// ---------- the co-admin can never touch the shop owner ----------
refused(await put(co, `staff/${owner.uid}`, login(owner, 'barber')), 'co-admin cannot demote the shop owner');
refused(await put(co, `staff/${owner.uid}`, login(owner, 'admin', { agreement: 'a1', name: 'Changed' })), 'co-admin cannot edit the shop owner');
refused(await del(co, `staff/${owner.uid}`), 'co-admin cannot remove the shop owner');
refused(await put(co, `staff/${newbie.uid}`, login(newbie, 'admin', { agreement: 'a1' })), 'co-admin cannot make anyone the shop owner');
refused(await put(co, `staff/${co.uid}`, login(co, 'coadmin', { name: 'Me' })), 'co-admin cannot change their own login');
allowed(await get(co, `staff/${owner.uid}`), 'co-admin can see the shop owner in the team list');
allowed(await list(co, 'hampton-vale'), 'co-admin can list the team');
refused(await list(co, 'kings'), 'co-admin cannot list another shop’s team');
allowed(await put(owner, `staff/${co.uid}`, login(co, 'staff', { perms: ['queue'] })), 'shop owner can change a co-admin back to a custom login');
allowed(await put(owner, `staff/${co.uid}`, login(co, 'coadmin')), 'and make them a co-admin again');

// ---------- a login with the team permission gives only what it has ----------
allowed(await put(lead, `staff/${newbie.uid}`, login(newbie, 'staff', { perms: ['queue'] })), 'team lead adds a queue-only login');
refused(await put(lead, `staff/${newbie.uid}`, login(newbie, 'staff', { perms: ['queue', 'reports'] })), 'team lead cannot give the reports permission they do not have');
refused(await put(lead, `staff/${newbie.uid}`, login(newbie, 'coadmin')), 'team lead cannot make a co-admin');
refused(await put(lead, `staff/${newbie.uid}`, login(newbie, 'desk')), 'team lead cannot make a front desk (it includes settings, which they lack)');
refused(await put(lead, `staff/${newbie.uid}`, login(newbie, 'barber', { b: 'b2' })), 'team lead cannot make a barber (chair, which they lack)');
refused(await put(lead, `staff/${co.uid}`, login(co, 'staff', { perms: ['queue'] })), 'team lead cannot demote a co-admin');
refused(await del(lead, `staff/${owner.uid}`), 'team lead cannot remove the shop owner');
allowed(await del(lead, `staff/${newbie.uid}`), 'team lead can remove a login they are allowed to manage');
refused(await list(barber, 'hampton-vale'), 'a barber cannot list the team');
refused(await put(barber, `staff/${newbie.uid}`, login(newbie, 'staff', { perms: ['chair'] })), 'a barber cannot add logins');
refused(await get(desk, `staff/${owner.uid}`), 'the front desk cannot read other logins');

// ---------- the queue, settings and money ----------
allowed(await put(ADMIN, 'boards/hampton-vale', { ...Q.openToday(null, now), staff: { b1: { name: 'Jay', chair: 1, on: true, brk: false, done: 0, at: now } } }), 'seed: today’s queue');
const board = 'boards/hampton-vale';
allowed(await patch(desk, board, { online: false, updatedAt: now }, ['online', 'updatedAt']), 'front desk can stop the queue');
allowed(await patch(desk, board, { avg: 25, updatedAt: now }, ['avg', 'updatedAt']), 'front desk can change the minutes per cut (settings)');
refused(await patch(barber, board, { avg: 30, updatedAt: now }, ['avg', 'updatedAt']), 'a barber cannot change the queue settings');
refused(await patch(barber, board, { note: 'free cuts!', updatedAt: now }, ['note', 'updatedAt']), 'a barber cannot change the message to customers');
allowed(await patch(barber, board, { online: true, updatedAt: now }, ['online', 'updatedAt']), 'a barber can still work the queue');
refused(await patch(money, board, { online: false, updatedAt: now }, ['online', 'updatedAt']), 'a reports-only login cannot work the queue');
refused(await patch(lead, board, { mode: 'busy', updatedAt: now }, ['mode', 'updatedAt']), 'a queue login without settings cannot change how busy we look');
allowed(await patch(co, board, { mode: 'busy', updatedAt: now }, ['mode', 'updatedAt']), 'a co-admin can change the settings');
allowed(await patch(owner, board, { note: 'Back at 2pm', updatedAt: now }, ['note', 'updatedAt']), 'the shop owner can change the settings');
refused(await patch(kings, board, { online: false, updatedAt: now }, ['online', 'updatedAt']), 'another shop’s login cannot touch this queue');
const salesQ = (who) => call('POST', `${url('boards/hampton-vale')}:runQuery`, { structuredQuery: { from: [{ collectionId: 'sales' }] } }, who.token);
allowed(await salesQ(money), 'a reports-only login can read the takings');
allowed(await salesQ(co), 'a co-admin can read the takings');
refused(await salesQ(desk), 'the front desk cannot read the takings');
refused(await salesQ(lead), 'a team + queue login cannot read the takings');
await put(ADMIN, 'boards/hampton-vale/private/pay', { rules: {}, updatedAt: now });
allowed(await get(money, 'boards/hampton-vale/private/pay'), 'a reports-only login can open the barbers’ percentages');
refused(await get(desk, 'boards/hampton-vale/private/pay'), 'the front desk cannot open the barbers’ percentages');

// ---------- every shop has its own price list ----------
const priced = (name) => ({ json: JSON.stringify([{ name: 'Cuts', items: [{ name, price: '£15', note: '' }] }]), updatedAt: now });
allowed(await put(owner, 'menus/hampton-vale', priced('Gents Cut')), 'the shop owner publishes their own shop’s prices');
allowed(await put(co, 'menus/hampton-vale', priced('Skin Fade')), 'a co-admin can change their shop’s prices');
refused(await put(owner, 'site/menu', priced('Gents Cut')), 'the one list from before shops had their own is gone');
refused(await put(kings, 'site/menu', priced('Hacked')), 'another shop cannot touch Hampton’s older list');
refused(await put(desk, 'menus/hampton-vale', priced('Cheap')), 'the front desk cannot change prices (no prices permission)');
refused(await put(barber, 'menus/hampton-vale', priced('Cheap')), 'a barber cannot change prices');
refused(await put(money, 'menus/hampton-vale', priced('Cheap')), 'a reports-only login cannot change prices');
allowed(await put(owner, `staff/${newbie.uid}`, login(newbie, 'staff', { perms: ['prices'] })), 'the shop owner can give a login the prices permission');
allowed(await put(newbie, 'menus/hampton-vale', priced('Gents Cut')), 'and that login can then change the shop’s prices');
refused(await put(newbie, 'menus/kings', priced('Gents Cut')), 'but never another shop’s');
refused(await put(owner, 'menus/kings', priced('Gents Cut')), 'a shop owner cannot change another shop’s prices');
refused(await put(owner, 'menus/no-such-shop', priced('Gents Cut')), 'nobody can make a price list for a shop that does not exist');
refused(await put(owner, 'menus/hampton-vale', { ...priced('X'), extra: 'field' }), 'a price list cannot carry other fields');
allowed(await put(sup, 'menus/kings', priced('Kings Cut')), 'the super admin can change any shop’s prices');
allowed(await get(cust, 'menus/kings'), 'anyone can read a shop’s prices');
allowed(await get(null, 'menus/hampton-vale'), 'even signed out');
allowed(await put(sup, 'site/template', priced('Gents Cut')), 'the super admin publishes the default template');
refused(await put(owner, 'site/template', priced('Gents Cut')), 'a shop owner cannot change the default template');
refused(await put(sup, 'site/template', { ...priced('X'), visit: '{}' }), 'the template has no special dates');
allowed(await get(null, 'site/template'), 'anyone can read the default template');
await del(ADMIN, `staff/${newbie.uid}`);

// ---------- customers' details: only for a customer this shop is serving ----------
await put(ADMIN, `@hampton-barbers/customers/${cust.uid}`, { name: 'Sam', email: cust.email, mobile: '07700900123', at: now, seen: now });
refused(await get(desk, `@hampton-barbers/customers/${cust.uid}`), 'staff cannot open a customer who is not in their queue');
refused(await get(kings, `@hampton-barbers/customers/${cust.uid}`), 'another shop cannot open the customer either');
await patch(ADMIN, board, { t: { [cust.uid]: { n: 1, s: 'here', at: now, eta: 0, src: 'web' } } }, ['t.`' + cust.uid + '`']);
allowed(await get(desk, `@hampton-barbers/customers/${cust.uid}`), 'once the customer is in the queue, the desk can open their record to ring them');
refused(await get(kings, `@hampton-barbers/customers/${cust.uid}`), 'but another shop still cannot');
await put(ADMIN, `customers/${cust.uid}`, { name: 'Sam', email: cust.email, mobile: '07700900123', at: now, seen: now, biz: ['hampton-barbers'] });
refused(await get(desk, `customers/${cust.uid}`), 'and no shop can open the customer’s ChairQueue account itself');
refused(await get(owner, `customers/${cust.uid}`), 'not even the shop owner');
refused(await get(money, `@hampton-barbers/customers/${cust.uid}`), 'nor can a login that does not work the queue');

console.log(res.join('\n'));
console.log(`\n${res.filter((r) => r.startsWith('PASS')).length} of ${res.length} passed`);
process.exit(res.some((r) => !r.startsWith('PASS')) ? 1 : 0);
