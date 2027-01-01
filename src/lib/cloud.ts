// The Firebase side of the queue: sign-in, live updates and safe saves. Loaded only where it
// is needed: staff pages, the shop TV, and a customer's page once they hold a ticket.
import { initializeApp, getApps, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword, initializeAuth, inMemoryPersistence, updatePassword, GoogleAuthProvider, signInWithPopup, signInWithCredential, sendPasswordResetEmail, sendEmailVerification, deleteUser, updateProfile, OAuthProvider, EmailAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, indexedDBLocalPersistence, browserLocalPersistence } from 'firebase/auth';
import { getFirestore, arrayUnion, connectFirestoreEmulator, doc, collection, onSnapshot, runTransaction, setDoc, deleteDoc, deleteField, getDoc, getDocs, query, where, orderBy, limit, updateDoc, serverTimestamp, type Firestore } from 'firebase/firestore';
import { cleanBoard, londonDay, openToday, QueueError, type Board } from './board';
import { APP } from './app';
import { cleanRules, cleanSale, type PayRules, type Sale } from './sales';
import { useEmulator, emulatorPorts, write } from './store';
import { bizOf, businessIds, shopReady, shopsFor } from './shops';

const cfg = {
  apiKey: import.meta.env.PUBLIC_FB_API_KEY, authDomain: import.meta.env.PUBLIC_FB_AUTH_DOMAIN,
  projectId: import.meta.env.PUBLIC_FB_PROJECT_ID, appId: import.meta.env.PUBLIC_FB_APP_ID,
};
let ready: { auth: ReturnType<typeof getAuth>; db: ReturnType<typeof getFirestore> } | null = null;
function fb() {
  if (ready) return ready;
  if (!cfg.apiKey || !cfg.projectId) throw new Error('not-configured');
  const app = getApps()[0] ?? initializeApp(cfg);
  // In the app, sign-in is kept in the phone's own storage; the website's helper window for it does
  // not exist there (waiting for it would hang on iPhone).
  const auth = APP ? initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] }) : getAuth(app);
  const db = getFirestore(app);
  if (useEmulator()) {
    connectAuthEmulator(auth, `http://127.0.0.1:${emulatorPorts().auth}`, { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', emulatorPorts().fs);
    // Local testing only (the emulator, never the real site): stands in for Google's own sign-in window.
    (window as unknown as Record<string, unknown>).__hbGoogle = (email: string, name = '') =>
      signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify({ sub: `g-${email}`, email, email_verified: true, name })));
  }
  ready = { auth, db };
  return ready;
}
// ---------- whose database ----------
// ChairQueue's main database (fb().db) holds what belongs to ChairQueue itself: the super admin,
// the list of shop owners and their shops, agreements, and each customer's own account. Every shop
// owner (business) then has a database of their own with everything inside their shops: team,
// queues, takings, prices, and a copy of the details of the customers who use those shops.
const owners = new Map<string, Firestore>();
function ownerDb(biz: string): Firestore {
  const had = owners.get(biz);
  if (had) return had;
  fb();
  const db = getFirestore(getApps()[0], biz);
  // Tests only: a browser allows six connections to one address, and each database holds two open.
  // The real service has no such limit, so on the emulator every database gets an address of its own.
  if (useEmulator()) connectFirestoreEmulator(db, `${biz}.localhost`, emulatorPorts().fs);
  owners.set(biz, db);
  return db;
}
// The database of the owner a shop belongs to.
async function at(shop: string): Promise<Firestore> {
  await shopReady(shop);
  return ownerDb(bizOf(shop));
}
// Watches something at a shop, from the moment its database is known until told to stop.
function watchAt(shop: string, start: (db: Firestore) => () => void, onError?: () => void): () => void {
  let stop = () => {}, over = false;
  at(shop).then((db) => { if (!over) stop = start(db); }, () => onError?.());
  return () => { over = true; stop(); };
}
// ChairQueue's server functions.
async function ask<T>(name: string, data: Record<string, unknown>, timeout = 60_000): Promise<T> {
  fb();
  const { getFunctions, connectFunctionsEmulator, httpsCallable } = await import('firebase/functions');
  const fns = getFunctions(getApps()[0], 'europe-west2');
  if (useEmulator()) connectFunctionsEmulator(fns, '127.0.0.1', emulatorPorts().fn);
  return (await httpsCallable<Record<string, unknown>, T>(fns, name, { timeout })(data)).data;
}
// Tells the server a queue has moved, so it can send turn alerts straight away (it also looks by
// itself every minute). `uid` is the customer whose loyalty card changed, if one did.
const moved = (shop: string, uid?: string) => { ask('queueMoved', { shop, ...(uid ? { uid } : {}) }).catch(() => { /* the server looks every minute anyway */ }); };
export const denied = (e: unknown) => String((e as { code?: string }).code ?? '').includes('permission');

// ---------- staff sign-in (real email accounts only; visitors' anonymous sign-ins never count) ----------
export const onStaff = (cb: (email: string | null) => void) => onAuthStateChanged(fb().auth, (u) => cb(u && !u.isAnonymous ? u.email ?? 'staff' : null));
export const staffSignIn = (email: string, password: string) => signInWithEmailAndPassword(fb().auth, email, password);
export const staffSignOut = () => signOut(fb().auth);

// ---------- live updates ----------
// Calls back at once and again on every change. `live` is false while the connection is down.
export function watchBoard(shop: string, cb: (b: Board | null, live: boolean) => void, onError?: () => void): () => void {
  return watchAt(shop, (db) => onSnapshot(doc(db, 'boards', shop), { includeMetadataChanges: true },
    (snap) => cb(snap.exists() ? cleanBoard(snap.data()) : null, !snap.metadata.fromCache),
    () => onError?.()), onError);
}
export type Names = Record<string, { name: string; at: number; want: string }>;
export function watchNames(shop: string, cb: (names: Names) => void, onError?: () => void): () => void {
  return watchAt(shop, (db) => onSnapshot(collection(db, 'boards', shop, 'names'), (snap) => {
    const m: Names = {};
    snap.forEach((d) => { m[d.id] = { name: String(d.data().name ?? ''), at: Number(d.data().at ?? 0), want: String(d.data().want ?? '').slice(0, 80) }; });
    cb(m);
  }, () => onError?.()), onError);
}
// `want` is the haircut the customer picked on the try-on page, shown to the barber with the name.
export const setName = async (shop: string, id: string, name: string, want = '') => setDoc(doc(await at(shop), 'boards', shop, 'names', id), { name: name.slice(0, 24), at: Date.now(), ...(want ? { want: want.slice(0, 80) } : {}) });
export const dropName = async (shop: string, id: string) => deleteDoc(doc(await at(shop), 'boards', shop, 'names', id));

// Turn alerts: this phone's alert address, filed under the customer's own account at the shop
// where they hold a ticket. The server deletes it when the ticket is over.
// A browser gives `endpoint` and two keys; the app gives `fcm` (and on iPhone `live`, for the lock screen).
export type AlertAddress = ({ endpoint: string; p256dh: string; auth: string } | { fcm: string; live?: string }) & { day: string; at: number; name: string; page: string; lead?: number; by?: 'car' | 'walk'; car?: number; foot?: number; far?: number; card?: true };
const myAlert = async (shop: string) => {
  const { auth } = fb();
  await auth.authStateReady();
  if (!auth.currentUser) throw Object.assign(new Error('sign in first'), { code: 'signin' });
  return doc(await at(shop), 'boards', shop, 'alerts', auth.currentUser.uid);
};
export const saveAlert = async (shop: string, a: AlertAddress) => { await setDoc(await myAlert(shop), a, { merge: true }); moved(shop); };
// Changes how many minutes before their turn the customer wants the first alert.
export const setAlertLead = async (shop: string, lead: number) => setDoc(await myAlert(shop), { lead }, { merge: true });
// The iPhone gave (or changed) the address of the queue place on its lock screen.
export const setAlertLive = async (shop: string, live: string) => updateDoc(await myAlert(shop), { live });
// The customer's journey to the shop: how far, the minutes by car and on foot, and which they picked, so
// the messages can say so and when to set off. Never where they are. Null takes it away again.
export const setAlertTrip = async (shop: string, t: { by: 'car' | 'walk'; car: number; foot: number; far: number } | null) => { await updateDoc(await myAlert(shop), t ? { by: t.by, car: t.car, foot: t.foot, far: t.far } : { by: deleteField(), car: deleteField(), foot: deleteField(), far: deleteField() }); moved(shop); };
// How long the journey takes. The place is used for this one answer and not kept (functions/travel.js).
export const travelTime = (shop: string, from: [number, number], to: [number, number] | null) => ask<import('./travel').Travel>('travelTime', { shop, from, ...(to ? { to } : {}) }, 20_000);
export const dropAlert = async (shop: string) => deleteDoc(await myAlert(shop));

