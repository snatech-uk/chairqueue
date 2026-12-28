// ChairQueue's server functions.
// "Try a haircut on my own photo" (below) keeps the picture service's key off the website,
// checks who is asking, counts each member's free tries and each shop's monthly limit, and
// stores no photo and no result. Turn alerts to customers' phones are in turn-alerts.js.
import './settings.js'; // first: the others read their switches as they load
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { validChoice, promptFor, TURN_PROMPT } from './styles.js';

initializeApp();
const db = getFirestore();
export { turnAlerts, turnAlertsTick } from './turn-alerts.js';
export { reviewQueue } from './review.js';
export { walletApple, walletApplePasses, walletGoogle, walletChanged } from './wallet.js';
export { askAi } from './ask.js';
export { googleReviews } from './reviews.js';
const FAL_KEY = defineSecret('FAL_KEY');

// A shop's id: the super admin adds shops from the Super admin screen (a record in /shops).
const SHOP_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MODEL = 'fal-ai/nano-banana-2/edit';
const FREE_PREVIEWS = 3;          // free previews a member gets in total, across every shop; more will be a paid feature
const DEFAULT_CAP = 100;          // pictures a shop can make in a month unless the owner sets another limit
const FOREVER = Date.UTC(2100, 0, 1); // the member's count is never up for removal, or the free previews could be reset
const MAX_IMAGE_CHARS = 1_400_000; // about 1 MB of photo once it is written out as text
// Local testing only: the emulator may point this at a stand-in for the picture service.
const FAL = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.FAL_URL ? process.env.FAL_URL : 'https://fal.run';

const monthKey = (now) => new Date(now).toISOString().slice(0, 7);
const monthEnd = (now) => { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };
const whole = (x, min, max, fallback) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= min && n <= max ? n : fallback; };
const stop = (code, reason, message) => new HttpsError(code, message, { reason });

// Counts one preview for this member (in total, across every shop) and one picture for this
// shop this month, or refuses when either limit is reached.
async function reserve(uid, shop, cap, now) {
  const ym = monthKey(now);
  const userRef = db.doc(`tryonUsers/${uid}/months/all`);
  const shopRef = db.doc(`tryonShops/${shop}/months/${ym}`);
  return db.runTransaction(async (tx) => {
    const [u, s] = await Promise.all([tx.get(userRef), tx.get(shopRef)]);
    const used = whole(u.data()?.n?.total, 0, 1e6, 0);
    const made = whole(s.data()?.n, 0, 1e9, 0);
    if (used >= FREE_PREVIEWS) throw stop('resource-exhausted', 'member', 'No free previews left.');
    if (made >= cap) throw stop('resource-exhausted', 'shop', 'This shop has reached its limit for the month.');
    tx.set(userRef, { n: { total: used + 1, [shop]: whole(u.data()?.n?.[shop], 0, 1e6, 0) + 1 }, until: FOREVER, consentAt: u.data()?.consentAt ?? now }, { merge: true });
    tx.set(shopRef, { n: made + 1, until: monthEnd(now) }, { merge: true });
    return used + 1;
  });
}
// Gives the try back when no picture could be made, so a failure never costs the member a try.
async function giveBack(uid, shop, now) {
  const ym = monthKey(now);
  const userRef = db.doc(`tryonUsers/${uid}/months/all`);
  const shopRef = db.doc(`tryonShops/${shop}/months/${ym}`);
  await db.runTransaction(async (tx) => {
    const [u, s] = await Promise.all([tx.get(userRef), tx.get(shopRef)]);
    tx.set(userRef, { n: { total: Math.max(0, whole(u.data()?.n?.total, 0, 1e6, 0) - 1), [shop]: Math.max(0, whole(u.data()?.n?.[shop], 0, 1e6, 0) - 1) } }, { merge: true });
    tx.set(shopRef, { n: Math.max(0, whole(s.data()?.n, 0, 1e9, 0) - 1) }, { merge: true });
  });
}

