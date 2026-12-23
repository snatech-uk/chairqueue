// Turn alerts: messages to a customer's phone about their place in the queue, even while the
// phone is locked. A customer turns them on from their ticket; the phone's browser gives us an
// address for it (stored in /boards/{shop}/alerts/{their account}), and these functions send
// the messages: about N minutes to go (N is the customer's own choice, 20 if none), about 10 minutes to go, "you're next", "it's your
// turn", a much longer wait, and a reminder before an online place lapses. Which message is due
// is worked out by functions/queue/alerts.js, the same code the website uses (src/lib/alerts.ts).
//
// The address is deleted as soon as the ticket is over, and never kept past the day.
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import https from 'node:https';
import webpush from 'web-push';
import { cleanBoard, londonDay } from './queue/board.js';
import { planAlert, liveState, liveMoved } from './queue/alerts.js';

// Made when first used: index.js sets the app up after this file has been loaded.
let store = null;
const db = () => (store ??= getFirestore());
const VAPID_PRIVATE = defineSecret('VAPID_PRIVATE');
// The public half of the key pair; the website has the same one (src/lib/push.ts).
const VAPID_PUBLIC = 'BHVJyNo9txQvWLLndDpE2JVdAhMXHH5WGuuEw3KU0d_i8Xkg8nSiOw8LgUXAMiQe8V9a3C2j3LHQRO9Z9YHcF5U';
const EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';

// Only the phone makers' own message services are ever contacted, never any other address.
// (Local testing may use a stand-in on this computer.)
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export function pushAllowed(endpoint) {
  try {
    const u = new URL(endpoint);
    if (u.protocol === 'https:' && PUSH_HOSTS.test(u.hostname)) return true;
    return EMULATOR && u.protocol === 'https:' && u.hostname === '127.0.0.1';
  } catch { return false; }
}
const pagePath = (p) => (typeof p === 'string' && /^\/[\w\-/.]{0,150}$/.test(p) ? p : '/');

// ---------- the phone app ----------
// The app's own messages go through Firebase Cloud Messaging, which passes them to Apple or Google.
async function toApp(message) {
  // Local testing only: a stand-in on this computer takes the message instead.
  if (EMULATOR) { if (process.env.FCM_URL) await fetch(process.env.FCM_URL, { method: 'POST', body: JSON.stringify(message) }); return; }
  await getMessaging().send(message);
}
// The app was removed, or its address has expired.
const goneFromPhone = (e) => /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(String(e.code ?? ''));
const forgetPhone = (ref, a) => (a.endpoint ? ref.update({ fcm: FieldValue.delete(), live: FieldValue.delete() }) : ref.delete());
async function sendApp(ref, a, alert) {
  try {
    await toApp({
      token: a.fcm,
      notification: { title: alert.title, body: alert.body },
      data: { url: pagePath(a.page), stage: alert.stage },
      android: { priority: 'high', ttl: 900_000, notification: { channelId: 'turn', tag: 'cq-turn', defaultSound: true, defaultVibrateTimings: true } },
      apns: {
        headers: { 'apns-priority': '10', 'apns-collapse-id': 'cq-turn', 'apns-expiration': String(Math.floor(Date.now() / 1000) + 900) },
        payload: { aps: { sound: 'default', 'interruption-level': 'time-sensitive', 'thread-id': 'cq-turn' } },
      },
    });
  } catch (e) {
    if (goneFromPhone(e)) await forgetPhone(ref, a);
    else logger.warn('app alert not sent', { stage: alert.stage, code: String(e.code ?? e.message ?? e).slice(0, 120) });
  }
}
// The queue place on an iPhone's lock screen: `state` is what it shows now, or null to end it.
async function sendLive(a, state) {
  const now = Math.floor(Date.now() / 1000);
  try {
    await toApp({
      token: a.fcm,
      apns: {
        liveActivityToken: a.live,
        headers: { 'apns-priority': !state || state.stage !== 'waiting' ? '10' : '5' },
        payload: { aps: state
          ? { timestamp: now, event: 'update', 'content-state': state, 'stale-date': now + 1800 }
          : { timestamp: now, event: 'end', 'dismissal-date': now } },
      },
    });
  } catch (e) { logger.warn('lock screen not updated', { code: String(e.code ?? e.message ?? e).slice(0, 120) }); }
}
const wasLive = (ls) => { try { return ls ? JSON.parse(ls) : null; } catch { return null; } };