// ---------- saving ----------
// A staff change: read the latest queue, apply the change, save, all in one step, so two
// barbers tapping at the same moment can never overwrite each other.
export async function actStaff(shop: string, fn: (b: Board, now: number) => Board): Promise<Board> {
  const db = await at(shop);
  const ref = doc(db, 'boards', shop);
  const board = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    const next = fn(openToday(snap.exists() ? cleanBoard(snap.data()) : null, now), now);
    tx.set(ref, next);
    return next;
  });
  moved(shop);
  return board;
}

// A customer change. The customer is signed in to their own account, and the database rules
// let that account touch only the one ticket filed under it. Only the changed fields are sent.
export async function actCustomer(shop: string, fn: (b: Board, id: string, now: number) => Board): Promise<{ board: Board; id: string }> {
  const { auth } = fb();
  await auth.authStateReady();
  if (!auth.currentUser) throw Object.assign(new Error('sign in first'), { code: 'signin' });
  const id = auth.currentUser!.uid;
  const db = await at(shop);
  await customerOf(shop);
  const ref = doc(db, 'boards', shop);
  const once = () => runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    const cur = snap.exists() ? cleanBoard(snap.data()) : null;
    if (!cur || cur.day !== londonDay(now)) throw new QueueError('closed');
    const next = fn(cur, id, now);
    if (next === cur) return cur;
    const patch: Record<string, unknown> = { updatedAt: next.updatedAt };
    if (next.seq !== cur.seq) patch.seq = next.seq;
    const a = cur.t[id] as Record<string, unknown> | undefined;
    const z = next.t[id] as Record<string, unknown> | undefined;
    if (!z) patch[`t.${id}`] = deleteField();
    else if (!a) patch[`t.${id}`] = z;
    else for (const key of new Set([...Object.keys(a), ...Object.keys(z)])) if (a[key] !== z[key]) patch[`t.${id}.${key}`] = key in z ? z[key] : deleteField();
    tx.update(ref, patch);
    return next;
  });
  // When two customers act in the same second, the database rules can refuse the slower one
  // (its ticket number is already taken) instead of asking it to try again. Everything the
  // rules check has already been checked above, so a refusal here means "someone got in
  // first": read the queue again and retry, a few times, a moment apart.
  for (let attempt = 0; ; attempt++) {
    try {
      const board = await once();
      moved(shop);
      return { board, id };
    } catch (e) {
      if (!denied(e) || attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 150 + Math.random() * 300 * (attempt + 1)));
    }
  }
}

// ---------- money: sales and the barbers' percentages ----------
// Finishing a cut and writing down the sale happen together, so a chair is never freed
// without its sale being saved, and a sale is never saved twice.
// `member` records that this customer has now had their first-visit member discount here.
// `loyal` is the customer in the chair, when they joined with their account: if they hold this
// shop's loyalty card, the visit goes on their history and earns a stamp (or, with `need`
// stamps and a free cut given, uses them up). `need` is the shop's number of stamps.
export async function finishSale(shop: string, make: (b: Board, now: number) => { board: Board; sale: Omit<Sale, 'id'> }, member?: { uid: string; pct: number }, loyal?: { uid: string; need: number }): Promise<{ board: Board; sale: Sale; card: LoyaltyCard | null }> {
  const { auth } = fb();
  const db = await at(shop);
  const ref = doc(db, 'boards', shop);
  const saleRef = doc(collection(db, 'boards', shop, 'sales'));
  const done = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const memberRef = member ? doc(db, 'boards', shop, 'members', member.uid) : null;
    const had = memberRef ? (await tx.get(memberRef)).exists() : false;
    const cardRef = loyal && loyal.need > 0 ? doc(db, 'boards', shop, 'loyalty', loyal.uid) : null;
    const cardSnap = cardRef ? await tx.get(cardRef) : null;
    const now = Date.now();
    const made = make(openToday(snap.exists() ? cleanBoard(snap.data()) : null, now), now);
    if (memberRef && !had) tx.set(memberRef, { at: now, pct: member!.pct });
    const by = auth.currentUser!.uid;
    const sale = { ...made.sale, by };
    tx.set(ref, made.board);
    tx.set(saleRef, { ...sale, ts: serverTimestamp() }); // the server's own time, used for the ten-minute correction window
    let card: LoyaltyCard | null = null;
    if (cardRef && cardSnap?.exists()) {
      const c = cardOf(cardSnap.data());
      // A free cut only when the card is full; otherwise the visit earns a stamp as usual.
      const free = sale.free === true && c.stamps >= loyal!.need;
      card = free ? { ...c, stamps: c.stamps - loyal!.need, free: c.free + 1, visits: c.visits + 1, last: Math.max(now, c.last) }
        : { ...c, stamps: c.stamps + 1, visits: c.visits + 1, last: Math.max(now, c.last) };
      tx.update(cardRef, { stamps: card.stamps, visits: card.visits, free: card.free, last: card.last, lv: saleRef.id });
      tx.set(doc(db, 'boards', shop, 'loyalty', loyal!.uid, 'visits', saleRef.id), { at: now, day: sale.day, svc: sale.svc, bn: sale.bn.slice(0, 30), free, by });
    }
    return { board: made.board, sale: { ...sale, id: saleRef.id }, card };
  });
  moved(shop, done.card ? loyal!.uid : undefined);
  return done;
}

// ---------- loyalty card and visit history ----------
// One card per customer per shop: `stamps` paid haircuts since the last free one, `visits` in
// all, `free` haircuts given, `at` when they joined and `last` their latest visit (ms).
export type LoyaltyCard = { at: number; stamps: number; visits: number; free: number; last: number };
// One visit: when, what they had, which barber, and whether it was a free one from the card.
export type Visit = { id: string; at: number; day: string; svc: string; bn: string; free: boolean };
const whole = (x: unknown) => Math.max(0, Math.round(Number(x)) || 0);
const cardOf = (d: Record<string, unknown>): LoyaltyCard => ({ at: whole(d.at), stamps: whole(d.stamps), visits: whole(d.visits), free: whole(d.free), last: whole(d.last) });
const visitOf = (id: string, d: Record<string, unknown>): Visit => ({ id, at: whole(d.at), day: String(d.day ?? '').slice(0, 10), svc: String(d.svc ?? '').slice(0, 80), bn: String(d.bn ?? '').slice(0, 30), free: d.free === true });
// A customer's card at a shop, or null if they have not joined. The customer can read their own;
// the shop's staff can read the card of a customer in their queue.
export async function loadCard(shop: string, uid: string): Promise<LoyaltyCard | null> {
  const s = await getDoc(doc(await at(shop), 'boards', shop, 'loyalty', uid));
  return s.exists() ? cardOf(s.data()) : null;
}
// The customer's visits at a shop, newest first.
export async function loadVisits(shop: string, uid: string, max = 50): Promise<Visit[]> {
  const snap = await getDocs(query(collection(await at(shop), 'boards', shop, 'loyalty', uid, 'visits'), orderBy('at', 'desc'), limit(max)));
  return snap.docs.map((d) => visitOf(d.id, d.data()));
}
// The signed-in customer joins a shop's loyalty card scheme. Their details must be saved first.
export async function joinLoyalty(shop: string): Promise<LoyaltyCard> {
  const { auth } = fb();
  const db = await at(shop);
  await customerOf(shop);
  const now = Date.now();
  const card: LoyaltyCard = { at: now, stamps: 0, visits: 0, free: 0, last: now };
  await setDoc(doc(db, 'boards', shop, 'loyalty', auth.currentUser!.uid), { ...card, lv: '' }); // lv: the latest visit's record
  await savePhoneKey(shop).catch(() => { /* tried again when they next open their account */ });
  return card;
}

