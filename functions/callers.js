// Who is calling Ask AI or Google reviews, and which shops they may ask about. The server has the
// databases' administrator rights, so the seal between shop owners is applied again here: an owner
// reaches the shops in their own database and nothing else.
import { HttpsError } from 'firebase-functions/v2/https';
import { bizOf, isBizId, isShopId, main, ownerDb, realAccount } from './databases.js';

export const stop = (code, reason, message) => new HttpsError(code, message, { reason });
export const whole = (x, min, max, fallback) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= min && n <= max ? n : fallback; };

// The shops on ChairQueue's list, as { id: data }: one shop owner's, or everyone's.
async function shopsOf(biz) {
  const all = main().collection('shops');
  const got = await (biz ? all.where('biz', '==', biz) : all).get();
  return Object.fromEntries(got.docs.filter((d) => isBizId(d.get('biz'))).map((d) => [d.id, d.data()]));
}

// The super admin or a shop owner, on a real account; anyone else is refused. `shop` is the shop
// they are working on. Returns { uid, kind, shops }: every shop within their reach. The super
// admin with a shop chosen reaches that shop's owner's shops only, and without one, every shop.
export async function caller(request, shop) {
  if (!realAccount(request)) throw stop('unauthenticated', 'signin', 'Sign in first.');
  if (shop && !isShopId(shop)) throw stop('invalid-argument', 'shop', 'Unknown shop.');
  const uid = request.auth.uid;
  const [owner, login] = await Promise.all([main().doc('site/owner').get(), main().doc(`logins/${uid}`).get()]);
  if (owner.exists && owner.get('uid') === uid) {
    if (!shop) return { uid, kind: 'super', shops: await shopsOf() };
    const biz = await bizOf(shop);
    if (!biz) throw stop('invalid-argument', 'shop', 'Unknown shop.');
    return { uid, kind: 'super', shops: await shopsOf(biz) };
  }
  // `logins` only says whose database to look in; the staff list there decides who is the owner.
  const biz = login.get('biz');
  const staff = isBizId(biz) ? await ownerDb(biz).doc(`staff/${uid}`).get() : null;
  if (staff?.get('role') !== 'admin') throw stop('permission-denied', 'who', 'This is for shop owners.');
  const shops = await shopsOf(biz);
  if (!shop || !Object.hasOwn(shops, shop)) throw stop('permission-denied', 'shop', 'That is not one of your shops.');
  return { uid, kind: 'owner', shops };
}
// Whether the super admin has switched a feature on at a shop. A paused shop has none.
export const switchedOn = (data, feature) => data?.[feature] === 1 && data?.status !== 'paused';
