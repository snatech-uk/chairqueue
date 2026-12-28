// Shop owners and their databases: adding one, giving its owner their login, and keeping the note
// of which owner each staff login works for.
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions/v2';
import { getApp } from 'firebase-admin/app';
import { readFileSync } from 'node:fs';
import { allBiz, bizOf, CORS, isBizId, main, ownerDb, realAccount, REGION } from './databases.js';

const EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';
const stop = (code, message) => new HttpsError(code, message);
async function superOnly(request) {
  const owner = realAccount(request) ? (await main().doc('site/owner').get()).get('uid') : null;
  if (!owner || owner !== request.auth.uid) throw stop('permission-denied', 'Only the super admin can do this.');
}

// ---------- a new shop owner's database ----------
const project = () => process.env.GCLOUD_PROJECT;
async function google(method, url, body, fine = []) {
  const { access_token: token } = await getApp().options.credential.getAccessToken();
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60_000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !fine.includes(r.status)) throw new Error(`${method} ${new URL(url).pathname}: ${r.status} ${String(j.error?.message ?? '').slice(0, 200)}`);
  return { status: r.status, ...j };
}
const FS = 'https://firestore.googleapis.com/v1', RULES = 'https://firebaserules.googleapis.com/v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Makes the database in London, locked against deletion, with the owner rules and a weekly backup
// kept for 14 weeks. Every step can be repeated, so a try that stopped half way carries on.
async function makeDatabase(biz) {
  const base = `${FS}/projects/${project()}/databases`;
  const made = await google('POST', `${base}?databaseId=${biz}`, { type: 'FIRESTORE_NATIVE', locationId: REGION, deleteProtectionState: 'DELETE_PROTECTION_ENABLED' }, [409]);
  for (let op = made; made.status !== 409 && !op.done;) { await sleep(3000); op = await google('GET', `${FS}/${made.name}`); if (op.error) throw new Error(op.error.message); }
  // The rules are in place before the database holds anything.
  const content = readFileSync(new URL('./rules/owner.rules', import.meta.url), 'utf8');
  const info = await google('GET', `https://cloudresourcemanager.googleapis.com/v1/projects/${project()}`);
  const set = await google('POST', `${RULES}/projects/${project()}/rulesets`, { source: { files: [{ name: 'rules/owner.rules', content }] }, attachment_point: `firestore.googleapis.com/projects/${info.projectNumber}/databases/${biz}` });
  const name = `projects/${project()}/releases/cloud.firestore/${biz}`;
  const had = await google('PATCH', `${RULES}/${name}`, { release: { name, rulesetName: set.name } }, [404]);
  if (had.status === 404) await google('POST', `${RULES}/projects/${project()}/releases`, { name, rulesetName: set.name });
  const kept = await google('GET', `${base}/${biz}/backupSchedules`);
  if (!kept.backupSchedules?.length) await google('POST', `${base}/${biz}/backupSchedules`, { retention: `${14 * 7 * 86_400}s`, weeklyRecurrence: { day: 'SUNDAY' } });
}
export const addBusiness = onCall({ region: REGION, cors: CORS, timeoutSeconds: 300, maxInstances: 1, concurrency: 1, serviceAccount: 'owner-maker@' }, async (request) => {
  await superOnly(request);
  const id = request.data?.id, name = String(request.data?.name ?? '').trim().slice(0, 60);
  const prices = request.data?.prices === 'shared' ? 'shared' : 'shop';
  if (!isBizId(id) || !name) throw stop('invalid-argument', 'A business needs a name and an id.');
  const listed = main().doc(`businesses/${id}`);
  if ((await listed.get()).exists) throw stop('already-exists', 'There is already a business with that id.');
  try {
    if (!EMULATOR) await makeDatabase(id); // the emulator makes a database when it is first used
    const now = Date.now(), record = { name, prices, createdAt: now, updatedAt: now };
    await ownerDb(id).doc('site/owner').set({ uid: request.auth.uid });
    await ownerDb(id).doc(`businesses/${id}`).set(record);
    await listed.set(record); // last: once it is on the list, everything about it is ready
  } catch (e) {
    logger.error('business not added', { id, why: String(e?.message ?? e).slice(0, 300) });
    throw stop('unavailable', 'The database is not ready yet. Try again.');
  }
  logger.info('business added', { id });
  return { ok: true };
});