// ---- finding a card by mobile number (for walk-ins the desk added by hand) ----
// A mobile number written one way only: no spaces, and 07… rather than +44 7….
export const phoneKey = (mobile: string) => cleanMobile(mobile).replace(/^\+44/, '0').replace(/^0044/, '0');
const phoneRef = async (shop: string, mobile: string) => doc(await at(shop), 'boards', shop, 'loyaltyPhones', phoneKey(mobile));
// The card holder files their card under the mobile number on their details. Does nothing if
// it is already filed (the database refuses a second record under the same number).
export async function savePhoneKey(shop: string, mobile?: string): Promise<void> {
  const { auth } = fb();
  const m = mobile ?? (await loadProfile())?.mobile ?? '';
  if (!validMobile(m)) return;
  const ref = await phoneRef(shop, m);
  const had = await getDoc(ref).then((x) => x.exists(), () => false);
  if (!had) await setDoc(ref, { uid: auth.currentUser!.uid, at: Date.now() });
}
export const dropPhoneKey = async (shop: string, mobile: string): Promise<void> => { if (validMobile(mobile)) await deleteDoc(await phoneRef(shop, mobile)).catch(() => { /* not filed */ }); };
// Staff: the loyalty card held under a mobile number at this shop, with the holder's first name.
export async function findCardByMobile(shop: string, mobile: string): Promise<{ uid: string; name: string; card: LoyaltyCard; visits: Visit[] } | null> {
  if (!validMobile(mobile)) return null;
  const key = await getDoc(await phoneRef(shop, mobile));
  const uid = key.exists() ? String(key.data().uid ?? '') : '';
  if (!uid) return null;
  const card = await loadCard(shop, uid);
  if (!card) return null;
  const who = await customerContact(shop, uid).catch(() => null);
  return { uid, name: who?.name ?? '', card, visits: await loadVisits(shop, uid, 3).catch(() => []) };
}

// Removes a customer's card and visit history at a shop: the customer's own choice, or, for the
// owner, a card nobody has used for 24 months.
async function dropCard(shop: string, uid: string, mobile?: string): Promise<void> {
  const db = await at(shop);
  const visits = await getDocs(collection(db, 'boards', shop, 'loyalty', uid, 'visits'));
  await Promise.all(visits.docs.map((d) => deleteDoc(d.ref)));
  if (mobile !== undefined) await dropPhoneKey(shop, mobile);
  else {
    const keys = await getDocs(query(collection(db, 'boards', shop, 'loyaltyPhones'), where('uid', '==', uid))).catch(() => null);
    await Promise.all((keys?.docs ?? []).map((d) => deleteDoc(d.ref)));
  }
  await deleteDoc(doc(db, 'boards', shop, 'loyalty', uid));
  moved(shop, uid);
}
export const leaveLoyalty = async (shop: string) => dropCard(shop, fb().auth.currentUser!.uid, (await loadProfile().catch(() => null))?.mobile ?? '');
// A correction of "what they had" made just after the cut also corrects the visit history.
export const changeVisit = async (shop: string, uid: string, id: string, svc: string) => updateDoc(doc(await at(shop), 'boards', shop, 'loyalty', uid, 'visits', id), { svc: svc.slice(0, 80) });
// Run from the owner's queue desk with the customer clean-up: cards with no visit for 24 months.
export async function removeExpiredCards(shops: string[]): Promise<number> {
  let n = 0;
  for (const shop of shops) {
    const snap = await getDocs(query(collection(await at(shop), 'boards', shop, 'loyalty'), where('last', '<', Date.now() - (RETENTION_DAYS + 1) * DAY)));
    for (const d of snap.docs) await dropCard(shop, d.id).then(() => { n++; }, () => { /* tried again another day */ });
  }
  return n;
}
export const changeSale = async (shop: string, id: string, patch: Record<string, unknown>) => updateDoc(doc(await at(shop), 'boards', shop, 'sales', id), patch);
// The owner's reports: every sale at a shop between two dates (inclusive).
export async function loadSales(shop: string, from: string, to: string): Promise<Sale[]> {
  const snap = await getDocs(query(collection(await at(shop), 'boards', shop, 'sales'), where('day', '>=', from), where('day', '<=', to)));
  const out: Sale[] = [];
  snap.forEach((d) => { const s = cleanSale(d.data(), d.id); if (s) out.push(s); });
  return out;
}
export async function loadPay(shop: string): Promise<PayRules> {
  const s = await getDoc(doc(await at(shop), 'boards', shop, 'private', 'pay'));
  return cleanRules(s.exists() ? s.data().rules : {});
}
export const savePay = async (shop: string, rules: PayRules) => setDoc(doc(await at(shop), 'boards', shop, 'private', 'pay'), { rules, updatedAt: Date.now() });
// Whether the signed-in account is the owner (the only one who may open the reports).
export async function amOwner(): Promise<boolean> {
  const { auth, db } = fb();
  try {
    const s = await getDoc(doc(db, 'site', 'owner'));
    return s.exists() && s.data().uid === auth.currentUser?.uid;
  } catch {
    return false; // the database refuses anyone who is not the owner
  }
}

// ---------- staff logins ----------
// A staff login's role at its shop. 'admin' is the shop owner (made by the super admin after the
// partner agreement); 'coadmin' has the same access but cannot touch the shop owner; 'barber'
// and 'desk' are fixed sets; 'staff' is a custom login with the permissions its shop chose.
export type StaffRole = 'admin' | 'coadmin' | 'barber' | 'desk' | 'staff';
export type Perm = 'queue' | 'chair' | 'reports' | 'team' | 'settings' | 'prices';
export const PERMS: Perm[] = ['queue', 'chair', 'reports', 'team', 'settings', 'prices'];
// `shop` is the login's home shop. `all` gives a login every shop of its business (the shop owner
// and co-admins always have them all).
export type StaffInfo = { uid: string; email: string; name: string; shop: string; b: string; role: StaffRole; perms: Perm[]; at: number; agreement?: string; all?: boolean };
export type Role = 'owner' | 'staff' | 'none';
// The same sets as the database rules (permsOf in rules/owner.rules).
export const permsOf = (role: StaffRole, perms: Perm[] = []): Perm[] => role === 'admin' || role === 'coadmin' ? [...PERMS]
  : role === 'barber' ? ['chair'] : role === 'desk' ? ['queue', 'settings'] : perms.filter((p) => PERMS.includes(p));
const ROLES: StaffRole[] = ['admin', 'coadmin', 'barber', 'desk', 'staff'];
const staffOf = (uid: string, d: Record<string, unknown>): StaffInfo => {
  const role = ROLES.includes(d.role as StaffRole) ? d.role as StaffRole : 'desk';
  return { uid, email: String(d.email ?? ''), name: String(d.name ?? ''), shop: String(d.shop ?? ''), b: String(d.b ?? ''), role, perms: permsOf(role, Array.isArray(d.perms) ? d.perms as Perm[] : []), at: Number(d.at ?? 0), ...(d.agreement ? { agreement: String(d.agreement) } : {}), ...(d.all === true ? { all: true } : {}) };
};
// What the signed-in account really is: the owner (super admin), a staff login the owner
// added, or an account that has not been added ('none'). Only the super admin page uses this directly; everything else uses whoAmI.
// Reads one record, waiting out a weak connection. A read that fails because the internet dropped
// says nothing about the person: without this, staff on poor wifi were told they are "a customer",
// and customers were asked for their details again. A refusal by the database still comes straight back.
async function readSure(path: [string, ...string[]], db = fb().db) {
  const { auth } = fb();
  const uid = auth.currentUser?.uid;
  for (let n = 0; ; n++) {
    try { return await getDoc(doc(db, ...path)); }
    catch (e) {
      const code = String((e as { code?: string }).code ?? '');
      if (!/unavailable|deadline-exceeded|cancelled|aborted|internal|unknown/.test(code) || auth.currentUser?.uid !== uid) throw e;
      await new Promise((r) => setTimeout(r, Math.min(8000, 500 * 2 ** n)));
    }
  }
}
export async function realWho(): Promise<{ role: Role; staff: StaffInfo | null }> {
  const uid = fb().auth.currentUser?.uid;
  if (!uid) return { role: 'none', staff: null };
  try {
    const o = await readSure(['site', 'owner']);
    if (o.exists() && o.data().uid === uid) return { role: 'owner', staff: null };
  } catch { /* the super admin is someone else */ }
  try {
    // Which shop owner this login works for, then what that owner lets it do.
    const l = await readSure(['logins', uid]);
    const s = l.exists() ? await readSure(['staff', uid], ownerDb(String(l.data().biz))) : l;
    if (s.exists()) return { role: 'staff', staff: staffOf(uid, s.data()) };
  } catch { /* not a staff login */ }
  return { role: 'none', staff: null };
}

