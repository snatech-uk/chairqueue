// How long it takes a customer to get to the shop, by car (with the traffic right now) and on
// foot, from Google's Routes API. Nothing about where they are is stored or logged: the place
// arrives rounded to about 100 metres, goes to Google without any name or account, and is gone
// once the answer is sent.
//
// Google gives 5,000 drives with traffic and 10,000 walks free each month; past the limit below
// the times are worked out from the distance instead, so this never costs anything. The same
// happens whenever Google does not answer. The project needs the Routes API switched on; there is
// no key, the functions use their own Google account.
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions/v2';
import { applicationDefault } from 'firebase-admin/app';
import { FieldValue } from 'firebase-admin/firestore';
import { CORS, isShopId, main, realAccount } from './databases.js';
import { isPlace, roughly, roundPlace } from './queue/travel.js';

const EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';
// Local testing only: a stand-in on this computer. Without one, the emulator never asks Google.
const ROUTES = EMULATOR ? process.env.ROUTES_URL : 'https://routes.googleapis.com/directions/v2:computeRoutes';
const MONTH_CAP = 4500;      // journeys asked of Google each month, all shops together
const EACH_HOUR = 12;        // and by one customer in an hour
const TOO_FAR = 300_000;     // metres in a straight line: not worth asking about

const asked = new Map(); // customer -> times of their last asks, in this copy of the function only
function tooMany(uid, now) {
  if (asked.size > 5000) asked.clear();
  const last = (asked.get(uid) ?? []).filter((t) => now - t < 3_600_000);
  if (last.length >= EACH_HOUR) return true;
  asked.set(uid, [...last, now]);
  return false;
}
// Counts one journey for the whole of ChairQueue this month. Holds a number and nothing else.
async function withinCap(now) {
  const ref = main().doc(`travelMonths/${new Date(now).toISOString().slice(0, 7)}`);
  if (((await ref.get()).get('n') ?? 0) >= MONTH_CAP) return false;
  await ref.set({ n: FieldValue.increment(1) }, { merge: true });
  return true;
}
const point = ([latitude, longitude]) => ({ location: { latLng: { latitude, longitude } } });
async function leg(token, from, to, mode) {
  const res = await fetch(ROUTES, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters' },
    body: JSON.stringify({ origin: point(from), destination: point(to), travelMode: mode, ...(mode === 'DRIVE' ? { routingPreference: 'TRAFFIC_AWARE' } : {}) }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`routes answered ${res.status}`);
  const r = (await res.json()).routes?.[0], s = parseFloat(r?.duration);
  if (!Number.isFinite(s)) throw new Error('no route');
  return { mins: Math.max(1, Math.ceil(s / 60)), m: Math.round(Number(r.distanceMeters) || 0) };
}

export const travelTime = onCall({ region: 'europe-west2', cors: CORS, maxInstances: 3, timeoutSeconds: 30 }, async (request) => {
  if (!realAccount(request)) throw new HttpsError('unauthenticated', 'Sign in first.');
  const { shop, from, to } = request.data ?? {};
  if (!isShopId(shop) || !isPlace(from)) throw new HttpsError('invalid-argument', 'Which shop, and from where?');
  const now = Date.now();
  if (tooMany(request.auth.uid, now)) throw new HttpsError('resource-exhausted', 'Please try again later.');
  const doc = await main().doc(`shops/${shop}`).get();
  if (!doc.exists) throw new HttpsError('invalid-argument', 'Which shop?');
  // The shop's own place on the map; the first shop's is written into the site instead.
  const set = [doc.get('lat'), doc.get('lng')];
  const at = isPlace(set) ? set : isPlace(to) ? to : null;
  if (!at) throw new HttpsError('failed-precondition', 'This shop is not on the map yet.');
  const start = from.map(roundPlace);
  const rough = roughly(start, at);
  if (!ROUTES || rough.car.m > TOO_FAR) return rough;
  try {
    if (!(await withinCap(now))) return rough;
    const token = EMULATOR ? 'test' : (await applicationDefault().getAccessToken()).access_token;
    const [car, walk] = await Promise.all([leg(token, start, at, 'DRIVE'), leg(token, start, at, 'WALK')]);
    return { car, walk, about: false };
  } catch (e) {
    logger.warn('travel time worked out from the distance', { why: String(e?.message ?? e).slice(0, 120) });
    return rough;
  }
});
