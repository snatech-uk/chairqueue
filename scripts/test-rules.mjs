// Checks the database rules for the queue against the Firebase emulators (never the real project).
// Run:  npm run test:rules
import * as Q from '../src/lib/board.ts';
import { ADMIN as KEY, AUTH, P, enc, name as NAME, proven, root, url, seed, seedBusiness, seedShop, seedStaff, seedSuper, shopIs } from './where.mjs';

const commitUrl = (path) => url(path).replace(/\/documents\/.*$/, '/documents:commit');
const res = [];
const ok = (c, label, detail = '') => res.push(`${c ? 'PASS' : 'FAIL'}  ${label}${!c && detail ? ': ' + detail : ''}`);
const allowed = (status, label) => ok(status === 200, label, `got ${status}`);
const refused = (status, label) => ok(status === 401 || status === 403, label, `got ${status}`);

const call = async (method, url, body, token) => {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.status;
};
const signUp = async (email, confirmed = true) => {
  const r = await fetch(`${AUTH}/accounts:signUp?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(email ? { email, password: 'test-pass-1', returnSecureToken: true } : { returnSecureToken: true }) });
  const j = await r.json();
  if (email && confirmed) j.idToken = (await (await proven(j.localId, email)).json()).idToken;
  return { token: j.idToken, uid: j.localId };
};
// The person proves their email (Google, or the link we email them): a fresh sign-in then says so.
const verify = async (who, email) => {
  await fetch(`${AUTH}/projects/${P}/accounts:update`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId: who.uid, emailVerified: true }) });
  const r = await fetch(`${AUTH}/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'test-pass-1', returnSecureToken: true }) });
  who.token = (await r.json()).idToken;
};
// Saves a whole document.
const put = (who, path, data) => call('POST', commitUrl(path), { writes: [{ update: { name: NAME(path), fields: enc(data).mapValue.fields } }] }, who?.token);
// Sends only the listed fields, as the website does. A listed field missing from `data` is removed.
const patch = (who, path, data, mask) => call('POST', commitUrl(path), { writes: [{ update: { name: NAME(path), fields: enc(data).mapValue.fields }, updateMask: { fieldPaths: mask }, currentDocument: { exists: true } }] }, who?.token);
// Saves a sale the way the website does: the server stamps its own time on it.
const putSale = (who, path, data) => call('POST', commitUrl(path), { writes: [{ update: { name: NAME(path), fields: enc(data).mapValue.fields }, updateTransforms: [{ fieldPath: 'ts', setToServerValue: 'REQUEST_TIME' }] }] }, who?.token);
const get = (who, path) => call('GET', url(path), undefined, who?.token);
const del = (who, path) => call('DELETE', url(path), undefined, who?.token);
const f = (uid, field) => 't.`' + uid + '`' + (field ? '.' + field : '');

const BOARD = 'boards/hampton-vale';
const now = Date.now();
const owner = await signUp('owner@test.local');
const other = await signUp('someone-else@test.local');
// Customers have real accounts now. `anon` is a sign-in with no account at all.
const anon = await signUp();
const [a, b, c] = [await signUp('a@test.local'), await signUp('b@test.local'), await signUp('c@test.local')];
const details = (email, extra = {}) => ({ name: 'Sam', email, mobile: '07700900123', at: now, seen: now, ...extra });
let seq = 0;
const ticket = (n, extra = {}) => ({ n, s: 'way', at: now, eta: 10, src: 'web', ...extra });
const join = (who, t, s = seq + 1) => patch(who, BOARD, { seq: s, t: { [who.uid]: t }, updatedAt: now }, ['seq', f(who.uid), 'updatedAt']);

refused(await put(anon, 'site/owner', { uid: anon.uid }), 'a visitor cannot make themselves the owner');
refused(await put(owner, 'site/owner', { uid: owner.uid }), 'nor can the first person to sign in: only the server says who the super admin is');
refused(await put(owner, '@hampton-barbers/site/owner', { uid: owner.uid }), 'nor in a shop owner’s database');
await seedSuper(owner.uid, ['hampton-barbers', 'kings']);
await seedBusiness('hampton-barbers');
await seedShop('hampton-vale', 'hampton-barbers', { name: 'Hampton Barbers' });
await seedBusiness('kings');
await seedShop('kings', 'kings', { name: 'Kings Barbers' });
// The customer's phone leaves a copy of their details in the shop owner's database when they join.
const copy = (who, email, biz = 'hampton-barbers', extra = {}) => put(who, `@${biz}/customers/${who.uid}`, details(email, extra));
refused(await put(a, BOARD, Q.openToday(null, now)), 'a visitor cannot create a shop queue');
refused(await put(other, BOARD, Q.openToday(null, now)), 'another email account cannot create a shop queue');
refused(await put(owner, 'boards/made-up-shop', Q.openToday(null, now)), 'the owner cannot create a queue for a shop that does not exist');
allowed(await put(owner, BOARD, Q.openToday(null, now)), 'the owner opens today’s queue');
allowed(await get(null, BOARD), 'anyone can read the queue without signing in (it holds no names)');