// ---------- View as (the super admin only) ----------
// The super admin can see ChairQueue exactly as someone else does: a customer, a shop's owner,
// its front desk, a barber, or one named person on a shop's team. It needs nobody's password:
// the super admin stays signed in as themselves, and every page is shown as that role would see
// it. Changes made while viewing are real and saved with the super admin's own login (the
// database lets the super admin change anything at every shop). Kept on this device only.
export type ViewAs = { kind: 'customer' } | { kind: 'staff'; staff: StaffInfo; label: string };
const VIEW_KEY = 'cq-view-as-v1';
export function viewingAs(): ViewAs | null {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null');
    if (v?.kind === 'customer') return { kind: 'customer' };
    if (v?.kind === 'staff' && v.staff && typeof v.staff.shop === 'string') return { kind: 'staff', staff: staffOf(String(v.staff.uid ?? ''), v.staff), label: String(v.label ?? '') };
  } catch { /* storage blocked */ }
  return null;
}
export function startViewAs(v: ViewAs) {
  try { localStorage.setItem(VIEW_KEY, JSON.stringify(v)); } catch { /* storage blocked */ }
}
export function stopViewAs() {
  try { localStorage.removeItem(VIEW_KEY); } catch { /* storage blocked */ }
}
// A role at a shop, without a particular person: the shop owner, a co-admin or the front desk.
// `b` makes it one barber's chair.
export const roleAt = (shop: string, role: StaffRole, name: string, b = ''): StaffInfo => ({ uid: '', email: '', name, shop, b, role, perms: permsOf(role), at: 0 });

// What the signed-in account is to the shop, as every page should treat it: the real answer,
// unless the super admin is viewing as someone else on this device.
export async function whoAmI(): Promise<{ role: Role; staff: StaffInfo | null }> {
  const real = await realWho();
  if (real.role !== 'owner') return real;
  const v = viewingAs();
  if (!v) return real;
  if (v.kind === 'customer') return { role: 'none', staff: null };
  return { role: 'staff', staff: v.staff };
}
// Whether a login works at every shop of its business (owner, co-admins, or given all branches).
export const wholeBiz = (s: StaffInfo) => s.role === 'admin' || s.role === 'coadmin' || s.all === true;
// Every staff login (the super admin), or one shop's whole team (anyone there with the team permission).
export async function listStaff(shop?: string): Promise<StaffInfo[]> {
  const snaps = shop ? [await getDocs(query(collection(await at(shop), 'staff'), where('shop', '==', shop)))]
    : await Promise.all(businessIds().map((biz) => getDocs(collection(ownerDb(biz), 'staff'))));
  const out = snaps.flatMap((snap) => snap.docs.map((d) => staffOf(d.id, d.data())));
  return out.sort((x, y) => (x.role === 'admin' ? -1 : y.role === 'admin' ? 1 : x.name.localeCompare(y.name)));
}
// ChairQueue notes which owner each login works for, so it knows whose database to open when that
// person signs in. The server keeps the note, from the owner's own staff list.
const syncLogin = (shop: string, uid: string) => ask<{ ok: true }>('syncLogin', { biz: bizOf(shop), uid });
// What is saved for a login: the fixed roles keep no list; a custom login keeps its own.
const access = (role: StaffRole, perms: Perm[], b: string, all = false) => ({ role, b: permsOf(role, perms).includes('chair') ? b : '', ...(role === 'staff' ? { perms: permsOf('staff', perms) } : {}), ...(all && role !== 'coadmin' ? { all: true } : {}) });
// The shop makes a login for a barber, the front desk, a co-admin or a custom role. The new
// account is created on a second, temporary connection, so the person making it stays signed in.
export async function createStaffLogin(input: { email: string; password: string; name: string; shop: string; b: string; role: Exclude<StaffRole, 'admin'>; perms?: Perm[]; all?: boolean }): Promise<StaffInfo> {
  const { auth } = fb();
  const db = await at(input.shop);
  const second = initializeApp(cfg, `staff-maker-${Date.now()}`);
  try {
    const a2 = initializeAuth(second, { persistence: inMemoryPersistence });
    if (useEmulator()) connectAuthEmulator(a2, `http://127.0.0.1:${emulatorPorts().auth}`, { disableWarnings: true });
    let uid: string;
    try {
      uid = (await createUserWithEmailAndPassword(a2, input.email, input.password)).user.uid;
    } catch (e) {
      // The email already has an account: link it, but only if this is its password.
      if ((e as { code?: string }).code !== 'auth/email-already-in-use') throw e;
      uid = (await signInWithEmailAndPassword(a2, input.email, input.password)).user.uid;
    }
    await signOut(a2);
    if (uid === auth.currentUser?.uid) throw Object.assign(new Error('own'), { code: 'own-login' });
    const info = { email: input.email.slice(0, 120), name: input.name.trim().slice(0, 30), shop: input.shop, at: Date.now(), ...access(input.role, input.perms ?? [], input.b, input.all) };
    const had = await getDoc(doc(db, 'staff', uid)).then((x) => x.exists(), () => false);
    await setDoc(doc(db, 'staff', uid), info);
    // A login works for one shop owner only: the server refuses one already used by another.
    try { await syncLogin(input.shop, uid); }
    catch (e) { if (!had) await deleteDoc(doc(db, 'staff', uid)).catch(() => { /* it opens nothing without the note */ }); throw e; }
    return staffOf(uid, info);
  } finally {
    await deleteApp(second).catch(() => { /* already closed */ });
  }
}
// Changes what an existing login may do (never the shop owner's: the database refuses that).
export async function saveStaffAccess(l: StaffInfo, role: Exclude<StaffRole, 'admin'>, perms: Perm[], b: string, all = false, shop = l.shop): Promise<StaffInfo> {
  const info = { email: l.email, name: l.name, shop, at: l.at, ...access(role, perms, b, all) };
  await setDoc(doc(await at(shop), 'staff', l.uid), info);
  await syncLogin(shop, l.uid).catch(() => { /* the server puts it right within the hour */ });
  return staffOf(l.uid, info);
}
export async function removeStaffLogin(uid: string, shop: string): Promise<void> {
  await deleteDoc(doc(await at(shop), 'staff', uid));
  await syncLogin(shop, uid).catch(() => { /* without a staff record the login opens nothing */ });
}
export const changePassword = (password: string) => updatePassword(fb().auth.currentUser!, password);
// One barber's sales on one day (their own "takings today"; the rules refuse anyone else's).
export async function loadBarberDay(shop: string, b: string, day: string): Promise<Sale[]> {
  const snap = await getDocs(query(collection(await at(shop), 'boards', shop, 'sales'), where('b', '==', b), where('day', '==', day)));
  const out: Sale[] = [];
  snap.forEach((d) => { const s = cleanSale(d.data(), d.id); if (s) out.push(s); });
  return out;
}