// `choice` is the haircut to put on the photo; without one, the photo is a finished front
// picture and the request is for the same look from the side and from behind.
async function makePicture(key, image, choice) {
  const res = await fetch(`${FAL}/${MODEL}`, {
    method: 'POST',
    // X-Fal-Store-IO asks the picture service not to keep the photo or the result.
    headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json', 'X-Fal-Store-IO': '0' },
    body: JSON.stringify({ prompt: choice ? promptFor(choice) : TURN_PROMPT, image_urls: [image], num_images: 1, resolution: '1K', ...(choice ? {} : { aspect_ratio: '3:2' }), output_format: 'jpeg', sync_mode: true }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw Object.assign(new Error(`picture service answered ${res.status}`), { status: res.status });
  const url = (await res.json())?.images?.[0]?.url;
  if (typeof url !== 'string') throw new Error('no picture in the answer');
  if (url.startsWith('data:image/')) return url;
  const got = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!got.ok) throw new Error('could not collect the picture');
  return `data:image/jpeg;base64,${Buffer.from(await got.arrayBuffer()).toString('base64')}`;
}

export const tryOn = onCall({
  region: 'europe-west2', secrets: [FAL_KEY], timeoutSeconds: 120, memory: '512MiB', maxInstances: 5,
  cors: ['https://chairqueue.com', 'https://www.chairqueue.com', 'https://chairqueue.snatech.co.uk', 'https://saeedmurrad.github.io', 'capacitor://localhost', 'https://localhost', /^http:\/\/(localhost|127\.0\.0\.1|dist\.test)(:\d+)?$/],
}, async (request) => {
  // A real account only (email and password, or Google), as everywhere else in ChairQueue.
  const provider = request.auth?.token?.firebase?.sign_in_provider;
  if (!request.auth || !['password', 'google.com', 'apple.com'].includes(provider)) throw stop('unauthenticated', 'signin', 'Sign in first.');
  const uid = request.auth.uid;
  const { shop, top, sides, image, consent } = request.data ?? {};
  const choice = { top, sides, beard: request.data?.beard ?? 'keep' };
  if (typeof shop !== 'string' || shop.length > 30 || !SHOP_ID.test(shop)) throw stop('invalid-argument', 'shop', 'Unknown shop.');
  const turn = request.data?.view === 'turn';
  if (!turn && !validChoice(choice)) throw stop('invalid-argument', 'style', 'Unknown haircut.');
  if (typeof image !== 'string' || !image.startsWith('data:image/jpeg;base64,') || image.length < 2000 || image.length > MAX_IMAGE_CHARS) throw stop('invalid-argument', 'photo', 'That photo cannot be used.');
  if (consent !== true) throw stop('failed-precondition', 'consent', 'Agree to how the photo is used first.');

  const [shopDoc, member] = await Promise.all([db.doc(`shops/${shop}`).get(), db.doc(`customers/${uid}`).get()]);
  if (!member.exists) throw stop('failed-precondition', 'details', 'Add your details first.');
  if (!shopDoc.exists) throw stop('invalid-argument', 'shop', 'Unknown shop.');
  // Only at a shop that is open on ChairQueue (not still being set up, not paused).
  if ((shopDoc.data()?.status ?? 'live') !== 'live' || !whole(shopDoc.data()?.tryOn, 0, 20, 0)) throw stop('failed-precondition', 'off', 'This shop has not switched this on.');
  const cap = whole(shopDoc.data()?.tryCap, 1, 5000, DEFAULT_CAP); // 0 or nothing set means the usual limit

  const now = Date.now();
  const used = await reserve(uid, shop, cap, now);
  try {
    // The picture service sometimes fails to produce a picture for no lasting reason (it answers
    // 422). One more attempt usually works; only a second refusal is treated as a photo problem.
    const attempt = () => makePicture(FAL_KEY.value(), image, turn ? null : choice);
    const picture = await attempt().catch((e) => { if (e?.status !== 422) throw e; return attempt(); });
    logger.info('try-on made', { shop, ...(turn ? { view: 'turn' } : choice), ms: Date.now() - now });
    return { image: picture, used, free: FREE_PREVIEWS };
  } catch (e) {
    await giveBack(uid, shop, now).catch((err) => logger.error('try-on: could not give the try back', { shop, error: String(err?.message ?? err) }));
    logger.warn('try-on failed', { shop, ...choice, error: String(e?.message ?? e) });
    // 422 is the picture service refusing the photo itself (for example, no clear face).
    if (e?.status === 422) throw stop('failed-precondition', 'photo', 'That photo could not be used. Try a clear photo of your face.');
    throw stop('unavailable', 'busy', 'The picture could not be made. Your preview was not used.');
  }
});