refused(await patch(null, BOARD, { seq: 1, t: { nobody: ticket(1) }, updatedAt: now }, ['seq', f('nobody'), 'updatedAt']), 'nobody can join without a sign-in');
refused(await join(anon, ticket(1)), 'an anonymous sign-in can no longer take a ticket');
refused(await join(a, ticket(1)), 'an account that has not given its details cannot take a ticket');
refused(await put(a, `customers/${a.uid}`, details('a@test.local', { dob: '1990-01-01' })), 'customer details: a date of birth (or any extra field) is refused');
refused(await put(a, `customers/${a.uid}`, details('a@test.local', { address: '1 High Street' })), 'customer details: an address is refused');
refused(await put(a, `customers/${a.uid}`, details('someone-else@test.local')), 'customer details: the email must be the account’s own');
refused(await put(a, `customers/${a.uid}`, details('a@test.local', { mobile: 'call me' })), 'customer details: the mobile must be a phone number');
refused(await put(a, `customers/${a.uid}`, details('a@test.local', { name: '' })), 'customer details: a first name is required');
refused(await put(a, `customers/${b.uid}`, details('a@test.local')), 'customer details: nobody can write another customer’s record');
refused(await put(anon, `customers/${anon.uid}`, { name: 'X', email: '', mobile: '07700900123', at: now, seen: now }), 'customer details: an anonymous sign-in cannot have a record');
for (const [who, email] of [[a, 'a@test.local'], [b, 'b@test.local'], [c, 'c@test.local']]) allowed(await put(who, `customers/${who.uid}`, details(email)), `customer details: ${email} saves first name, email and mobile`);
refused(await join(a, ticket(1)), 'customer details: the shop’s owner must have a copy before they can take a ticket');
refused(await copy(b, 'a@test.local'), 'customer details: the copy must be the account’s own too');
for (const [who, email] of [[a, 'a@test.local'], [b, 'b@test.local'], [c, 'c@test.local']]) allowed(await copy(who, email), `customer details: ${email} gives the shop’s owner a copy`);
allowed(await patch(a, `customers/${a.uid}`, { biz: ['hampton-barbers'] }, ['biz']), 'customer details: and notes on their account which owner has one');
refused(await patch(b, `customers/${a.uid}`, { biz: [] }, ['biz']), 'customer details: nobody else can change that note');
refused(await get(b, `@hampton-barbers/customers/${a.uid}`), 'customer details: another customer cannot read the copy');
allowed(await get(a, `customers/${a.uid}`), 'customer details: a customer can read their own');
refused(await get(b, `customers/${a.uid}`), 'customer details: another customer cannot read them');
refused(await get(null, `customers/${a.uid}`), 'customer details: nobody signed out can read them');
allowed(await get(owner, `@hampton-barbers/customers/${a.uid}`), 'customer details: the super admin can open one customer’s record at a shop');
refused(await get(owner, 'customers'), 'customer details: not even the owner can list every customer');
refused(await del(b, `customers/${a.uid}`), 'customer details: nobody else can delete them');
{
  // An email login whose address was never confirmed is of no use to a customer, whatever the page says.
  const fake = await signUp('made-up@test.local', false);
  refused(await put(fake, `customers/${fake.uid}`, details('made-up@test.local')), 'confirm email: an unconfirmed email login cannot save its details');
  refused(await copy(fake, 'made-up@test.local'), 'confirm email: or give a shop’s owner a copy');
  await put({ token: 'owner' }, `customers/${fake.uid}`, details('made-up@test.local')); // as someone who joined before this rule
  await put({ token: 'owner' }, `@hampton-barbers/customers/${fake.uid}`, details('made-up@test.local'));
  refused(await join(fake, ticket(1)), 'confirm email: or take a ticket, even with details saved before this rule');
  allowed(await put(fake, `customers/${fake.uid}`, details('made-up@test.local', { name: 'Fay' })), 'confirm email: they can still correct the details they already have');
  await verify(fake, 'made-up@test.local');
  allowed(await put(fake, `customers/${fake.uid}`, details('made-up@test.local', { seen: now + 1 })), 'confirm email: once confirmed, the account works');
  allowed(await del(fake, `customers/${fake.uid}`), 'confirm email: and can be removed');
  await del({ token: 'owner' }, `@hampton-barbers/customers/${fake.uid}`);
  // Mobile numbers: a real mobile when the details are first saved, or when the number changes.
  const m = await signUp('mobiles@test.local');
  const withMobile = (mobile) => put(m, `customers/${m.uid}`, details('mobiles@test.local', { mobile }));
  for (const bad of ['000000000', '12345678901', '01733247848', '0770090012', '077009001234', '+447', '+0123456789']) refused(await withMobile(bad), `mobile: ${bad} is refused`);
  for (const good of ['07700900123', '+447700900123', '00447700900123', '07624900123', '+353851234567', '0033612345678']) { allowed(await withMobile(good), `mobile: ${good} is accepted`); await del(m, `customers/${m.uid}`); }
  await put({ token: 'owner' }, `customers/${m.uid}`, details('mobiles@test.local', { mobile: '01733247848' }));
  allowed(await put(m, `customers/${m.uid}`, details('mobiles@test.local', { mobile: '01733247848', name: 'Mo' })), 'mobile: a number saved before this check may stay');
  refused(await withMobile('01733247849'), 'mobile: but cannot be changed to another that is not a mobile');
  await del(m, `customers/${m.uid}`);
}
refused(await join(a, ticket(5)), 'a visitor cannot pick their own ticket number');
refused(await join(a, ticket(3), 3), 'a visitor cannot skip numbers');
refused(await join(a, ticket(1, { s: 'chair', b: 'b1' })), 'a visitor cannot put themselves straight in a chair');
refused(await join(a, ticket(1, { vip: true })), 'a visitor cannot add extra fields to a ticket');
refused(await join(a, ticket(1, { eta: 600 })), 'a visitor cannot claim an arrival time hours away');
refused(await patch(a, BOARD, { seq: 1, t: { [b.uid]: ticket(1) }, updatedAt: now }, ['seq', f(b.uid), 'updatedAt']), 'a visitor cannot file a ticket under someone else');
allowed(await join(a, ticket(1, { eta: 90 })), 'a visitor takes number 1, saying they are an hour and a half away'); seq = 1;
refused(await join(a, ticket(2)), 'the same visitor cannot take a second number');
allowed(await join(b, ticket(2, { s: 'here', eta: 0, src: 'qr' })), 'a visitor at the door takes number 2, already in the shop'); seq = 2;
allowed(await join(c, ticket(3)), 'a third visitor takes number 3'); seq = 3;

refused(await patch(b, BOARD, { t: { [a.uid]: { s: 'here', arr: now } }, updatedAt: now }, [f(a.uid, 's'), f(a.uid, 'arr'), 'updatedAt']), 'a visitor cannot mark someone else as arrived');
refused(await patch(b, BOARD, { t: {}, updatedAt: now }, [f(a.uid), 'updatedAt']), 'a visitor cannot remove someone else’s ticket');
refused(await patch(a, BOARD, { t: { [a.uid]: { n: 0 } }, updatedAt: now }, [f(a.uid, 'n'), 'updatedAt']), 'a visitor cannot change their number to jump the line');
refused(await patch(a, BOARD, { t: { [a.uid]: { s: 'chair' } }, updatedAt: now }, [f(a.uid, 's'), 'updatedAt']), 'a visitor cannot seat themselves');
refused(await patch(a, BOARD, { online: false, updatedAt: now }, ['online', 'updatedAt']), 'a visitor cannot switch online joining off');
refused(await patch(a, BOARD, { staff: {}, updatedAt: now }, ['staff', 'updatedAt']), 'a visitor cannot change the barbers');
refused(await patch(a, BOARD, { seq: 0, updatedAt: now }, ['seq', 'updatedAt']), 'a visitor cannot reset the numbering');
refused(await patch(a, BOARD, { t: { [a.uid]: { eta: 120, late: 0 } }, updatedAt: now }, [f(a.uid, 'eta'), f(a.uid, 'late'), 'updatedAt']), 'a visitor cannot extend their place without using "running late"');
allowed(await patch(a, BOARD, { t: { [a.uid]: { eta: 100, late: 1 } }, updatedAt: now }, [f(a.uid, 'eta'), f(a.uid, 'late'), 'updatedAt']), 'a visitor can say they are running late');
refused(await patch(a, BOARD, { t: { [a.uid]: { eta: 30, late: 1 } }, updatedAt: now }, [f(a.uid, 'eta'), f(a.uid, 'late'), 'updatedAt']), 'but only once');
{
  // Turn alerts: the customer chooses how early the first one comes, 1 to 180 minutes.
  const al = (extra = {}) => ({ endpoint: 'https://push.example.com/abc123', p256dh: 'k', auth: 'a', day: '2026-12-18', at: now, name: 'Hampton Barbers', page: '/queue/hampton-vale/', ...extra });
  refused(await put(a, `${BOARD}/alerts/${a.uid}`, al({ lead: 500 })), 'turn alerts: a first alert more than 3 hours before is refused');
  refused(await put(a, `${BOARD}/alerts/${a.uid}`, al({ lead: 0 })), 'turn alerts: a first alert 0 minutes before is refused');
  allowed(await put(a, `${BOARD}/alerts/${a.uid}`, al({ lead: 45 })), 'turn alerts: a customer chooses their first alert 45 minutes before');
  allowed(await put(a, `${BOARD}/alerts/${a.uid}`, al({ lead: 120 })), 'turn alerts: and can change it to 2 hours');
  allowed(await del(a, `${BOARD}/alerts/${a.uid}`), 'turn alerts: and turn them off');
}
allowed(await patch(a, BOARD, { t: { [a.uid]: { s: 'here', arr: now } }, updatedAt: now }, [f(a.uid, 's'), f(a.uid, 'arr'), 'updatedAt']), 'a visitor can mark themselves arrived');
refused(await patch(a, BOARD, { t: { [a.uid]: { s: 'way' } }, updatedAt: now }, [f(a.uid, 's'), 'updatedAt']), 'and cannot undo it afterwards');
allowed(await patch(c, BOARD, { t: {}, updatedAt: now }, [f(c.uid), 'updatedAt']), 'a visitor can leave the queue');