// ---------- accounts: one sign-in for everyone (owner, staff and customers) ----------
// `confirm`: this email-and-password account has not yet proven its address, so it cannot be used
// for a queue, a loyalty card or a preview (see askToConfirm in signin.ts, and the database rules).
export type Account = { uid: string; email: string; name: string; verified: boolean; confirm: boolean };
export function onAccount(cb: (a: Account | null) => void) {
  return onAuthStateChanged(fb().auth, (u) => {
    const a = u && !u.isAnonymous ? { uid: u.uid, email: u.email ?? '', name: u.displayName ?? '', verified: u.emailVerified, confirm: !u.emailVerified && u.providerData.every((p) => p.providerId === 'password') } : null;
    // A note on this device that someone is signed in, so pages that do not load the sign-in
    // code (the front page) can still say "My account" instead of "Sign in". It holds no details.
    write('hb-signed-v1', a ? 1 : null);
    cb(a);
  });
}
// In the app, Google's and Apple's own sign-in windows give a credential that Firebase then checks.
type Way = 'google' | 'apple';
async function nativeCredential(way: Way) {
  const { nativeSignIn } = await import('./native');
  const c = await nativeSignIn(way);
  return { ...c, cred: way === 'google' ? GoogleAuthProvider.credential(c.idToken, c.accessToken || null) : new OAuthProvider('apple.com').credential({ idToken: c.idToken, rawNonce: c.nonce }) };
}
export async function appleSignIn() {
  if (!APP) { const p = new OAuthProvider('apple.com'); p.addScope('email'); p.addScope('name'); await signInWithPopup(fb().auth, p); return; }
  const { cred, name } = await nativeCredential('apple');
  const { user } = await signInWithCredential(fb().auth, cred);
  // Apple gives the name once, the first time: keep it so we never ask for it again.
  if (name && !user.displayName) await updateProfile(user, { displayName: name.slice(0, 60) }).catch(() => { /* they can type it */ });
}
export async function googleSignIn() {
  if (APP) { await signInWithCredential(fb().auth, (await nativeCredential('google')).cred); return; }
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(fb().auth, p);
}
export const emailSignIn = (email: string, password: string) => signInWithEmailAndPassword(fb().auth, email, password);
export const emailSignUp = (email: string, password: string) => createUserWithEmailAndPassword(fb().auth, email, password);
export const resetPassword = (email: string) => sendPasswordResetEmail(fb().auth, email);
// For a new staff login made without a password: the email lets them choose their own, and its
// Continue button opens their sign-in page.
export const sendSetPassword = (email: string, continueUrl: string) => sendPasswordResetEmail(fb().auth, email, { url: continueUrl });
// Proving an email address is yours (needed before an email login can take a place in a queue or
// sign a partner agreement; Google logins are already proven). The email's link brings them back to `continueUrl`.
export const sendVerifyEmail = (continueUrl: string) => sendEmailVerification(fb().auth.currentUser!, { url: continueUrl });
// After they have pressed the link: read the account again so the database sees it as proven.
export async function recheckEmail(): Promise<boolean> {
  const u = fb().auth.currentUser;
  if (!u) return false;
  await u.reload();
  if (u.emailVerified) await u.getIdToken(true);
  return u.emailVerified;
}
export const currentUid = () => fb().auth.currentUser?.uid ?? '';
export async function accountSignOut() {
  await signOut(fb().auth);
  if (APP) { const n = await import('./native'); await n.nativeSignOut().catch(() => { /* not signed in on the phone */ }); await n.endTicketExtras(); }
}
// Before an account is removed, Firebase wants a fresh sign-in. How this person signs in, and
// whether they did so long enough ago to be asked again.
export function signInWay(): { way: 'password' | Way; ask: boolean } {
  const u = fb().auth.currentUser;
  const ids = u?.providerData.map((p) => p.providerId) ?? [];
  const way = ids.includes('apple.com') ? 'apple' : ids.includes('google.com') ? 'google' : 'password';
  // Apple is always asked: only a fresh Apple sign-in lets us tell Apple the account is gone.
  return { way, ask: (APP && way === 'apple') || Date.now() - Date.parse(u?.metadata.lastSignInTime ?? '') > 240_000 };
}
export async function signInAgain(password = ''): Promise<void> {
  const u = fb().auth.currentUser!;
  const { way } = signInWay();
  if (way === 'password') { await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email ?? '', password)); return; }
  if (!APP) { await reauthenticateWithPopup(u, way === 'google' ? new GoogleAuthProvider() : new OAuthProvider('apple.com')); return; }
  const { cred, code } = await nativeCredential(way);
  await reauthenticateWithCredential(u, cred);
  // Apple asks apps to hand back their Apple sign-in when an account is deleted.
  if (way === 'apple' && code) {
    await fetch(`https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${cfg.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ providerId: 'apple.com', tokenType: '3', token: code, idToken: await u.getIdToken() }) }).catch(() => { /* the account is still removed */ });
  }
}
// What to tell someone when signing in did not work.
export function authMessage(e: unknown): string {
  const code = String((e as { code?: string }).code ?? '');
  if (/invalid-credential|wrong-password|user-not-found/.test(code)) return 'The email or password is not right.';
  if (code.includes('email-already-in-use')) return 'That email already has an account. Sign in instead, or use Forgot password.';
  if (code.includes('weak-password')) return 'Choose a password with at least 8 characters.';
  if (code.includes('invalid-email') || code.includes('missing-email')) return 'That does not look like an email address.';
  if (code.includes('too-many-requests')) return 'Too many tries. Wait a few minutes and try again.';
  if (code.includes('popup-blocked')) return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.';
  if (code.includes('popup-closed') || code.includes('cancelled-popup') || /cancell?ed|\b1001\b/i.test(String((e as Error)?.message ?? ''))) return 'The sign-in window was closed before signing in.';
  if (code.includes('user-mismatch')) return 'That is a different account. Use the one you are signed in with.';
  if (code.includes('operation-not-allowed') || code.includes('unauthorized-domain')) return 'This way of signing in is not switched on yet. Use email and password for now.';
  if (code.includes('account-exists-with-different-credential')) return 'That email already has an account. Sign in with its email and password.';
  return 'That did not work. Check your internet connection and try again.';
}

// ---------- a customer's own details ----------
// Only what the queue needs: first name, email and mobile. Never a date of birth or an address.
// `biz` is the shop owners they are a customer of: each has a copy of these details, so a shop can
// ring someone in its queue, and no shop can open anyone else's.
export type Profile = { name: string; email: string; mobile: string; at: number; seen: number; biz: string[] };
export const cleanMobile = (x: string) => x.replace(/[\s().-]/g, '').replace(/^(\+44|0044)0/, '$1'); // "+44 (0)7…"
export const validMobile = (x: string) => /^\+?\d{9,15}$/.test(cleanMobile(x));
// What is wrong with a mobile number a customer gives us, in words, or nothing. A UK number must be
// a mobile (07…); one from another country starts with + and its country code. A row of the same
// digit is a made-up number. The database checks the shape again when the details are saved.
export function mobileProblem(x: string): string {
  const m = cleanMobile(x);
  if (!m) return 'Please add your mobile number, so the shop can reach you about your place. For example 07700 900123.';
  const uk = /^(0|\+44|0044)7([1-57-9]\d{8}|624\d{6})$/.test(m);
  const abroad = /^(\+|00)[1-9]\d{7,14}$/.test(m) && !/^(\+|00)44/.test(m);
  if ((uk || abroad) && !/(\d)\1{7}/.test(m)) return '';
  return 'That is not a mobile number we can use. UK ones start with 07 and have 11 digits, for example 07700 900123. For another country, start with + and the country code.';
}
const profileOf = (d: Record<string, unknown>): Profile => ({ name: String(d.name ?? ''), email: String(d.email ?? ''), mobile: String(d.mobile ?? ''), at: Number(d.at ?? 0), seen: Number(d.seen ?? 0), biz: Array.isArray(d.biz) ? d.biz.map(String) : [] });
const copyOf = ({ biz: _, ...p }: Profile) => p; // what a shop owner's database holds
export async function loadProfile(): Promise<Profile | null> {
  const s = await readSure(['customers', fb().auth.currentUser!.uid]);
  return s.exists() ? profileOf(s.data()) : null;
}
export async function saveProfile(input: { name: string; mobile: string }, old: Profile | null): Promise<Profile> {
  const { auth, db } = fb();
  const u = auth.currentUser!;
  const now = Date.now();
  const biz = (await loadProfile())?.biz ?? old?.biz ?? [];
  const p: Profile = { name: input.name.trim().replace(/\s+/g, ' ').slice(0, 24), email: u.email ?? '', mobile: cleanMobile(input.mobile), at: old?.at || now, seen: now, biz };
  await setDoc(doc(db, 'customers', u.uid), copyOf(p), { merge: true });
  await Promise.all(biz.map((b) => setDoc(doc(ownerDb(b), 'customers', u.uid), copyOf(p))));
  return p;
}
// Before a customer first joins a queue or a loyalty card, the shop's owner gets a copy of their
// details. The owner is noted on the customer's own account first, so that changing or deleting
// the account always reaches every copy.
const known = new Set<string>();
async function customerOf(shop: string): Promise<void> {
  const uid = fb().auth.currentUser!.uid, biz = bizOf(shop);
  if (known.has(`${uid} ${biz}`)) return;
  const ref = doc(await at(shop), 'customers', uid);
  const p = await loadProfile();
  if (!p) return; // no details yet: the database asks for them first
  if (!p.biz.includes(biz)) await updateDoc(doc(fb().db, 'customers', uid), { biz: arrayUnion(biz) });
  if (!(await getDoc(ref)).exists()) await setDoc(ref, copyOf(p));
  known.add(`${uid} ${biz}`);
}
// The shop can ring a customer who is in the queue. Staff logins only, one customer at a time.
// Someone who works at several shops of their business first notes which one they are at: the
// database opens a customer's record only to the shop whose queue or loyalty card they are in.
export async function customerContact(shop: string, uid: string): Promise<{ name: string; mobile: string } | null> {
  const me = fb().auth.currentUser?.uid;
  const db = await at(shop);
  const mine = me ? await getDoc(doc(db, 'staff', me)).catch(() => null) : null;
  if (mine?.exists()) await setDoc(doc(db, 'staff', me!, 'now', 'shop'), { shop, at: Date.now() }).catch(() => { /* their own shop still works */ });
  const s = await getDoc(doc(db, 'customers', uid));
  return s.exists() ? { name: String(s.data().name ?? ''), mobile: String(s.data().mobile ?? '') } : null;
}
// Retention: a customer's details are kept for 24 months after they last signed in. Signing
// in counts as use (noted at most once a month, to save writes).
export const RETENTION_DAYS = 730;
const DAY = 86_400_000;
export async function noteSeen(p: Profile): Promise<Profile> {
  if (Date.now() - p.seen < 30 * DAY) return p;
  return saveProfile({ name: p.name, mobile: p.mobile }, p);
}
// Run from the owner's queue desk: removes the details of customers who have not signed in for
// 24 months. The database refuses to show or delete any record that is not past that date.
export async function removeExpiredCustomers(): Promise<number> {
  let n = 0;
  // The shop owners' copies first, then the accounts' own records.
  for (const db of [...businessIds().map(ownerDb), fb().db]) {
    const snap = await getDocs(query(collection(db, 'customers'), where('seen', '<', Date.now() - (RETENTION_DAYS + 1) * DAY)));
    for (const d of snap.docs) { await deleteDoc(d.ref).then(() => { n++; }, () => { /* tried again another day */ }); }
  }
  return n;
}
// The shops, of those given, whose owner has this customer's details: nowhere else holds anything.
const usedBy = (p: Profile | null, shops: string[]) => (p ? shops.filter((shop) => p.biz.includes(bizOf(shop))) : shops);
// Everything held about the signed-in customer, for "Download my details".
export async function exportMine(shops: string[]): Promise<Record<string, unknown>> {
  const { auth, db } = fb();
  const u = auth.currentUser!;
  const details = await loadProfile();
  const used = usedBy(details, shops);
  const tickets: Record<string, unknown> = {};
  for (const shop of used) {
    const b = await getDoc(doc(await at(shop), 'boards', shop));
    const t = b.exists() ? cleanBoard(b.data()).t[u.uid] : undefined;
    if (t) tickets[shop] = t;
  }
  const tries: Record<string, unknown> = {};
  await getDocs(collection(db, 'tryonUsers', u.uid, 'months')).then((snap) => snap.forEach((d) => { tries[d.id] = d.data(); }), () => { /* none */ });
  const loyalty: Record<string, unknown> = {};
  for (const shop of used) {
    const card = await loadCard(shop, u.uid).catch(() => null);
    if (card) loyalty[shop] = { card, visits: await loadVisits(shop, u.uid, 1000).catch(() => []) };
  }
  // The address a phone gave for turn alerts (only while they hold a ticket), and whether the
  // first-visit discount has been used at each shop.
  const turnAlerts: Record<string, unknown> = {}, memberDiscountsUsed: string[] = [];
  for (const shop of used) {
    if (tickets[shop]) await getDoc(doc(await at(shop), 'boards', shop, 'alerts', u.uid)).then((s) => { if (s.exists()) turnAlerts[shop] = s.data(); }, () => { /* none */ });
    if (await memberUsed(shop, u.uid).catch(() => false)) memberDiscountsUsed.push(shop);
  }
  return { exportedAt: new Date().toISOString(), account: { email: u.email, signInMethods: u.providerData.map((x) => x.providerId), created: u.metadata.creationTime, lastSignIn: u.metadata.lastSignInTime }, details, ticketsToday: tickets, turnAlerts, haircutTryOnCounts: tries, loyaltyCards: loyalty, memberDiscountsUsed };
}
// "Delete my account": gives up any place in a queue, removes the customer's details and then
// the sign-in itself. Firebase asks for a recent sign-in before it will remove the sign-in.
export async function deleteMine(shops: string[]): Promise<void> {
  const { auth, db } = fb();
  const u = auth.currentUser!;
  const p = await loadProfile();
  const mobile = p?.mobile ?? '';
  for (const shop of usedBy(p, shops)) {
    const there = await at(shop);
    const ref = doc(there, 'boards', shop);
    const b = await getDoc(ref);
    const t = b.exists() ? cleanBoard(b.data()).t[u.uid] : undefined;
    if (t && t.s !== 'chair') await updateDoc(ref, { [`t.${u.uid}`]: deleteField(), updatedAt: Date.now() }).catch(() => { /* the shop clears it at the end of the day */ });
    await deleteDoc(doc(there, 'boards', shop, 'alerts', u.uid)).catch(() => { /* no turn alerts */ });
    await deleteDoc(doc(there, 'boards', shop, 'names', u.uid)).catch(() => { /* nothing stored */ });
    await dropCard(shop, u.uid, mobile).catch(() => { /* no loyalty card here */ });
  }
  // Old monthly counts of haircut previews. The database keeps the running total, so the free previews cannot be claimed twice.
  await getDocs(collection(db, 'tryonUsers', u.uid, 'months')).then((snap) => Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => { /* this month's */ }))), () => { /* none */ });
  // Every shop owner's copy, then the account's own record. If one cannot be reached this stops here,
  // with the account still there to try again.
  for (const biz of p?.biz ?? []) await deleteDoc(doc(ownerDb(biz), 'customers', u.uid));
  await deleteDoc(doc(db, 'customers', u.uid));
  await deleteUser(u);
  if (APP) { const n = await import('./native'); await n.nativeSignOut().catch(() => { /* not signed in on the phone */ }); await n.endTicketExtras(); }
}

// ---------- who may see money, and the shops' own details ----------
// The shops whose takings the signed-in account may open: all of them for the owner, one for
// a shop admin, none for anyone else.
export async function moneyShops(all: string[]): Promise<string[]> {
  const who = await whoAmI();
  if (who.role === 'owner') return all;
  if (who.role !== 'staff' || !who.staff?.perms.includes('reports')) return [];
  const mine = shopsFor(who.staff);
  return all.filter((s) => mine.includes(s));
}
const monthNow = () => new Date().toISOString().slice(0, 7);
export type ShopDetails = { name: string; place: string; phone: string; hours: string; directionsUrl: string; offer: number; tryOn: number; tryCap: number; askAi: number; askCap: number; reviews: number; loyalty: number; status: 'setup' | 'live' | 'paused'; queue: number; area: string; website: string; geo?: [number, number] | null };
const within = (x: number, max: number) => Math.min(max, Math.max(0, Math.round(x) || 0));
// A shop's record is kept twice: in its owner's database, whose rules go by it, and on ChairQueue's
// public list of shops. Both are saved together, the owner's first.
async function saveBoth(biz: string, path: [string, string], d: Record<string, unknown>) {
  for (const db of [ownerDb(biz), fb().db]) await setDoc(doc(db, ...path), d, { merge: true });
}
export const saveShopDetails = async (shop: string, d: ShopDetails) => { await shopReady(shop); await saveBoth(bizOf(shop), ['shops', shop], {
  name: d.name.trim().slice(0, 40), place: d.place.trim().slice(0, 160), phone: d.phone.trim().slice(0, 24), hours: d.hours.trim().slice(0, 200), directionsUrl: d.directionsUrl.trim().slice(0, 300), offer: within(d.offer, 50), tryOn: within(d.tryOn, 20), tryCap: within(d.tryCap, 5000), askAi: d.askAi ? 1 : 0, askCap: within(d.askCap, 5000), reviews: d.reviews ? 1 : 0, loyalty: d.loyalty >= 2 ? within(d.loyalty, 20) : 0,
  status: d.status, queue: d.queue ? 1 : 0, area: d.area.trim().slice(0, 40), website: d.website.trim().slice(0, 200), updatedAt: Date.now(),
  ...(d.geo ? { lat: d.geo[0], lng: d.geo[1] } : { lat: deleteField(), lng: deleteField() }),
}); };
// The super admin adds a new shop. It starts 'being set up': its owner signs the partner
// agreement, then gets their login, and customers can join only once the shop is made live.
// `id` becomes its web address (chairqueue.com/queue/<id>/) and can never change.
export const SHOP_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// A business: one shop owner's company, with one or more shops, in a database of its own. The
// server makes the database (it takes a minute or so); only the super admin can ask it to.
export const addBusiness = (id: string, b: { name: string; prices: 'shop' | 'shared' }) => ask<{ ok: true }>('addBusiness', { id, name: b.name.trim().slice(0, 60), prices: b.prices }, 300_000);
export const saveBusiness = (id: string, b: { name: string; prices: 'shop' | 'shared' }) => saveBoth(id, ['businesses', id], { name: b.name.trim().slice(0, 60), prices: b.prices, updatedAt: Date.now() });
export async function createShop(id: string, d: Pick<ShopDetails, 'name' | 'area' | 'place' | 'phone' | 'hours' | 'geo'>, biz: string): Promise<void> {
  if ((await getDoc(doc(fb().db, 'shops', id))).exists()) throw Object.assign(new Error('taken'), { code: 'shop-taken' });
  const now = Date.now();
  await saveBoth(biz, ['shops', id], {
    name: d.name.trim().slice(0, 40), area: d.area.trim().slice(0, 40), place: d.place.trim().slice(0, 160), phone: d.phone.trim().slice(0, 24), hours: d.hours.trim().slice(0, 200),
    directionsUrl: '', website: '', offer: 0, tryOn: 0, tryCap: 0, askAi: 0, askCap: 0, reviews: 0, loyalty: 0, status: 'setup', queue: 1, createdAt: now, updatedAt: now, biz,
    ...(d.geo ? { lat: d.geo[0], lng: d.geo[1] } : {}),
  });
}
// A shop's own price list (and its special dates and notice). The shop owner, co-admins and
// logins with the prices permission change their shop's; the super admin can change any shop's.
// `template` saves the default list every new shop starts from (super admin only).
export const saveShopMenu = async (shop: string, menu: unknown[], visit?: { notice: string; overrides: unknown[] }) => setDoc(doc(await at(shop), 'menus', shop), {
  json: JSON.stringify(menu), ...(visit && (visit.notice || visit.overrides.length) ? { visit: JSON.stringify(visit) } : {}), updatedAt: Date.now(),
});
// One price list for every shop of a business (when it chose shared prices).
export const saveBizMenu = (biz: string, menu: unknown[]) => setDoc(doc(ownerDb(biz), 'bizMenus', biz), { json: JSON.stringify(menu), updatedAt: Date.now() });
export const saveTemplate = (menu: unknown[]) => setDoc(doc(fb().db, 'site', 'template'), { json: JSON.stringify(menu), updatedAt: Date.now() });
// Whether this customer has already had their first-visit member discount at this shop.
// A customer can ask about themselves; the shop's staff can ask about a customer in their queue.
export async function memberUsed(shop: string, uid: string): Promise<boolean> {
  return (await getDoc(doc(await at(shop), 'boards', shop, 'members', uid))).exists();
}

// ---------- Ask AI and Google reviews ----------
// For the super admin and, where the super admin switched them on, the shop owner. The server
// checks both again each time. Nothing asked or answered is stored.
export type Said = { who: 'me' | 'ai'; text: string };
// A change Ask AI has prepared and not made: the page shows it on a card, and only a tap saves it.
export type SpecialHours = { date: string; open: string; close: string; closed: boolean };
type Head = { id: string; shop: string; shopName: string; card?: string }; // `card` is the card's own id: what it saves is saved once
export type QueueSuggestion = Head & ({ action: 'note'; from: string; to: string } | { action: 'avg'; from: number; to: number } | { action: 'mode'; from: string; to: string } | { action: 'online'; from: boolean; to: boolean });
// A change to what the shop has published on its Prices page: one price, a new service, one date's hours, or the notice.
type Listed = { list: 'shop' | 'business'; biz: string; cat: string; item: string };
export type NewService = { price: string; note: string };
export type PublishedChange = ({ action: 'price'; from: string; to: string } & Listed)
  | ({ action: 'service'; from: NewService | null; to: NewService | null } & Listed)
  | { action: 'hours'; date: string; from: SpecialHours | null; to: SpecialHours | null }
  | { action: 'notice'; from: string; to: string };
export type PublishedSuggestion = Head & PublishedChange;
export type BarberState = 'working' | 'break' | 'off';
export type BarberChange = { action: 'barber'; b: string; name: string; chair: number; from: BarberState; to: BarberState };
// One card with up to 20 changes of one kind, each with its own tick box.
export type ManySuggestion = Head & { action: 'many'; of: 'price' | 'service' | 'hours' | 'barber'; rows: ((PublishedChange | BarberChange) & { n: number })[] };
export type Suggestion = QueueSuggestion | PublishedSuggestion | ManySuggestion;
export const isPublished = (s: Suggestion): s is PublishedSuggestion => s.action === 'price' || s.action === 'service' || s.action === 'hours' || s.action === 'notice';
export type Change = { id: string; at: number; undo: string; s: PublishedSuggestion };
const hoursKey = (o: SpecialHours | null | undefined) => (!o ? '' : o.closed ? 'closed' : `${o.open}-${o.close}`);
const stale = () => Object.assign(new Error('changed since'), { code: 'stale' });
// Saves changes from one card under this person's own login, all of them or none, and writes a
// line for each in the shop's history in the same step. Throws 'stale' if what is published is no
// longer what the card showed. A line is filed under the card's own id, so a change that is
// already saved (a second tap, or a reply lost on the way) is not saved again.
export async function applyPublished(shop: string, changes: (PublishedChange & { n?: number })[], card = '', undo = ''): Promise<void> {
  const { auth } = fb();
  if (!auth.currentUser) throw Object.assign(new Error('sign in first'), { code: 'signin' });
  const db = await at(shop), own = doc(db, 'menus', shop), first = changes[0];
  if (!first) return;
  const target = (first.action === 'price' || first.action === 'service') && first.list === 'business' ? doc(db, 'bizMenus', first.biz) : own;
  const history = collection(db, 'menus', shop, 'changes');
  const lines = changes.map((c, i) => ({ c, ref: undo ? doc(history, `undo-${undo}`) : card ? doc(history, `${card}-${c.n ?? i + 1}`) : doc(history) }));
  await runTransaction(db, async (tx) => {
    const saved = card || undo ? await Promise.all(lines.map((l) => tx.get(l.ref))) : [];
    const todo = lines.filter((_, i) => !saved[i]?.exists());
    if (!todo.length) return;
    const snap = await tx.get(target), had = snap.data() ?? {}, now = Date.now();
    const parse = <T,>(text: unknown, empty: T): T => { try { return (JSON.parse(String(text ?? '')) as T) ?? empty; } catch { return empty; } };
    const cats = parse<{ name: string; items: { name: string; price: string; note?: string }[] }[]>(had.json, []);
    const v = parse<{ notice?: string; overrides?: SpecialHours[] }>(had.visit, {});
    let notice = String(v.notice ?? ''), dates = Array.isArray(v.overrides) ? v.overrides : [], menu = false, visit = false;
    for (const { c } of todo) {
      if (c.action === 'price') {
        const item = cats.find((x) => x.name === c.cat)?.items?.find((i) => i.name === c.item);
        if (!item || item.price !== c.from) throw stale();
        item.price = c.to;
        menu = true;
      } else if (c.action === 'service') {
        const cat = cats.find((x) => x.name === c.cat), i = cat?.items?.findIndex((x) => x.name === c.item) ?? -1;
        if (!cat) throw stale();
        if (c.to) {
          if (cats.some((x) => x.items?.some((y) => y.name.trim().toLowerCase() === c.item.toLowerCase()))) throw stale();
          cat.items = [...(cat.items ?? []), { name: c.item, price: c.to.price, note: c.to.note }];
        } else { // taking a new service off again (Undo)
          const it = cat.items?.[i];
          if (!it || it.price !== c.from?.price || (it.note ?? '') !== c.from.note) throw stale();
          cat.items.splice(i, 1);
        }
        menu = true;
      } else if (c.action === 'notice') {
        if (notice !== c.from) throw stale();
        notice = c.to;
        visit = true;
      } else {
        if (hoursKey(dates.find((o) => o.date === c.date)) !== hoursKey(c.from)) throw stale();
        dates = [...dates.filter((o) => o.date !== c.date), ...(c.to ? [c.to] : [])].sort((a, b) => a.date.localeCompare(b.date));
        visit = true;
      }
    }
    const json = menu ? JSON.stringify(cats) : typeof had.json === 'string' ? had.json : '[]';
    const page = visit ? (notice || dates.length ? JSON.stringify({ notice, overrides: dates }) : '') : typeof had.visit === 'string' ? had.visit : '';
    tx.set(target, { json, ...(page ? { visit: page } : {}), updatedAt: now });
    for (const { c, ref } of todo) {
      const { n: _n, id: _id, shop: _shop, shopName: _name, card: _card, ...what } = c as PublishedChange & Partial<Head> & { n?: number };
      tx.set(ref, { what: JSON.stringify(what), at: now, uid: auth.currentUser!.uid, undo });
    }
  });
}
// The latest changes made this way at a shop, newest first.
export async function publishedChanges(shop: string, shopName: string): Promise<Change[]> {
  const got = await getDocs(query(collection(await at(shop), 'menus', shop, 'changes'), orderBy('at', 'desc'), limit(40)));
  return got.docs.flatMap((d) => {
    try { return [{ id: d.id, at: Number(d.data().at), undo: String(d.data().undo ?? ''), s: { ...JSON.parse(d.data().what), id: d.id, shop, shopName } as PublishedSuggestion }]; } catch { return []; }
  });
}
export type Answer = { text: string; names: string[]; used: number; cap: number; suggestions?: Suggestion[] };
export const askAi = (shop: string, talk: Said[], names: string[]) => ask<Answer>('askAi', { shop, talk, names }, 180_000);
export type GooglePlace = { id: string; name: string; address: string };
export type Review = { id: string; stars: number; name: string; text: string; at: string; reply: { text: string; at: string; state: string } | null };
type ReviewCalls = {
  status: { connected: boolean; profile: { name: string } | null; drafts: boolean };
  start: { url: string };
  finish: { shop: string; profiles: GooglePlace[]; profile: { name: string } | null };
  profiles: { profiles: GooglePlace[] };
  choose: { profile: { name: string } };
  list: { average: number; total: number; next: string; reviews: Review[] };
  draft: { text: string; used: number; cap: number };
  post: { reply: NonNullable<Review['reply']> };
  disconnect: { connected: false };
};
export const googleReviews = <A extends keyof ReviewCalls>(action: A, input: Record<string, unknown>) => ask<ReviewCalls[A]>('googleReviews', { ...input, action }, 150_000);
// Why it did not work: the server's own reason, or 'away' when the server function did not answer
// at all (SNA Tech has not set it up yet, or there is no connection).
export const serverReason = (e: unknown): string => String((e as { details?: { reason?: string } }).details?.reason ?? 'away');
// How many questions a shop has asked this month, and what they cost in dollars (super admin only).
export async function askUsed(shop: string): Promise<{ n: number; dollars: number }> {
  const s = await getDoc(doc(await at(shop), 'aiShops', shop, 'months', monthNow()));
  return { n: Number(s.data()?.n ?? 0) || 0, dollars: (Number(s.data()?.cost ?? 0) || 0) / 1e6 };
}

// ---------- haircut try-on ----------
// The photo goes to ChairQueue's server function, which asks the picture service for the one
// haircut named by `top`, `sides` and `beard` and sends the result straight back. Nothing is stored on the way.
export type TryOnResult = { image: string; used: number; free: number };
// With `view: 'turn'`, `image` is a finished front picture and the answer is the same look from
// the side and from behind (one picture, two panels). It counts as one preview.
export const tryOn = (input: { shop: string; image: string; top?: string; sides?: string; beard?: string; view?: 'turn' }) => ask<TryOnResult>('tryOn', { ...input, consent: true }, 130_000);
// Why a try-on did not work: 'member' (no free previews left), 'shop' (the shop's monthly limit),
// 'off', 'details', 'photo', 'signin', or 'busy' for anything else.
export const tryOnReason = (e: unknown): string => String((e as { details?: { reason?: string } }).details?.reason ?? 'busy');
// "Report this picture": which haircut and what the person wrote, for the super admin. No picture is sent.
export const reportPicture = (shop: string, look: string, why: string) => setDoc(doc(collection(fb().db, 'pictureReports')), { shop, look: look.slice(0, 120), why: why.trim().slice(0, 500), uid: fb().auth.currentUser!.uid, at: serverTimestamp() });
export type PictureReport = { id: string; shop: string; look: string; why: string };
export async function pictureReports(): Promise<PictureReport[]> {
  const snap = await getDocs(query(collection(fb().db, 'pictureReports'), orderBy('at', 'desc'), limit(50)));
  return snap.docs.map((d) => ({ id: d.id, shop: String(d.data().shop ?? ''), look: String(d.data().look ?? ''), why: String(d.data().why ?? '') }));
}
export const closePictureReport = (id: string) => deleteDoc(doc(fb().db, 'pictureReports', id));
// The loyalty card in Apple Wallet or Google Wallet: the server makes and signs it.
export async function addToWallet(shop: string, kind: 'apple' | 'google'): Promise<void> {
  const r = await ask<{ pass?: string; link?: string }>(kind === 'apple' ? 'walletApple' : 'walletGoogle', { shop });
  const n = await import('./native');
  if (r.pass) await n.cq.addPass({ data: r.pass });
  else if (r.link) await n.openWeb(r.link);
}
// How many of their free previews the signed-in member has used, in total across every shop.
export async function tryOnUsed(): Promise<number> {
  const { auth, db } = fb();
  const s = await getDoc(doc(db, 'tryonUsers', auth.currentUser!.uid, 'months', 'all'));
  return Number((s.data()?.n as Record<string, number> | undefined)?.total ?? 0) || 0;
}
// How many try-on pictures a shop has made this month (the owner and that shop's admin).
export async function tryOnMade(shop: string): Promise<number> {
  const s = await getDoc(doc(await at(shop), 'tryonShops', shop, 'months', monthNow()));
  return Number(s.data()?.n ?? 0) || 0;
}

// ---------- partner agreements (SNA Tech and a shop) ----------
// The text is frozen when the owner sends it; its SHA-256 fingerprint is saved with it, and the
// partner's signature records the fingerprint of the exact text they read (the rules check it).
export type Signature = { name: string; email: string; uid: string; at: number; hash: string };
export type Agreement = {
  id: string; shop: string; title: string; version: string; body: string; hash: string;
  partnerEmail: string; ownerName: string; createdAt: number;
  status: 'sent' | 'signed' | 'active' | 'withdrawn';
  signed: Signature | null; counter: { name: string; uid: string; at: number } | null;
};
const millis = (v: unknown) => (v && typeof (v as { toMillis?: () => number }).toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : Number(v ?? 0));
const agreementOf = (id: string, d: Record<string, unknown>): Agreement => {
  const s = d.signed as Record<string, unknown> | null, c = d.counter as Record<string, unknown> | null;
  return {
    id, shop: String(d.shop ?? ''), title: String(d.title ?? ''), version: String(d.version ?? ''), body: String(d.body ?? ''), hash: String(d.hash ?? ''),
    partnerEmail: String(d.partnerEmail ?? ''), ownerName: String(d.ownerName ?? ''), createdAt: millis(d.createdAt),
    status: (['sent', 'signed', 'active', 'withdrawn'].includes(String(d.status)) ? d.status : 'sent') as Agreement['status'],
    signed: s ? { name: String(s.name ?? ''), email: String(s.email ?? ''), uid: String(s.uid ?? ''), at: millis(s.at), hash: String(s.hash ?? '') } : null,
    counter: c ? { name: String(c.name ?? ''), uid: String(c.uid ?? ''), at: millis(c.at) } : null,
  };
};
export async function fingerprint(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// The owner sees every agreement; a shop admin sees their own shop's.
export async function listAgreements(shop?: string): Promise<Agreement[]> {
  const all = collection(fb().db, 'agreements');
  const snap = await getDocs(shop ? query(all, where('shop', '==', shop)) : all);
  const out: Agreement[] = [];
  snap.forEach((d) => out.push(agreementOf(d.id, d.data())));
  return out.sort((x, y) => y.createdAt - x.createdAt);
}
// The agreements waiting for (or signed by) the signed-in person, found by their email. For a
// shop owner who has no shop login yet: they sign first, then the super admin makes the login.
export async function myAgreements(email: string): Promise<Agreement[]> {
  const snap = await getDocs(query(collection(fb().db, 'agreements'), where('partnerEmail', '==', email.trim().toLowerCase())));
  const out: Agreement[] = [];
  snap.forEach((d) => out.push(agreementOf(d.id, d.data())));
  return out.sort((x, y) => y.createdAt - x.createdAt);
}
// Once the agreement is signed by both, the super admin makes the person who signed it the
// shop owner: their own account (the one they signed with) becomes the shop's owner login.
// The server checks the agreement: active, for this shop, signed by this account.
export async function makeShopOwner(a: Agreement): Promise<StaffInfo> {
  if (a.status !== 'active' || !a.signed) throw Object.assign(new Error('not-signed'), { code: 'not-signed' });
  return staffOf(a.signed.uid, await ask<Record<string, unknown>>('makeOwner', { agreement: a.id }));
}
export async function sendAgreement(input: { shop: string; title: string; version: string; body: string; partnerEmail: string; ownerName: string }): Promise<string> {
  const { auth, db } = fb();
  const ref = doc(collection(db, 'agreements'));
  await setDoc(ref, {
    shop: input.shop, title: input.title.slice(0, 120), version: input.version, body: input.body, hash: await fingerprint(input.body),
    partnerEmail: input.partnerEmail.trim().toLowerCase(), ownerName: input.ownerName.trim().slice(0, 80),
    createdAt: serverTimestamp(), createdBy: auth.currentUser!.uid, status: 'sent', signed: null, counter: null,
  });
  return ref.id;
}
// The partner signs the text they were shown: its fingerprint must still match the saved one.
export async function signAgreement(a: Agreement, name: string): Promise<void> {
  const { auth, db } = fb();
  const u = auth.currentUser!;
  const hash = await fingerprint(a.body);
  if (hash !== a.hash) throw Object.assign(new Error('changed'), { code: 'text-changed' });
  await updateDoc(doc(db, 'agreements', a.id), { status: 'signed', signed: { name: name.trim().slice(0, 80), email: u.email ?? '', uid: u.uid, at: serverTimestamp(), hash } });
}
export const countersignAgreement = (id: string, name: string) =>
  updateDoc(doc(fb().db, 'agreements', id), { status: 'active', counter: { name: name.trim().slice(0, 80), uid: fb().auth.currentUser!.uid, at: serverTimestamp() } });
export const withdrawAgreement = (id: string) => updateDoc(doc(fb().db, 'agreements', id), { status: 'withdrawn' });