async function send(ref, a, alert) {
  if (a.fcm) await sendApp(ref, a, alert);
  if (a.endpoint) await sendWeb(ref, a, alert);
}
async function sendWeb(ref, a, alert) {
  if (!pushAllowed(a.endpoint)) { await ref.delete(); return; }
  try {
    await webpush.sendNotification(
      { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
      JSON.stringify({ title: alert.title, body: alert.body, stage: alert.stage, url: pagePath(a.page), tag: 'cq-turn' }),
      {
        vapidDetails: { subject: 'https://snatech.co.uk', publicKey: VAPID_PUBLIC, privateKey: VAPID_PRIVATE.value() }, TTL: 900, urgency: 'high', timeout: 8000,
        // Local testing only: the stand-in message service on this computer has a home-made certificate.
        ...(EMULATOR ? { agent: new https.Agent({ rejectUnauthorized: false }) } : {}),
      },
    );
  } catch (e) {
    // The phone has turned alerts off or the address has expired: forget it.
    if (e.statusCode === 404 || e.statusCode === 410) await ref.delete();
    else logger.warn('turn alert not sent', { stage: alert.stage, status: e.statusCode ?? String(e.message ?? e).slice(0, 120) });
  }
}

// Checks every phone waiting for alerts at one shop, and sends what is due.
async function alertShop(shop, boardData) {
  const alerts = await db().collection('boards').doc(shop).collection('alerts').get();
  if (alerts.empty) return;
  const now = Date.now();
  const today = londonDay(now);
  const raw = boardData === undefined ? (await db().collection('boards').doc(shop).get()).data() : boardData;
  const board = raw ? cleanBoard(raw) : null;
  for (const d of alerts.docs) {
    // The ticket is over (finished, left, lapsed) or is from another day: delete the address.
    if (!board || board.day !== today || d.get('day') !== today || !board.t[d.id]) {
      if (d.get('live')) await sendLive(d.data(), null);
      await d.ref.delete();
      continue;
    }
    // Claim the alert first, so two checks running at once can never send it twice.
    const due = await db().runTransaction(async (tx) => {
      const cur = await tx.get(d.ref);
      if (!cur.exists) return null;
      const a = cur.data();
      const plan = planAlert(board, d.id, now, a.sent, typeof a.name === 'string' ? a.name.slice(0, 60) : '', a.lead);
      const place = a.live && a.fcm ? liveState(board, d.id, now) : null;
      const live = place && liveMoved(wasLive(a.ls), place) ? place : null;
      const patch = {};
      if (JSON.stringify(plan.sent) !== JSON.stringify(a.sent ?? [])) patch.sent = plan.sent;
      if (live) patch.ls = JSON.stringify(live);
      if (Object.keys(patch).length) tx.update(d.ref, patch);
      return { a, alert: plan.send, live };
    });
    if (due?.live) await sendLive(due.a, due.live);
    if (due?.alert) await send(d.ref, due.a, due.alert);
  }
}

// Straight away when anything changes in a shop's queue (a call, a finish, a break)...
export const turnAlerts = onDocumentWritten(
  { document: 'boards/{shop}', region: 'europe-west2', secrets: [VAPID_PRIVATE], maxInstances: 5, retry: false },
  async (event) => {
    // Only shops can have a board (the database rules see to that), so every board is a shop.
    await alertShop(event.params.shop, event.data?.after?.exists ? event.data.after.data() : null);
  },
);

// ...and every minute, because the time left also runs down while nothing changes.
export const turnAlertsTick = onSchedule(
  { schedule: 'every 1 minutes', region: 'europe-west2', timeZone: 'Europe/London', secrets: [VAPID_PRIVATE], maxInstances: 1, retryCount: 0 },
  async () => {
    // Every shop with a queue, including the ones the super admin has added since.
    const boards = await db().collection('boards').listDocuments();
    for (const b of boards) await alertShop(b.id, undefined);
  },
);