allowed(await put(a, `${BOARD}/names/${a.uid}`, { name: 'Sam', at: now }), 'a visitor can save their own first name');
allowed(await get(a, `${BOARD}/names/${a.uid}`), 'and read it back');
refused(await get(b, `${BOARD}/names/${a.uid}`), 'another visitor cannot read that name');
refused(await get(null, `${BOARD}/names/${a.uid}`), 'nor can someone who is not signed in');
refused(await put(b, `${BOARD}/names/${a.uid}`, { name: 'Changed', at: now }), 'another visitor cannot change that name');
refused(await put(a, `${BOARD}/names/${a.uid}`, { name: 'x'.repeat(25), at: now }), 'a name longer than 24 letters is refused');
refused(await put(a, `${BOARD}/names/${a.uid}`, { name: 'Sam', at: now, phone: '07000 000000' }), 'nothing but a first name can be stored');
refused(await get(b, `${BOARD}/names`), 'a visitor cannot list the names in the queue');
refused(await get(other, `${BOARD}/names`), 'another email account cannot list the names');
allowed(await get(owner, `${BOARD}/names`), 'the owner can list the names');
refused(await del(b, `${BOARD}/names/${a.uid}`), 'a visitor cannot delete someone else’s name');

refused(await patch(other, BOARD, { online: false, updatedAt: now }, ['online', 'updatedAt']), 'another email account cannot run the queue');
const seated = Q.openToday(null, now);
seated.seq = 3;
seated.t = { [a.uid]: { ...ticket(1), s: 'chair', b: 'b1', ct: now, arr: now }, [b.uid]: ticket(2, { s: 'here', eta: 0, src: 'qr' }) };
seated.updatedAt = now + 1;
allowed(await put(owner, BOARD, seated), 'the owner can call a customer to a chair');
refused(await patch(a, BOARD, { t: {}, updatedAt: now }, [f(a.uid), 'updatedAt']), 'a customer in the chair cannot remove their own ticket');
allowed(await del(a, `${BOARD}/names/${a.uid}`), 'a visitor can delete their own name');
refused(await del(owner, BOARD), 'nobody, not even the owner, can delete a shop queue');
allowed(await put(owner, BOARD, { ...seated, online: false, updatedAt: now + 2 }), 'the owner can pause online joining');
refused(await join(c, ticket(4)), 'and then nobody can join online');
const full = Q.openToday(null, now);
for (let i = 1; i <= 40; i++) full.t[`w${i}`] = { n: i, s: 'here', at: now, eta: 0, src: 'desk', arr: now };
full.seq = 40; full.updatedAt = now + 3;
allowed(await put(owner, BOARD, full), 'the owner can save a queue of 40');
refused(await join(c, ticket(41), 41), 'a full queue takes no more online places');
refused(await put(owner, BOARD, { ...full, secret: 'x' }), 'even the owner cannot add unknown fields to a queue');
refused(await put(a, 'tickets/old-style', { shop: 'street', name: 'Sam', eta: 10, uid: a.uid, status: 'waiting' }), 'the old ticket list no longer accepts anything');

// ---------- money: sales and percentages ----------
const SALES = `${BOARD}/sales`;
const saleDoc = (who, extra = {}) => ({ shop: 'hampton-vale', day: '2026-11-28', at: Date.now(), b: 'b1', bn: 'Barber 1', chair: 1, n: 1, src: 'desk', svc: 'Skin Fade', price: 2000, pay: 'cash', wait: 5, mins: 20, by: who.uid, ...extra });
refused(await putSale(a, `${SALES}/s1`, saleDoc(a)), 'a visitor cannot record a sale');
refused(await putSale(other, `${SALES}/s1`, saleDoc(other)), 'an email account that is not staff cannot record a sale');
allowed(await putSale(owner, `${SALES}/s1`, saleDoc(owner)), 'the owner can record a sale');
refused(await putSale(owner, `${SALES}/s2`, saleDoc(owner, { price: -5 })), 'a negative price is refused');
refused(await putSale(owner, `${SALES}/s2`, saleDoc(owner, { pay: 'cheque' })), 'only cash, online or no charge are accepted');
refused(await putSale(owner, `${SALES}/s2`, saleDoc(owner, { shop: 'kings' })), 'a sale cannot be filed under a different shop');
refused(await put(owner, `${SALES}/s2`, saleDoc(owner)), 'a sale must carry the server’s own time');
refused(await put(owner, `${SALES}/s2`, saleDoc(owner, { ts: 12345 })), 'a sale cannot carry a made-up save time');
refused(await putSale(owner, `${SALES}/s2`, saleDoc(owner, { by: other.uid })), 'a sale cannot be recorded in someone else’s name');
refused(await putSale(owner, `${SALES}/s2`, saleDoc(owner, { void: { at: 1, why: 'x' } })), 'a sale cannot start out cancelled');
refused(await get(a, `${SALES}/s1`), 'a visitor cannot read a sale');
refused(await get(null, SALES), 'nobody can list the takings without signing in');
refused(await get(a, SALES), 'a visitor cannot list the takings');
allowed(await get(owner, SALES), 'the owner can list the takings');
refused(await del(owner, `${SALES}/s1`), 'nobody can delete a sale, not even the owner');
allowed(await put(owner, `${BOARD}/private/pay`, { rules: { b1: [{ from: '2026-11-28', pct: 40 }] }, updatedAt: now }), 'the owner can save the barbers’ percentages');
allowed(await get(owner, `${BOARD}/private/pay`), 'and read them back');
refused(await get(a, `${BOARD}/private/pay`), 'a visitor cannot read the percentages');
refused(await get(null, `${BOARD}/private/pay`), 'nor can someone who is not signed in');
allowed(await put(owner, `staff/${other.uid}`, { email: 'someone-else@test.local', name: 'Other', shop: 'hampton-vale', b: '', role: 'desk', at: now }), 'the owner adds a staff login');
allowed(await putSale(other, `${SALES}/s3`, saleDoc(other)), 'a staff login can record a sale');
allowed(await get(other, `${SALES}/s3`), 'and read back the sale it just recorded');
refused(await get(other, `${SALES}/s1`), 'but not a sale someone else recorded');
refused(await get(other, SALES), 'a staff login cannot list the takings');
refused(await get(other, `${BOARD}/private/pay`), 'a staff login cannot read the percentages');
refused(await put(other, `${BOARD}/private/pay`, { rules: {} }), 'or change them');
allowed(await patch(other, `${SALES}/s3`, { pay: 'online', was: { svc: 'Skin Fade', price: 2000, pay: 'cash' } }, ['pay', 'was']), 'a staff login can correct its own sale straight away');
refused(await patch(other, `${SALES}/s3`, { void: { at: now, why: 'x' } }, ['void']), 'but cannot cancel a sale');
refused(await patch(other, `${SALES}/s3`, { b: 'b2' }, ['b']), 'or move it to another barber');
refused(await patch(other, `${SALES}/s1`, { pay: 'online' }, ['pay']), 'or change a sale someone else recorded');
allowed(await patch(owner, `${SALES}/s3`, { void: { at: now, why: 'entered twice' } }, ['void']), 'the owner can cancel a sale, with a reason');
refused(await patch(other, `${SALES}/s3`, { pay: 'cash' }, ['pay']), 'a cancelled sale cannot be changed by staff');
refused(await patch(owner, `${SALES}/s3`, { n: 99 }, ['n']), 'even the owner cannot rewrite which ticket a sale was for');

// ---------- staff logins ----------
const [sam, lee] = [await signUp('sam@test.local'), await signUp('lee@test.local')];
const staffDoc = (extra = {}) => ({ email: 'sam@test.local', name: 'Sam', shop: 'hampton-vale', b: 'b3', role: 'barber', at: now, ...extra });
// Asks for a barber's sales on one day, as the barber panel does.
const salesOf = (who, b, day = '2026-11-28') => call('POST', `${url(BOARD)}:runQuery`, { structuredQuery: { from: [{ collectionId: 'sales' }], where: { compositeFilter: { op: 'AND', filters: [
  { fieldFilter: { field: { fieldPath: 'b' }, op: 'EQUAL', value: { stringValue: b } } },
  { fieldFilter: { field: { fieldPath: 'day' }, op: 'EQUAL', value: { stringValue: day } } }] } } } }, who?.token);
