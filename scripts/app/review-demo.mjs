// Makes (or refreshes) the demo shop and the logins that go in the App Store and Google Play review
// notes: a customer, a barber, the front desk and a shop owner, all at a made-up shop that real
// customers never see listed. New passwords are made each time and shown once, here only.
//   GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/app/review-demo.mjs          (the real project)
//   GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/app/review-demo.mjs --remove (after approval)
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
const need = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp } = need('firebase-admin/app');
const { getAuth } = need('firebase-admin/auth');
const { getFirestore } = need('firebase-admin/firestore');

// The demo shop has a shop owner (business) of its own, so its database holds nothing real. Add that
// business first, in Super admin: name "App review", id "app-review".
initializeApp({ projectId: 'chairqueue' });
const auth = getAuth(), SHOP = 'app-review', BIZ = 'app-review';
const main = getFirestore(), db = getFirestore(BIZ);
const people = { customer: 'Robin', barber: 'Alex', desk: 'Front desk', owner: 'Jordan' };
const email = (who) => `review.${who}@chairqueue.com`;

if (process.argv.includes('--remove')) {
  for (const who of Object.keys(people)) {
    const u = await auth.getUserByEmail(email(who)).catch(() => null);
    if (!u) continue;
    await Promise.all([db.doc(`staff/${u.uid}`).delete(), main.doc(`logins/${u.uid}`).delete(), db.doc(`customers/${u.uid}`).delete(), main.doc(`customers/${u.uid}`).delete(), auth.deleteUser(u.uid)]);
  }
  await db.recursiveDelete(db.doc(`boards/${SHOP}`));
  await db.doc(`menus/${SHOP}`).delete();
  await db.doc(`shops/${SHOP}`).delete();
  await main.doc(`shops/${SHOP}`).delete();
  console.log('The demo shop and its logins are gone.');
  process.exit(0);
}

const now = Date.now(), out = [];
if (!(await main.doc(`businesses/${BIZ}`).get()).exists) { console.error('First add the business "App review" (id app-review) in Super admin.'); process.exit(1); }
const shop = { biz: BIZ, name: 'Demo Barbers', area: 'Demo', place: '1 Demo Street, London', phone: '', hours: 'Every day', directionsUrl: '', website: '', offer: 10, tryOn: 0, tryCap: 0, loyalty: 6, status: 'live', queue: 1, lat: 51.5074, lng: -0.1278, createdAt: now, updatedAt: now };
for (const x of [main, db]) await x.doc(`shops/${SHOP}`).set(shop);
for (const [who, name] of Object.entries(people)) {
  const password = `${randomBytes(9).toString('base64url')}7a`;
  const had = await auth.getUserByEmail(email(who)).catch(() => null);
  const u = had ? await auth.updateUser(had.uid, { password }) : await auth.createUser({ email: email(who), password, emailVerified: true, displayName: name });
  if (who === 'customer') {
    const details = { name, email: email(who), mobile: '07700900000', at: now, seen: now };
    await main.doc(`customers/${u.uid}`).set({ ...details, biz: [BIZ] });
    await db.doc(`customers/${u.uid}`).set(details);
    await db.doc(`boards/${SHOP}/loyalty/${u.uid}`).set({ at: now, stamps: 4, visits: 4, free: 0, last: now, lv: '' });
  } else {
    const role = who === 'owner' ? 'admin' : who;
    await db.doc(`staff/${u.uid}`).set({ email: email(who), name, shop: SHOP, b: who === 'barber' ? 'b1' : '', role, at: now });
    await main.doc(`logins/${u.uid}`).set({ biz: BIZ, shop: SHOP, role });
  }
  out.push(`${who.padEnd(9)} ${email(who).padEnd(34)} ${password}`);
}
const { reviewBoard } = await import('../../functions/review.js');
await db.doc(`boards/${SHOP}`).set(reviewBoard(now));
console.log(`Put these in the review notes (docs/app.md). They are not kept anywhere else.\n\n${out.join('\n')}`);