// ---------- the shop owner's own login ----------
// The person who signed the partner agreement becomes the shop owner, once the super admin has
// countersigned it. No browser can make one: the owners' rules refuse the role 'admin'.
export const makeOwner = onCall({ region: REGION, cors: CORS, maxInstances: 2 }, async (request) => {
  await superOnly(request);
  const id = String(request.data?.agreement ?? '');
  if (!/^[\w-]{1,64}$/.test(id)) throw stop('invalid-argument', 'Which agreement?');
  const a = (await main().doc(`agreements/${id}`).get()).data();
  if (a?.status !== 'active' || !a.signed?.uid) throw stop('permission-denied', 'The agreement must be signed by both first.');
  const uid = a.signed.uid, biz = await bizOf(a.shop);
  if (!biz) throw stop('failed-precondition', 'That shop has no business.');
  await freeFor(uid, biz);
  const staff = { email: String(a.signed.email ?? '').slice(0, 120), name: String(a.signed.name ?? '').trim().slice(0, 30), shop: a.shop, b: '', role: 'admin', at: Date.now(), agreement: id };
  await ownerDb(biz).doc(`staff/${uid}`).set(staff);
  await main().doc(`logins/${uid}`).set({ biz, shop: a.shop, role: 'admin' });
  return staff;
});

// ---------- which owner a login works for ----------
// A login works for one shop owner only: refuses one that another owner's staff list still has.
async function freeFor(uid, biz) {
  const had = (await main().doc(`logins/${uid}`).get()).get('biz');
  if (had && had !== biz && isBizId(had) && (await ownerDb(had).doc(`staff/${uid}`).get()).exists) throw stop('already-exists', 'That login already works for another shop owner.');
}
// Copies nothing from the caller: the note is made from the owner's own staff list, whose rules
// decide who may change it.
export const syncLogin = onCall({ region: REGION, cors: CORS, maxInstances: 5 }, async (request) => {
  if (!realAccount(request)) throw stop('unauthenticated', 'Sign in first.');
  const { biz, uid } = request.data ?? {};
  if (!isBizId(biz) || typeof uid !== 'string' || !/^[\w-]{1,128}$/.test(uid)) throw stop('invalid-argument', 'Which login?');
  if (!(await main().doc(`businesses/${biz}`).get()).exists) throw stop('invalid-argument', 'Which business?');
  const s = await ownerDb(biz).doc(`staff/${uid}`).get(), note = main().doc(`logins/${uid}`);
  if (s.exists) {
    await freeFor(uid, biz);
    await note.set({ biz, shop: String(s.get('shop')), role: String(s.get('role')) });
  } else if ((await note.get()).get('biz') === biz) await note.delete();
  return { ok: true };
});
// Every hour: puts right any note that was missed (a phone that lost its connection half way).
export const tidyLogins = onSchedule({ schedule: 'every 60 minutes', region: REGION, timeZone: 'Europe/London', maxInstances: 1, retryCount: 0 }, async () => {
  const notes = new Map((await main().collection('logins').get()).docs.map((d) => [d.id, d.data()]));
  for (const biz of await allBiz()) {
    let staff;
    try { staff = (await ownerDb(biz).collection('staff').get()).docs; }
    catch (e) { logger.warn('staff not read', { biz, why: String(e?.message ?? e).slice(0, 200) }); continue; } // its notes stay as they are
    const here = new Set(staff.map((d) => d.id));
    for (const d of staff) {
      const n = notes.get(d.id);
      if (n && n.biz !== biz) continue; // the owner they were first noted under keeps them
      const next = { biz, shop: String(d.get('shop')), role: String(d.get('role')) };
      if (!n || n.shop !== next.shop || n.role !== next.role) { await main().doc(`logins/${d.id}`).set(next); notes.set(d.id, next); }
    }
    for (const [uid, n] of notes) if (n.biz === biz && !here.has(uid)) await main().doc(`logins/${uid}`).delete();
  }
});
