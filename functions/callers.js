// Who is calling Ask AI or Google reviews, and which shops they may ask about. The server has the
// database's administrator rights, so the seal between businesses is applied again here, the same
// way as in firestore.rules (bizOf and covers).
import { HttpsError } from 'firebase-functions/v2/https';
import { getFirestore } from 'firebase-admin/firestore';

let store = null;
export const db = () => (store ??= getFirestore());
export const CORS = ['https://chairqueue.com', 'https://www.chairqueue.com', 'https://chairqueue.snatech.co.uk', 'capacitor://localhost', 'https://localhost', /^http:\/\/(localhost|127\.0\.0\.1|dist\.test)(:\d+)?$/];
export const stop = (code, reason, message) => new HttpsError(code, message, { reason });
export const whole = (x, min, max, fallback) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= min && n <= max ? n : fallback; };
export const isShopId = (x) => typeof x === 'string' && x.length <= 30 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(x);

export const bizOf = (shop, data) => (typeof data?.biz === 'string' && data.biz ? data.biz : shop);
// Every shop of a business, as { id: data }. A shop from before businesses is its own business.
async function shopsOfBiz(biz) {
  const [listed, own] = await Promise.all([db().collection('shops').where('biz', '==', biz).get(), db().doc(`shops/${biz}`).get()]);
  const out = Object.fromEntries(listed.docs.map((d) => [d.id, d.data()]));
  if (own.exists && bizOf(biz, own.data()) === biz) out[biz] = own.data();
  return out;
}

// The super admin or a shop owner, on a real account; anyone else is refused. `shop` is the shop
// they are working on. Returns { uid, kind, shops }: every shop within their reach. The super
// admin with a shop chosen reaches that shop's business only, and without one, every shop.
export async function caller(request, shop) {
  const provider = request.auth?.token?.firebase?.sign_in_provider;
  if (!request.auth || !['password', 'google.com', 'apple.com'].includes(provider)) throw stop('unauthenticated', 'signin', 'Sign in first.');
  if (shop && !isShopId(shop)) throw stop('invalid-argument', 'shop', 'Unknown shop.');
  const uid = request.auth.uid;
  const [owner, staff] = await Promise.all([db().doc('site/owner').get(), db().doc(`staff/${uid}`).get()]);
  if (owner.exists && owner.get('uid') === uid) {
    if (!shop) return { uid, kind: 'super', shops: Object.fromEntries((await db().collection('shops').get()).docs.map((d) => [d.id, d.data()])) };
    const s = await db().doc(`shops/${shop}`).get();
    if (!s.exists) throw stop('invalid-argument', 'shop', 'Unknown shop.');
    return { uid, kind: 'super', shops: await shopsOfBiz(bizOf(shop, s.data())) };
  }
  const home = staff.get('shop');
  if (staff.get('role') !== 'admin' || !isShopId(home)) throw stop('permission-denied', 'who', 'This is for shop owners.');
  const shops = await shopsOfBiz(bizOf(home, (await db().doc(`shops/${home}`).get()).data()));
  if (!shop || !shops[shop]) throw stop('permission-denied', 'shop', 'That is not one of your shops.');
  return { uid, kind: 'owner', shops };
}
// Whether the super admin has switched a feature on at a shop. A paused shop has none.
export const switchedOn = (data, feature) => data?.[feature] === 1 && data?.status !== 'paused';