refused(await patch(sam, BOARD, { online: true, updatedAt: now }, ['online', 'updatedAt']), 'a new email account cannot run the queue before the owner adds it');
refused(await put(sam, `staff/${sam.uid}`, staffDoc()), 'nobody can add themselves as staff');
refused(await put(other, `staff/${sam.uid}`, staffDoc()), 'a staff login cannot add another staff login');
refused(await put(owner, `staff/${sam.uid}`, staffDoc({ role: 'owner' })), 'a staff login cannot be given a made-up role');
refused(await put(owner, `staff/${owner.uid}`, staffDoc()), 'the owner cannot be turned into a staff login');
allowed(await put(owner, `staff/${sam.uid}`, staffDoc()), 'the owner adds a login for the barber on chair 3');
allowed(await get(sam, `staff/${sam.uid}`), 'that barber can read their own login record');
refused(await get(lee, `staff/${sam.uid}`), 'someone else cannot read it');
refused(await get(sam, 'staff'), 'a staff login cannot list the other logins');
allowed(await get(owner, 'staff'), 'the owner can list the staff logins');
allowed(await patch(sam, BOARD, { online: true, updatedAt: now }, ['online', 'updatedAt']), 'the new staff login can run the queue');
allowed(await putSale(sam, `${SALES}/s7`, saleDoc(sam, { b: 'b3' })), 'and record a sale');
allowed(await salesOf(sam, 'b3'), 'a barber can list their own sales for the day');
refused(await salesOf(sam, 'b1'), 'but not another barber’s');
refused(await get(sam, SALES), 'and not every sale');
refused(await get(sam, `${BOARD}/private/pay`), 'a barber cannot read the percentages');
refused(await put(sam, `staff/${sam.uid}`, staffDoc({ b: 'b1' })), 'a barber cannot move their own login to another profile');
refused(await put(sam, 'site/owner', { uid: sam.uid }), 'a staff login cannot take over as owner');
refused(await del(sam, `staff/${sam.uid}`), 'a staff login cannot remove logins');
allowed(await del(owner, `staff/${sam.uid}`), 'the owner removes the staff login');
refused(await patch(sam, BOARD, { online: false, updatedAt: now }, ['online', 'updatedAt']), 'and from then on it can no longer run the queue');
refused(await salesOf(sam, 'b3'), 'or see any sales');

allowed(await del(c, `customers/${c.uid}`), 'customer details: a customer can delete their own record');
refused(await get(owner, 'customers'), 'customer details: still no listing after that');

// Retention: 24 months after the last sign-in, the owner (and only the owner) can clear a record.
const YEARS3 = now - 3 * 365 * 86_400_000, MONTHS25 = now - 760 * 86_400_000, MONTHS23 = now - 700 * 86_400_000;
const oldOnes = (who, before, db) => call('POST', `${root(db)}:runQuery`, { structuredQuery: { from: [{ collectionId: 'customers' }], where: { fieldFilter: { field: { fieldPath: 'seen' }, op: 'LESS_THAN', value: { integerValue: String(before) } } } } }, who?.token);
allowed(await put(a, `customers/${a.uid}`, details('a@test.local', { seen: YEARS3 })), 'retention: (set-up) a customer last seen three years ago');
allowed(await put(b, `customers/${b.uid}`, details('b@test.local', { seen: MONTHS23 })), 'retention: (set-up) a customer last seen 23 months ago');
allowed(await oldOnes(owner, MONTHS25), 'retention: the owner can look up records unused for more than 24 months');
refused(await oldOnes(owner, MONTHS23), 'retention: but not records used more recently than that');
refused(await oldOnes(owner, now + 86_400_000), 'retention: nor every record by asking with a future date');
refused(await oldOnes(a, MONTHS25), 'retention: a customer cannot look up other people’s old records');
refused(await del(owner, `customers/${b.uid}`), 'retention: the owner cannot delete a record still inside 24 months');
refused(await del(b, `customers/${a.uid}`), 'retention: a customer cannot delete someone else’s expired record');
allowed(await del(owner, `customers/${a.uid}`), 'retention: the owner’s desk removes a record past 24 months');
allowed(await copy(a, 'a@test.local', 'hampton-barbers', { seen: YEARS3 }), 'retention: (set-up) the shop owner’s copy of an old record');
allowed(await oldOnes(owner, MONTHS25, 'hampton-barbers'), 'retention: the super admin’s desk finds old copies too');
allowed(await del(owner, `@hampton-barbers/customers/${a.uid}`), 'retention: and removes them');
refused(await del(owner, `@hampton-barbers/customers/${b.uid}`), 'retention: but not one still in use');

// ---------- shop owner logins come after a signed agreement ----------
// Saves with the server's own time in the listed fields, as the website does (serverTimestamp).
const timed = (who, path, data, times, mask) => call('POST', commitUrl(path), { writes: [{ update: { name: NAME(path), fields: enc(data).mapValue.fields }, ...(mask ? { updateMask: { fieldPaths: mask }, currentDocument: { exists: true } } : {}), updateTransforms: times.map((fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })) }] }, who?.token);
const OB_HASH = 'c'.repeat(64);
const OB_BODY = '# ChairQueue partner agreement\n\n' + 'The partner pays the fees in section 3. '.repeat(10);
// The whole onboarding: the super admin sends the agreement, the shop owner signs it with their
// own (proven) email, the super admin countersigns, then makes that account the shop owner.
const onboard = async (who, email, shop, id) => {
  await verify(who, email);
  await timed(owner, `agreements/${id}`, { shop, title: 'ChairQueue partner agreement', version: '2026-12-13', body: OB_BODY, hash: OB_HASH, partnerEmail: email, ownerName: 'Shop Owner', createdBy: owner.uid, status: 'sent', signed: null, counter: null }, ['createdAt']);
  await timed(who, `agreements/${id}`, { status: 'signed', signed: { name: 'Shop Owner', email, uid: who.uid, hash: OB_HASH } }, ['signed.at'], ['status', 'signed']);
  await timed(owner, `agreements/${id}`, { status: 'active', counter: { name: 'Saeed Murrad', uid: owner.uid } }, ['counter.at'], ['status', 'counter']);
  // (the server makes the login: functions/owners.js, tested in test-owners.mjs)
  await seedStaff(who.uid, { email, name: 'Shop Owner', shop, b: '', role: 'admin', at: now, agreement: id });
  return get(who, `staff/${who.uid}`);
};

// ---------- three roles: the owner (every shop), a shop admin (one shop), staff (one shop) ----------
const [kadmin, kbarber, kdesk] = [await signUp('kings-admin@test.local'), await signUp('kings-barber@test.local'), await signUp('kings-desk@test.local')];
const KINGS = 'boards/kings';
const roleDoc = (email, shop, role, b = '') => ({ email, name: 'Staff', shop, b, role, at: now });
const anySales = (who, board) => call('POST', `${url(board)}:runQuery`, { structuredQuery: { from: [{ collectionId: 'sales' }], limit: 5 } }, who?.token);
const kingsStaff = (who) => call('POST', `${root('kings')}:runQuery`, { structuredQuery: { from: [{ collectionId: 'staff' }], where: { compositeFilter: { op: 'AND', filters: [
  { fieldFilter: { field: { fieldPath: 'shop' }, op: 'EQUAL', value: { stringValue: 'kings' } } },
  { fieldFilter: { field: { fieldPath: 'role' }, op: 'IN', value: { arrayValue: { values: [{ stringValue: 'barber' }, { stringValue: 'desk' }] } } } }] } } } }, who?.token);
