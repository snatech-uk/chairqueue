// ChairQueue's server functions.
// "Try a haircut on my own photo" (below) keeps the picture service's key off the website,
// checks who is asking, counts each member's free tries and each shop's monthly limit, and
// stores no photo and no result. Turn alerts to customers' phones are in turn-alerts.js.
import './settings.js'; // first: the others read their switches as they load
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { bizOf, CORS, isShopId, main, ownerDb, provenAccount, realAccount } from './databases.js';
import { isBlankPhoto } from './photo.js';
import { validChoice, promptFor, TURN_PROMPT } from './styles.js';

initializeApp();
export { queueMoved, turnAlertsTick } from './turn-alerts.js';
export { travelTime } from './travel.js';
export { addBusiness, makeOwner, syncLogin, tidyLogins } from './owners.js';
export { reviewQueue } from './review.js';
export { walletApple, walletApplePasses, walletGoogle } from './wallet.js';
export { askAi } from './ask.js';
export { googleReviews } from './reviews.js';
const FAL_KEY = defineSecret('FAL_KEY');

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
// shop this month, or refuses when either limit is reached. The member's count is in the main
// database and the shop's in its owner's, so they are two steps: a shop at its limit gives the
// member's preview back.
const memberRef = (uid) => main().doc(`tryonUsers/${uid}/months/all`);
const madeRef = (biz, shop, now) => ownerDb(biz).doc(`tryonShops/${shop}/months/${monthKey(now)}`);
async function reserve(uid, biz, shop, cap, now) {
  const full = () => stop('resource-exhausted', 'shop', 'This shop has reached its limit for the month.');
  if (whole((await madeRef(biz, shop, now).get()).data()?.n, 0, 1e9, 0) >= cap && whole((await memberRef(uid).get()).data()?.n?.total, 0, 1e6, 0) < FREE_PREVIEWS) throw full(); // nothing is counted
  const used = await main().runTransaction(async (tx) => {
    const u = await tx.get(memberRef(uid));
    const n = whole(u.data()?.n?.total, 0, 1e6, 0);
    if (n >= FREE_PREVIEWS) throw stop('resource-exhausted', 'member', 'No free previews left.');
    tx.set(memberRef(uid), { n: { total: n + 1, [shop]: whole(u.data()?.n?.[shop], 0, 1e6, 0) + 1 }, until: FOREVER, consentAt: u.data()?.consentAt ?? now }, { merge: true });
    return n + 1;
  });
  try {
    await ownerDb(biz).runTransaction(async (tx) => {
      const made = whole((await tx.get(madeRef(biz, shop, now))).data()?.n, 0, 1e9, 0);
      if (made >= cap) throw full();
      tx.set(madeRef(biz, shop, now), { n: made + 1, until: monthEnd(now) }, { merge: true });
    });
  } catch (e) { await memberBack(uid, shop); throw e; }
  return used;
}
const memberBack = (uid, shop) => main().runTransaction(async (tx) => {
  const u = await tx.get(memberRef(uid));
  tx.set(memberRef(uid), { n: { total: Math.max(0, whole(u.data()?.n?.total, 0, 1e6, 0) - 1), [shop]: Math.max(0, whole(u.data()?.n?.[shop], 0, 1e6, 0) - 1) } }, { merge: true });
});
// Gives the try back when no picture could be made, so a failure never costs the member a try.
async function giveBack(uid, biz, shop, now) {
  await Promise.all([memberBack(uid, shop), ownerDb(biz).runTransaction(async (tx) => {
    const s = await tx.get(madeRef(biz, shop, now));
    tx.set(madeRef(biz, shop, now), { n: Math.max(0, whole(s.data()?.n, 0, 1e9, 0) - 1) }, { merge: true });
  })]);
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
  cors: CORS,
}, async (request) => {
  // A real account only (email and password, or Google), as everywhere else in ChairQueue.
  if (!realAccount(request)) throw stop('unauthenticated', 'signin', 'Sign in first.');
  const uid = request.auth.uid;
  const { shop, top, sides, image, consent } = request.data ?? {};
  const choice = { top, sides, beard: request.data?.beard ?? 'keep' };
  if (!isShopId(shop)) throw stop('invalid-argument', 'shop', 'Unknown shop.');
  const turn = request.data?.view === 'turn';
  if (!turn && !validChoice(choice)) throw stop('invalid-argument', 'style', 'Unknown haircut.');
  if (typeof image !== 'string' || !image.startsWith('data:image/jpeg;base64,') || image.length < 2000 || image.length > MAX_IMAGE_CHARS) throw stop('invalid-argument', 'photo', 'That photo cannot be used.');
  if (consent !== true) throw stop('failed-precondition', 'consent', 'Agree to how the photo is used first.');
  // An email login proves its address first, or made-up accounts could each take free previews.
  if (!provenAccount(request)) throw stop('failed-precondition', 'confirm', 'Confirm your email first.');
  if (isBlankPhoto(image)) throw stop('invalid-argument', 'blank', 'That photo looks blank.');

  const [shopDoc, member, biz] = await Promise.all([main().doc(`shops/${shop}`).get(), main().doc(`customers/${uid}`).get(), bizOf(shop)]);
  if (!member.exists) throw stop('failed-precondition', 'details', 'Add your details first.');
  if (!shopDoc.exists || !biz) throw stop('invalid-argument', 'shop', 'Unknown shop.');
  // Only at a shop that is open on ChairQueue (not still being set up, not paused).
  if ((shopDoc.data()?.status ?? 'live') !== 'live' || !whole(shopDoc.data()?.tryOn, 0, 20, 0)) throw stop('failed-precondition', 'off', 'This shop has not switched this on.');
  const cap = whole(shopDoc.data()?.tryCap, 1, 5000, DEFAULT_CAP); // 0 or nothing set means the usual limit

  const now = Date.now();
  const used = await reserve(uid, biz, shop, cap, now);
  try {
    // The picture service sometimes fails to produce a picture for no lasting reason (it answers
    // 422). One more attempt usually works; only a second refusal is treated as a photo problem.
    const attempt = () => makePicture(FAL_KEY.value(), image, turn ? null : choice);
    const picture = await attempt().catch((e) => { if (e?.status !== 422) throw e; return attempt(); });
    logger.info('try-on made', { shop, ...(turn ? { view: 'turn' } : choice), ms: Date.now() - now });
    return { image: picture, used, free: FREE_PREVIEWS };
  } catch (e) {
    await giveBack(uid, biz, shop, now).catch((err) => logger.error('try-on: could not give the try back', { shop, error: String(err?.message ?? err) }));
    logger.warn('try-on failed', { shop, ...choice, error: String(e?.message ?? e) });
    // 422 is the picture service refusing the photo itself (for example, no clear face).
    if (e?.status === 422) throw stop('failed-precondition', 'photo', 'That photo could not be used. Try a clear photo of your face.');
    throw stop('unavailable', 'busy', 'The picture could not be made. Your preview was not used.');
  }
});
