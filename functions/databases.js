// Whose database is whose. The main database holds what belongs to ChairQueue itself; every shop
// owner (business) has a database of their own, named after the business (docs/databases.md).
import { getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

export const REGION = 'europe-west2';
// The pages (and the phone app) that may call these functions.
export const CORS = ['https://chairqueue.com', 'https://www.chairqueue.com', 'https://chairqueue.snatech.co.uk', 'https://saeedmurrad.github.io', 'capacitor://localhost', 'https://localhost', /^http:\/\/(localhost|127\.0\.0\.1|dist\.test)(:\d+)?$/];
export const SHOP_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const isShopId = (x) => typeof x === 'string' && x.length <= 30 && SHOP_ID.test(x);
// A business's id is also its database's name, and Google wants 4 or more characters, a letter first.
export const isBizId = (x) => typeof x === 'string' && x.length >= 4 && x.length <= 40 && /^[a-z]/.test(x) && SHOP_ID.test(x);

// Made when first used: index.js sets the app up after these files have been loaded.
export const main = () => getFirestore(getApp());
export const ownerDb = (biz) => getFirestore(getApp(), biz);
// A shop never moves to another owner, so what is found once is kept.
const found = new Map();
export async function bizOf(shop) {
  if (!found.has(shop)) {
    const biz = (await main().doc(`shops/${shop}`).get()).get('biz');
    if (!isBizId(biz)) return null;
    found.set(shop, biz);
  }
  return found.get(shop);
}
export const allBiz = async () => (await main().collection('businesses').get()).docs.map((d) => d.id).filter(isBizId);
// A real account only (email and password, Google or Apple), as everywhere else in ChairQueue.
export const realAccount = (request) => Boolean(request.auth) && ['password', 'google.com', 'apple.com'].includes(request.auth.token?.firebase?.sign_in_provider);
// ...and one whose email is known to be theirs: Google and Apple check it, an email login confirms
// it with the link we send.
export const provenAccount = (request) => realAccount(request) && (request.auth.token.firebase.sign_in_provider !== 'password' || request.auth.token.email_verified === true);