const allStaff = (who) => call('POST', `${root('kings')}:runQuery`, { structuredQuery: { from: [{ collectionId: 'staff' }] } }, who?.token);
allowed(await put(owner, KINGS, Q.openToday(null, now)), 'roles: the owner opens the queue at a second shop');
refused(await put(owner, `@kings/staff/${kadmin.uid}`, roleDoc('kings-admin@test.local', 'kings', 'admin')), 'onboarding: no shop owner login without a signed agreement');
await verify(kadmin, 'kings-admin@test.local');
allowed(await timed(owner, 'agreements/k1', { shop: 'kings', title: 'ChairQueue partner agreement', version: '2026-12-13', body: OB_BODY, hash: OB_HASH, partnerEmail: 'kings-admin@test.local', ownerName: 'Kings Owner', createdBy: owner.uid, status: 'sent', signed: null, counter: null }, ['createdAt']), 'onboarding: the super admin sends the Kings owner their agreement');
refused(await get(other, 'agreements/k1'), 'onboarding: someone else cannot read it');
allowed(await get(kadmin, 'agreements/k1'), 'onboarding: the person it is for can read it, with no shop login yet');
const nv = await signUp('not-proven@test.local', false);
allowed(await timed(owner, 'agreements/nv1', { shop: 'kings', title: 'ChairQueue partner agreement', version: '2026-12-13', body: OB_BODY, hash: OB_HASH, partnerEmail: 'not-proven@test.local', ownerName: 'Someone', createdBy: owner.uid, status: 'sent', signed: null, counter: null }, ['createdAt']), 'onboarding: an agreement for an email nobody has proven yet');
refused(await get(nv, 'agreements/nv1'), 'onboarding: an email login that has not confirmed its address cannot read it');
refused(await timed(nv, 'agreements/nv1', { status: 'signed', signed: { name: 'Someone', email: 'not-proven@test.local', uid: nv.uid, hash: OB_HASH } }, ['signed.at'], ['status', 'signed']), 'onboarding: or sign it');
const kSig = { status: 'signed', signed: { name: 'Kings Owner', email: 'kings-admin@test.local', uid: kadmin.uid, hash: OB_HASH } };
refused(await timed(other, 'agreements/k1', { ...kSig, signed: { ...kSig.signed, email: 'someone-else@test.local', uid: other.uid } }, ['signed.at'], ['status', 'signed']), 'onboarding: only the person it names can sign it');
allowed(await timed(kadmin, 'agreements/k1', kSig, ['signed.at'], ['status', 'signed']), 'onboarding: the Kings owner signs it');
refused(await put(owner, `@kings/staff/${kadmin.uid}`, { ...roleDoc('kings-admin@test.local', 'kings', 'admin'), agreement: 'k1' }), 'onboarding: still no login until SNA Tech has countersigned');
allowed(await timed(owner, 'agreements/k1', { status: 'active', counter: { name: 'Saeed Murrad', uid: owner.uid } }, ['counter.at'], ['status', 'counter']), 'onboarding: the super admin countersigns');
refused(await put(owner, `staff/${other.uid}`, { ...roleDoc('someone-else@test.local', 'kings', 'admin'), agreement: 'k1' }), 'onboarding: the agreement makes only the person who signed it a shop owner');
refused(await put(owner, `@kings/staff/${kadmin.uid}`, { ...roleDoc('kings-admin@test.local', 'hampton-vale', 'admin'), agreement: 'k1' }), 'onboarding: and only at the shop it is for');
refused(await put(owner, `@kings/staff/${kadmin.uid}`, { ...roleDoc('kings-admin@test.local', 'kings', 'admin'), agreement: 'k1' }), 'onboarding: no browser can make a shop owner, only the server');
await seedStaff(kadmin.uid, { ...roleDoc('kings-admin@test.local', 'kings', 'admin'), agreement: 'k1' });
allowed(await get(kadmin, `logins/${kadmin.uid}`), 'logins: a login can see which shop owner it works for');
refused(await get(kadmin, `logins/${other.uid}`), 'logins: but not anyone else’s');
refused(await put(kadmin, `logins/${kadmin.uid}`, { biz: 'hampton-barbers', shop: 'hampton-vale', role: 'admin' }), 'logins: nobody can change it');
refused(await get(kadmin, `@hampton-barbers/staff/${kadmin.uid}x`), 'logins: and it opens nothing at another owner');
refused(await put(owner, `@kings/staff/${kdesk.uid}`, roleDoc('kings-desk@test.local', '', 'desk')), 'roles: a staff login must belong to a shop');
refused(await put(owner, `@kings/staff/${kdesk.uid}`, roleDoc('kings-desk@test.local', 'made-up', 'desk')), 'roles: and the shop must be a real one');
allowed(await put(kadmin, `@kings/staff/${kbarber.uid}`, roleDoc('kings-barber@test.local', 'kings', 'barber', 'b1')), 'roles: the shop admin adds a barber login at their own shop');
allowed(await put(kadmin, `@kings/staff/${kdesk.uid}`, roleDoc('kings-desk@test.local', 'kings', 'desk')), 'roles: and a front-desk login');
refused(await put(kadmin, `staff/${sam.uid}`, roleDoc('sam@test.local', 'kings', 'admin')), 'roles: a shop admin cannot make another admin');
refused(await put(kadmin, `staff/${sam.uid}`, roleDoc('sam@test.local', 'hampton-vale', 'barber', 'b1')), 'roles: a shop admin cannot add a login at another shop');
refused(await put(kadmin, `@kings/staff/${kadmin.uid}`, roleDoc('kings-admin@test.local', 'hampton-vale', 'admin')), 'roles: a shop admin cannot move themselves to another shop');
refused(await del(kadmin, `staff/${other.uid}`), 'roles: a shop admin cannot remove another shop’s login');
refused(await put(kbarber, `@kings/staff/${kdesk.uid}`, roleDoc('kings-desk@test.local', 'kings', 'admin')), 'roles: a barber cannot promote anyone');
allowed(await kingsStaff(kadmin), 'roles: the shop admin can list their own shop’s staff logins');
refused(await allStaff(kadmin), 'roles: but not every login at every shop');
refused(await kingsStaff(kbarber), 'roles: a barber cannot list logins');
allowed(await allStaff(owner), 'roles: the owner can list every login');
for (const [who, label] of [[kadmin, 'the shop admin'], [kbarber, 'a barber'], [kdesk, 'the front desk']]) {
  allowed(await patch(who, KINGS, { note: 'hello', updatedAt: now }, ['note', 'updatedAt']), `roles: ${label} can run the queue at their own shop`);
  refused(await patch(who, BOARD, { note: 'hello', updatedAt: now }, ['note', 'updatedAt']), `roles: ${label} cannot touch another shop’s queue`);
}
refused(await patch(other, KINGS, { note: 'x', updatedAt: now }, ['note', 'updatedAt']), 'roles: staff from Hampton cannot touch the Kings queue');
allowed(await put(kadmin, `${KINGS}/private/pay`, { rules: {}, updatedAt: now }), 'roles: the shop admin sets percentages at their own shop');
allowed(await get(kadmin, `${KINGS}/private/pay`), 'roles: and reads them back');
refused(await get(kadmin, `${BOARD}/private/pay`), 'roles: but cannot read another shop’s percentages');
refused(await get(kbarber, `${KINGS}/private/pay`), 'roles: a barber cannot read percentages');
allowed(await anySales(kadmin, KINGS), 'roles: the shop admin can open their own shop’s takings');
refused(await anySales(kadmin, BOARD), 'roles: but not another shop’s takings');
refused(await anySales(kdesk, KINGS), 'roles: the front desk cannot open the takings');
allowed(await anySales(owner, KINGS), 'roles: the owner can open every shop’s takings');
allowed(await del(kadmin, `@kings/staff/${kdesk.uid}`), 'roles: the shop admin removes a login at their own shop');
refused(await patch(kdesk, KINGS, { note: 'again', updatedAt: now }, ['note', 'updatedAt']), 'roles: and that login can no longer run the queue');

