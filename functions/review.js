// The demo shop Apple's and Google's app reviewers use (made by scripts/app/review-demo.mjs). They
// can look at any hour of any day, so its queue is kept open here with a few made-up walk-ins.
// It does nothing unless that shop exists, and never touches another shop. No real people are in it.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { londonDay } from './queue/board.js';

export const REVIEW_SHOP = 'app-review';
export function reviewBoard(now) {
  const min = 60_000;
  const walkIn = (n, ago) => ({ n, s: 'here', at: now - ago * min, arr: now - ago * min, src: 'desk', eta: 0 });
  return {
    v: 2, day: londonDay(now), online: true, seq: 3, avg: 20, mode: 'auto', note: 'Demo shop for app review', done: 0, updatedAt: now, call: null, obs: { m: 0, k: 0 },
    staff: { b1: { name: 'Alex', chair: 1, on: true, brk: false, done: 0 }, b2: { name: 'Sam', chair: 2, on: true, brk: false, done: 0 } },
    t: { r1: { ...walkIn(1, 20), s: 'chair', b: 'b1', ct: now - 5 * min }, r2: walkIn(2, 12), r3: walkIn(3, 6) },
  };
}
export const reviewQueue = onSchedule({ schedule: 'every 15 minutes', region: 'europe-west2', timeZone: 'Europe/London', maxInstances: 1, retryCount: 0 }, async () => {
  const db = getFirestore(), now = Date.now();
  if (!(await db.doc(`shops/${REVIEW_SHOP}`).get()).exists) return;
  const ref = db.doc(`boards/${REVIEW_SHOP}`);
  if ((await ref.get()).get('day') !== londonDay(now)) await ref.set(reviewBoard(now));
});