// ---------- each shop's own details ----------
const info = (extra = {}) => ({ name: 'Kings Barbers', place: '1 High Street, Orton', phone: '01733 000000', hours: 'Mon to Sat 9 to 6', directionsUrl: '', updatedAt: now, biz: 'kings', ...extra });
shopIs('new-shop', 'kings');
allowed(await put(owner, 'shops/kings', info()), 'shop details: the super admin sets them on the public list');
refused(await put(owner, 'shops/kings', info({ biz: 'hampton-barbers' })), 'shop details: a shop never moves to another owner');
refused(await put(owner, 'shops/stray', info({ biz: 'no-such-biz' })), 'shop details: a shop belongs to an owner that exists');
refused(await put(owner, '@hampton-barbers/shops/kings', info()), 'shop details: and is never put in another owner’s database');
refused(await put(kadmin, 'shops/kings', info({ name: 'Mine' })), 'shop details: a shop admin cannot change the public list');
allowed(await put(owner, '@kings/shops/kings', info()), 'shop details: the owner sets a shop’s name, address, phone and hours');
allowed(await get(null, '@kings/shops/kings'), 'shop details: anyone can read them');
refused(await put(kadmin, '@kings/shops/kings', info({ name: 'Mine' })), 'shop details: a shop admin cannot change them');
refused(await put(a, '@kings/shops/kings', info({ name: 'Hacked' })), 'shop details: a customer cannot change them');
refused(await put(owner, '@kings/shops/kings', info({ name: '' })), 'shop details: a shop must keep a name');
refused(await put(owner, '@kings/shops/kings', info({ owner: 'me' })), 'shop details: no extra fields');
allowed(await put(owner, '@kings/shops/new-shop', info({ status: 'setup', queue: 1, area: 'Orton', createdAt: now })), 'new shop: the super admin adds a shop, being set up');
refused(await put(kadmin, '@kings/shops/other-new', info({ status: 'setup' })), 'new shop: a shop admin cannot add one');
refused(await put(a, '@kings/shops/other-new', info({ status: 'setup' })), 'new shop: nor can a customer');
refused(await put(owner, '@kings/shops/ab', info()), 'new shop: its web address must be at least 3 characters');
refused(await put(owner, '@kings/shops/Bad_Name', info()), 'new shop: lower-case letters, numbers and dashes only');
refused(await put(owner, '@kings/shops/new-shop', info({ status: 'open' })), 'new shop: status is setup, live or paused');
refused(await put(owner, '@kings/shops/new-shop', info({ queue: 2 })), 'new shop: the online queue is on (1) or off (0)');
const nsStaff = await signUp('ns-barber@test.local');
allowed(await put(owner, `@kings/staff/${nsStaff.uid}`, roleDoc('ns-barber@test.local', 'new-shop', 'barber', 'b1')), 'new shop: it can have staff logins');
allowed(await put(nsStaff, 'boards/new-shop', Q.openToday(null, now)), 'new shop: its staff can open its queue while it is being set up');
const ns = await signUp('ns-customer@test.local');
allowed(await put(ns, `customers/${ns.uid}`, details('ns-customer@test.local')), 'new shop: a customer with details');
allowed(await copy(ns, 'ns-customer@test.local', 'kings'), 'new shop: and a copy with its owner');
const nsJoin = (who) => patch(who, 'boards/new-shop', { seq: 1, t: { [who.uid]: ticket(1) }, updatedAt: now }, ['seq', f(who.uid), 'updatedAt']);
refused(await nsJoin(ns), 'new shop: customers cannot join while it is being set up');
allowed(await put(owner, '@kings/shops/new-shop', info({ status: 'live', queue: 0 })), 'new shop: the super admin makes it live, online queue off');
refused(await nsJoin(ns), 'new shop: with the online queue off, customers cannot join from their phone');
allowed(await put(owner, '@kings/shops/new-shop', info({ status: 'live', queue: 1 })), 'new shop: online queue switched on');
allowed(await nsJoin(ns), 'new shop: now a customer can join');
allowed(await put(owner, '@kings/shops/new-shop', info({ status: 'paused', queue: 1 })), 'new shop: the super admin pauses it');
const ns2 = await signUp('ns-customer2@test.local');
await put(ns2, `customers/${ns2.uid}`, details('ns-customer2@test.local'));
await copy(ns2, 'ns-customer2@test.local', 'kings');
refused(await patch(ns2, 'boards/new-shop', { seq: 2, t: { [ns2.uid]: ticket(2) }, updatedAt: now }, ['seq', f(ns2.uid), 'updatedAt']), 'new shop: nobody new can join a paused shop');
refused(await put(owner, 'boards/no-such-shop', Q.openToday(null, now)), 'new shop: a queue only for a shop that exists');
refused(await del(owner, '@kings/shops/kings'), 'shop details: they cannot be deleted');

// ---------- member discount ----------
const MEM = (uid) => `${KINGS}/members/${uid}`;
allowed(await put(owner, '@kings/shops/kings', info({ offer: 10 })), 'discount: the owner sets a member discount for a shop');
refused(await put(owner, '@kings/shops/kings', info({ offer: 80 })), 'discount: it cannot be more than 50 percent');
refused(await put(owner, '@kings/shops/kings', info({ offer: -1 })), 'discount: or less than nothing');
refused(await put(kadmin, '@kings/shops/kings', info({ offer: 25 })), 'discount: a shop admin cannot change it');
refused(await put(a, MEM(a.uid), { at: now, pct: 10 }), 'discount: a customer cannot mark it themselves');
refused(await put(other, MEM(a.uid), { at: now, pct: 10 }), 'discount: staff from another shop cannot record it here');
refused(await put(kbarber, MEM(a.uid), { at: now, pct: 10, note: 'x' }), 'discount: no extra fields on the record');
refused(await put(kbarber, MEM(a.uid), { at: now, pct: 90 }), 'discount: the recorded percentage must be sensible');
allowed(await put(kbarber, MEM(a.uid), { at: now, pct: 10 }), 'discount: the shop’s barber records that the customer has had it');
allowed(await get(a, MEM(a.uid)), 'discount: the customer can see that they have had it');
refused(await get(b, MEM(a.uid)), 'discount: another customer cannot');
allowed(await get(kbarber, MEM(a.uid)), 'discount: the shop’s staff can check a customer');
refused(await get(other, MEM(a.uid)), 'discount: staff from another shop cannot');
refused(await put(kbarber, MEM(a.uid), { at: now + 1, pct: 20 }), 'discount: the record cannot be changed');
refused(await del(a, MEM(a.uid)), 'discount: the customer cannot remove it to claim again');
refused(await del(kadmin, MEM(a.uid)), 'discount: nor can the shop');
refused(await del(owner, MEM(a.uid)), 'discount: nor can the owner');
const kSale = (who, extra = {}) => ({ shop: 'kings', day: '2026-11-28', at: Date.now(), b: 'b1', bn: 'Barber 1', chair: 1, n: 1, src: 'web', svc: 'Cut', price: 1530, pay: 'cash', wait: 5, mins: 20, by: who.uid, ...extra });
allowed(await putSale(kbarber, `${KINGS}/sales/d1`, kSale(kbarber, { disc: 10 })), 'discount: a sale can carry the discount given');
refused(await putSale(kbarber, `${KINGS}/sales/d2`, kSale(kbarber, { disc: 75 })), 'discount: but not a silly one');
refused(await putSale(kbarber, `${KINGS}/sales/d3`, kSale(kbarber, { disc: 'ten' })), 'discount: and it must be a number');

// ---------- loyalty card and visit history ----------
// Several writes in one save, as the website's finish-and-pay step does.
const commit = (who, writes) => call('POST', commitUrl(KINGS), { writes }, who?.token);
const upd = (path, data, mask) => ({ update: { name: NAME(path), fields: enc(data).mapValue.fields }, ...(mask ? { updateMask: { fieldPaths: mask }, currentDocument: { exists: true } } : {}) });
const CARD = (uid) => `${KINGS}/loyalty/${uid}`;
const VISIT = (uid, id) => `${CARD(uid)}/visits/${id}`;
const card0 = { at: now, stamps: 0, visits: 0, free: 0, last: now, lv: '' };
const visit = (who, extra = {}) => ({ at: Date.now(), day: '2026-12-17', svc: 'Skin Fade', bn: 'Barber 1', free: false, by: who.uid, ...extra });
const mask = ['stamps', 'visits', 'free', 'last', 'lv'];
const stampN = (who, uid, before, id, extra = {}) => commit(who, [
  upd(CARD(uid), { stamps: before.stamps + 1, visits: before.visits + 1, free: before.free, last: Date.now(), lv: id }, mask),
  upd(VISIT(uid, id), visit(who, extra)),
]);
allowed(await put(a, `customers/${a.uid}`, details('a@test.local')), 'loyalty: customer a saves their details again');
await copy(a, 'a@test.local', 'kings');
refused(await put(a, CARD(a.uid), card0), 'loyalty: nobody can join while the shop has no loyalty card');
refused(await put(owner, '@kings/shops/kings', info({ offer: 10, loyalty: 1 })), 'loyalty: a card of one haircut is refused');
refused(await put(owner, '@kings/shops/kings', info({ offer: 10, loyalty: 40 })), 'loyalty: so is one of forty');
refused(await put(kadmin, '@kings/shops/kings', info({ offer: 10, loyalty: 6 })), 'loyalty: a shop admin cannot switch it on');
allowed(await put(owner, '@kings/shops/kings', info({ offer: 10, loyalty: 6 })), 'loyalty: the owner sets 6 paid haircuts for a free one');
refused(await put(anon, CARD(anon.uid), card0), 'loyalty: an anonymous sign-in cannot join');
refused(await put(other, CARD(other.uid), card0), 'loyalty: an account without details cannot join');
refused(await put(a, CARD(b.uid), card0), 'loyalty: a customer cannot make a card for someone else');
refused(await put(a, CARD(a.uid), { ...card0, stamps: 5 }), 'loyalty: a new card cannot start with stamps');
refused(await put(a, CARD(a.uid), { ...card0, dob: '1990-01-01' }), 'loyalty: no extra fields (no date of birth)');
refused(await put(a, `boards/hampton-vale/loyalty/${a.uid}`, card0), 'loyalty: not at a shop that has not switched it on');
allowed(await put(a, CARD(a.uid), card0), 'loyalty: a customer with details joins');
const PHONE = (k) => `${KINGS}/loyaltyPhones/${k}`;
refused(await put(a, PHONE('07700900999'), { uid: a.uid, at: now }), 'by mobile: a customer cannot file their card under someone else’s number');
refused(await put(a, PHONE('07700900123'), { uid: b.uid, at: now }), 'by mobile: or file it for another account');
refused(await put(a, PHONE('07700900123'), { uid: a.uid, at: now, name: 'Sam' }), 'by mobile: no extra fields');
allowed(await put(a, PHONE('07700900123'), { uid: a.uid, at: now }), 'by mobile: the card holder files their card under their own mobile');
refused(await put(a, PHONE('07700900123'), { uid: a.uid, at: now + 1 }), 'by mobile: the record cannot be overwritten');
refused(await put(b, PHONE('07700900123'), { uid: b.uid, at: now }), 'by mobile: someone without a card cannot take it over');
allowed(await get(kbarber, PHONE('07700900123')), 'by mobile: the shop’s barber finds a card by the exact number');
refused(await get(other, PHONE('07700900123')), 'by mobile: someone outside the shop cannot');
refused(await get(b, PHONE('07700900123')), 'by mobile: another customer cannot');
refused(await call('GET', url(`${KINGS}/loyaltyPhones`), undefined, kbarber.token), 'by mobile: staff cannot list the numbers');
allowed(await put(c, `customers/${c.uid}`, details('c@test.local', { mobile: '+447700900456' })), 'by mobile: customer c gives a +44 number');
await copy(c, 'c@test.local', 'kings', { mobile: '+447700900456' });
allowed(await put(c, CARD(c.uid), card0), 'by mobile: c joins');
refused(await put(c, PHONE('+447700900456'), { uid: c.uid, at: now }), 'by mobile: numbers are filed the UK way, not +44');
allowed(await put(c, PHONE('07700900456'), { uid: c.uid, at: now }), 'by mobile: c’s +44 number is filed as 07…');
refused(await del(a, PHONE('07700900456')), 'by mobile: a customer cannot remove someone else’s record');
allowed(await del(c, PHONE('07700900456')), 'by mobile: the holder removes their own record');
allowed(await get(a, CARD(a.uid)), 'loyalty: the customer sees their card');
refused(await get(b, CARD(a.uid)), 'loyalty: another customer cannot');
allowed(await get(kbarber, CARD(a.uid)), 'loyalty: the shop’s barber can see it');
refused(await get(other, CARD(a.uid)), 'loyalty: an account from outside the shop cannot');
refused(await patch(a, CARD(a.uid), { stamps: 6, visits: 6, free: 0, last: Date.now(), lv: 'x' }, mask), 'loyalty: the customer cannot stamp their own card');
refused(await patch(kbarber, CARD(a.uid), { stamps: 1, visits: 1, free: 0, last: Date.now(), lv: 'nothing' }, mask), 'loyalty: a stamp needs a visit on the history in the same save');
refused(await commit(kbarber, [upd(CARD(a.uid), { stamps: 2, visits: 1, free: 0, last: Date.now(), lv: 'v0' }, mask), upd(VISIT(a.uid, 'v0'), visit(kbarber))]), 'loyalty: one visit gives one stamp, not two');
refused(await commit(kbarber, [upd(VISIT(a.uid, 'v0'), visit(kbarber))]), 'loyalty: a visit cannot be added without its stamp');
refused(await stampN(kbarber, a.uid, { stamps: 0, visits: 0, free: 0 }, 'v0', { free: true }), 'loyalty: a stamped visit cannot be marked free');
refused(await stampN(kbarber, a.uid, { stamps: 0, visits: 0, free: 0 }, 'v0', { phone: '0770' }), 'loyalty: no extra fields on a visit');
let lc = { stamps: 0, visits: 0, free: 0 };
for (let i = 1; i <= 6; i++) { allowed(await stampN(kbarber, a.uid, lc, `v${i}`), `loyalty: paid haircut ${i} gets a stamp and goes on the history`); lc = { stamps: lc.stamps + 1, visits: lc.visits + 1, free: 0 }; }
const redeem = (who, before, id, freeFlag = true) => commit(who, [
  upd(CARD(a.uid), { stamps: before.stamps - 6, visits: before.visits + 1, free: before.free + 1, last: Date.now(), lv: id }, mask),
  upd(VISIT(a.uid, id), visit(who, { free: freeFlag })),
]);
refused(await redeem(kbarber, lc, 'v7', false), 'loyalty: a free haircut must be marked free on the history');
allowed(await redeem(kbarber, lc, 'v7'), 'loyalty: with 6 stamps, the 7th haircut is free');
lc = { stamps: 0, visits: 7, free: 1 };
refused(await stampN(kbarber, a.uid, lc, 'v3'), 'loyalty: an old visit cannot be written again for another stamp');
refused(await redeem(kbarber, { ...lc, stamps: 6 }, 'v8'), 'loyalty: no second free haircut without six more stamps');
allowed(await get(a, VISIT(a.uid, 'v7')), 'loyalty: the customer sees their visits');
allowed(await get(kbarber, VISIT(a.uid, 'v3')), 'loyalty: the shop’s barber sees them too');
refused(await get(b, VISIT(a.uid, 'v3')), 'loyalty: another customer cannot');
allowed(await patch(kbarber, VISIT(a.uid, 'v7'), { svc: 'Skin Fade + Beard Trim' }, ['svc']), 'loyalty: the barber corrects what they had, just after');
refused(await patch(kdesk, VISIT(a.uid, 'v7'), { svc: 'Something else' }, ['svc']), 'loyalty: only the login that wrote it can correct it');
refused(await patch(kbarber, VISIT(a.uid, 'v7'), { free: false }, ['free']), 'loyalty: a visit’s free mark cannot be changed afterwards');
const list = (who, path) => call('GET', url(path), undefined, who?.token);
allowed(await list(kadmin, `${KINGS}/loyalty`), 'loyalty: the shop admin can list the shop’s cards');
refused(await list(kbarber, `${KINGS}/loyalty`), 'loyalty: a barber cannot list every card');
refused(await list(a, `${KINGS}/loyalty`), 'loyalty: nor can a customer');
refused(await del(kbarber, CARD(a.uid)), 'loyalty: the shop cannot delete a customer’s card');
refused(await del(owner, CARD(a.uid)), 'loyalty: nor can the owner while it is in use');
allowed(await del(a, VISIT(a.uid, 'v1')), 'loyalty: the customer can remove their visits');
allowed(await del(a, CARD(a.uid)), 'loyalty: and leave the card');
allowed(await put(b, `customers/${b.uid}`, details('b@test.local')), 'loyalty: customer b keeps their details');
await copy(b, 'b@test.local', 'kings');
allowed(await put(b, CARD(b.uid), { ...card0, at: now - 800 * 86400000, last: now - 800 * 86400000 }), 'loyalty: b joined long ago');
allowed(await del(owner, CARD(b.uid)), 'loyalty: the owner removes a card unused for 24 months');
const saleF = (who, extra = {}) => ({ shop: 'kings', day: '2026-12-17', at: Date.now(), b: 'b1', bn: 'Barber 1', chair: 1, n: 2, src: 'web', svc: 'Skin Fade', price: 0, pay: 'none', wait: 5, mins: 20, by: who.uid, ...extra });
allowed(await putSale(kbarber, `${KINGS}/sales/f1`, saleF(kbarber, { free: true })), 'loyalty: a sale can say it was the free haircut');
refused(await putSale(kbarber, `${KINGS}/sales/f2`, saleF(kbarber, { free: 'yes' })), 'loyalty: and that mark must be true');

// ---------- partner agreements ----------
// Saves with the server's own time in the listed fields, as the website does (serverTimestamp).
const [hvAdmin, hvAdmin2] = [await signUp('hv-owner@test.local'), await signUp('hv-other@test.local')];
allowed(await onboard(hvAdmin, 'hv-owner@test.local', 'hampton-vale', 'hv0'), 'agreement: the owner makes the Hampton shop admin (after their first agreement)');
allowed(await onboard(hvAdmin2, 'hv-other@test.local', 'hampton-vale', 'hv0b'), 'agreement: and a second Hampton admin');
const HASH = 'a'.repeat(64);
const BODY = '# ChairQueue partner agreement\n\n' + 'The partner pays the fees in section 3. '.repeat(10);
const agr = (extra = {}) => ({ shop: 'hampton-vale', title: 'ChairQueue partner agreement: Hampton Barbers', version: '2026-12-13', body: BODY, hash: HASH, partnerEmail: 'hv-owner@test.local', ownerName: 'Test Owner', createdBy: owner.uid, status: 'sent', signed: null, counter: null, ...extra });
const AG = 'agreements/ag1';
refused(await timed(hvAdmin, AG, agr({ createdBy: hvAdmin.uid }), ['createdAt']), 'agreement: a shop admin cannot write their own agreement');
refused(await timed(owner, AG, agr({ status: 'signed' }), ['createdAt']), 'agreement: it cannot be created already signed');
refused(await timed(owner, AG, agr({ hash: 'not-a-hash' }), ['createdAt']), 'agreement: it must carry a real fingerprint');
refused(await timed(owner, AG, agr({ partnerEmail: 'HV-Owner@test.local' }), ['createdAt']), 'agreement: the partner email is saved in small letters');
refused(await put(owner, AG, { ...agr(), createdAt: now }), 'agreement: the time it was sent comes from the server');
allowed(await timed(owner, AG, agr(), ['createdAt']), 'agreement: the owner sends one to the Hampton admin');
allowed(await get(hvAdmin, AG), 'agreement: the Hampton admin can read it');
refused(await get(kadmin, AG), 'agreement: another shop’s admin cannot');
refused(await get(a, AG), 'agreement: a customer cannot');
refused(await get(null, AG), 'agreement: nobody signed out can');
refused(await timed(owner, AG, agr({ body: BODY + ' changed' }), [], ['body']), 'agreement: the text cannot be changed after sending');
const sig = (who, email, extra = {}) => ({ status: 'signed', signed: { name: 'Test Owner', email, uid: who.uid, hash: HASH, ...extra } });
refused(await timed(hvAdmin2, AG, sig(hvAdmin2, 'hv-other@test.local'), ['signed.at'], ['status', 'signed']), 'agreement: only the person it names can sign it');
refused(await timed(hvAdmin, AG, sig(hvAdmin, 'hv-owner@test.local', { hash: 'b'.repeat(64) }), ['signed.at'], ['status', 'signed']), 'agreement: a signature on a different text is refused');
refused(await patch(hvAdmin, AG, { ...sig(hvAdmin, 'hv-owner@test.local'), signed: { ...sig(hvAdmin, 'hv-owner@test.local').signed, at: now } }, ['status', 'signed']), 'agreement: the signing time comes from the server');
refused(await timed(hvAdmin, AG, { ...sig(hvAdmin, 'hv-owner@test.local'), counter: { name: 'x', uid: hvAdmin.uid } }, ['signed.at'], ['status', 'signed', 'counter']), 'agreement: the partner cannot countersign for SNA Tech');
refused(await timed(owner, AG, { status: 'active', counter: { name: 'Saeed Murrad', uid: owner.uid } }, ['counter.at'], ['status', 'counter']), 'agreement: the owner cannot countersign before the partner signs');
allowed(await timed(hvAdmin, AG, sig(hvAdmin, 'hv-owner@test.local'), ['signed.at'], ['status', 'signed']), 'agreement: the named Hampton admin signs it');
refused(await timed(hvAdmin, AG, sig(hvAdmin, 'hv-owner@test.local', { name: 'Someone Else' }), ['signed.at'], ['status', 'signed']), 'agreement: it cannot be signed twice');
refused(await patch(owner, AG, { status: 'withdrawn' }, ['status']), 'agreement: a signed agreement cannot be withdrawn');
refused(await timed(hvAdmin, AG, { status: 'active', counter: { name: 'Saeed Murrad', uid: hvAdmin.uid } }, ['counter.at'], ['status', 'counter']), 'agreement: only the owner countersigns');
allowed(await timed(owner, AG, { status: 'active', counter: { name: 'Saeed Murrad', uid: owner.uid } }, ['counter.at'], ['status', 'counter']), 'agreement: the owner countersigns');
refused(await timed(owner, AG, { status: 'active', counter: { name: 'Again', uid: owner.uid } }, ['counter.at'], ['status', 'counter']), 'agreement: and only once');
refused(await del(owner, AG), 'agreement: nobody can delete it, not even the owner');
refused(await del(hvAdmin, AG), 'agreement: nor the partner');
allowed(await timed(owner, 'agreements/ag2', agr(), ['createdAt']), 'agreement: the owner sends a second one');
refused(await patch(hvAdmin, 'agreements/ag2', { status: 'withdrawn' }, ['status']), 'agreement: the partner cannot withdraw it');
allowed(await patch(owner, 'agreements/ag2', { status: 'withdrawn' }, ['status']), 'agreement: the owner withdraws one nobody has signed');
refused(await timed(hvAdmin, 'agreements/ag2', sig(hvAdmin, 'hv-owner@test.local'), ['signed.at'], ['status', 'signed']), 'agreement: a withdrawn one cannot be signed');

console.log(res.join('\n'));
console.log(`\n${res.filter((r) => r.startsWith('PASS')).length} of ${res.length} passed`);
process.exit(res.some((r) => !r.startsWith('PASS')) ? 1 : 0);
