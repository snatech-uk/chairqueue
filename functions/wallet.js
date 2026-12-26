// Loyalty cards in Apple Wallet and Google Wallet. A customer who holds a shop's loyalty card
// asks for it from the app; the card is made and signed here, and brought up to date by itself
// each time the shop stamps it. It shows the shop's name and the stamps, and no personal details.
//
// Each half is switched on only once SNA Tech has its certificate (docs/app.md says how), in
// functions/.env, so that without them the rest of the functions still deploy:
//   Apple:  WALLET_APPLE=1, APPLE_TEAM_ID, APPLE_PASS_TYPE, and the secret APPLE_WALLET
//           ({ "cert", "key", "wwdr" }: the pass certificate, its key and Apple's own, as PEM text)
//   Google: WALLET_GOOGLE=1, GOOGLE_WALLET_ISSUER, and the secret GOOGLE_WALLET
//           (the service account's key file, as it is)
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { defineSecret } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createHash, createSign, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http2 from 'node:http2';

const APPLE = process.env.WALLET_APPLE === '1';
const GOOGLE = process.env.WALLET_GOOGLE === '1';
const REGION = 'europe-west2';
const PASS_TYPE = process.env.APPLE_PASS_TYPE ?? '';
const TEAM = process.env.APPLE_TEAM_ID ?? '';
const ISSUER = process.env.GOOGLE_WALLET_ISSUER ?? '';
const APPLE_WALLET = APPLE ? defineSecret('APPLE_WALLET') : null;
const GOOGLE_WALLET = GOOGLE ? defineSecret('GOOGLE_WALLET') : null;
const CORS = ['capacitor://localhost', 'https://localhost', 'https://chairqueue.com'];
let store = null;
const db = () => (store ??= getFirestore());

// The same card always has the same number, which gives away neither the shop nor the customer.
export const cardId = (shop, uid) => createHash('sha256').update(`cq-card|${shop}|${uid}`).digest('hex').slice(0, 32);
const whole = (x) => Math.max(0, Math.round(Number(x)) || 0);
// What the card says. `need` is how many paid haircuts earn a free one (0: the shop stopped it).
export function cardText(name, stamps, need) {
  const n = Math.min(stamps, need);
  return { shop: name, stamps: `${n} of ${need}`, next: !need ? 'This card has ended' : n >= need ? 'Your next haircut is free' : `${need - n} more until a free haircut` };
}
async function theCard(shop, uid) {
  const [c, s] = await Promise.all([db().doc(`boards/${shop}/loyalty/${uid}`).get(), db().doc(`shops/${shop}`).get()]);
  if (!c.exists) return null;
  return cardText(String(s.get('name') ?? 'Barber shop').slice(0, 40), whole(c.get('stamps')), whole(s.get('loyalty')));
}
// Who is asking, and for which shop: a signed-in customer who holds that shop's card.
async function asked(request) {
  if (!['password', 'google.com', 'apple.com'].includes(request.auth?.token?.firebase?.sign_in_provider)) throw new HttpsError('unauthenticated', 'Sign in first.');
  const shop = String(request.data?.shop ?? '');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(shop) || shop.length > 30) throw new HttpsError('invalid-argument', 'Which shop?');
  const card = await theCard(shop, request.auth.uid);
  if (!card) throw new HttpsError('failed-precondition', 'Join the loyalty card first.');
  return { shop, uid: request.auth.uid, card };
}

// ---------- Apple Wallet ----------
const icons = () => Object.fromEntries(['icon', 'icon@2x', 'icon@3x', 'logo', 'logo@2x', 'logo@3x'].map((n) => [`${n}.png`, readFileSync(new URL(`./wallet/${n}.png`, import.meta.url))]));
const applePapers = () => JSON.parse(APPLE_WALLET.value());
async function makePass(id, token, card) {
  const { PKPass } = await import('passkit-generator');
  const p = applePapers();
  const pass = new PKPass(icons(), { wwdr: p.wwdr, signerCert: p.cert, signerKey: p.key }, {
    passTypeIdentifier: PASS_TYPE, teamIdentifier: TEAM, organizationName: 'ChairQueue', serialNumber: id,
    description: `Loyalty card at ${card.shop}`, logoText: card.shop,
    backgroundColor: 'rgb(17, 18, 20)', foregroundColor: 'rgb(255, 255, 255)', labelColor: 'rgb(200, 200, 205)',
    webServiceURL: `https://${REGION}-${process.env.GCLOUD_PROJECT}.cloudfunctions.net/walletApplePasses`, authenticationToken: token,
    sharingProhibited: true,
  });
  pass.type = 'storeCard';
  pass.primaryFields.push({ key: 'stamps', label: 'STAMPS', value: card.stamps, changeMessage: 'Your card now has %@ stamps.' });
  pass.secondaryFields.push({ key: 'next', label: 'NEXT', value: card.next });
  pass.backFields.push({ key: 'how', label: 'How it works', value: 'Join the queue in ChairQueue with your account, or give the shop your mobile number at the till. Your card is stamped when your haircut is paid for.' }, { key: 'site', label: 'ChairQueue', value: 'https://chairqueue.com/account/' });
  return pass.getAsBuffer();
}
export const walletApple = !APPLE ? undefined : onCall({ region: REGION, secrets: [APPLE_WALLET], cors: CORS, maxInstances: 5 }, async (request) => {
  const { shop, uid, card } = await asked(request);
  const id = cardId(shop, uid), ref = db().doc(`walletPasses/${id}`);
  const token = (await ref.get()).get('token') ?? randomBytes(24).toString('hex');
  await ref.set({ shop, uid, token, at: Date.now() }, { merge: true });
  return { pass: (await makePass(id, token, card)).toString('base64') };
});
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
// The addresses an iPhone's Wallet itself calls (Apple's "Wallet web service"): to say it holds a
// card, to ask which cards changed, and to collect the new copy.
export const walletApplePasses = !APPLE ? undefined : onRequest({ region: REGION, secrets: [APPLE_WALLET], maxInstances: 5 }, async (req, res) => {
  const at = req.path.replace(/^\/+|\/+$/g, '').split('/');
  if (at[0] !== 'v1') return void res.sendStatus(404);
  if (at[1] === 'log') return void res.sendStatus(200);
  if (at[1] === 'devices' && at[3] === 'registrations' && at[4] === PASS_TYPE && /^[\w-]{1,100}$/.test(at[2])) {
    const device = at[2];
    if (!at[5]) {
      if (req.method !== 'GET') return void res.sendStatus(405);
      const since = Number(req.query.passesUpdatedSince ?? 0) || 0;
      const held = (await db().collection('walletPasses').where('devices', 'array-contains', device).get()).docs.filter((d) => whole(d.get('changed')) > since);
      if (!held.length) return void res.sendStatus(204);
      return void res.json({ serialNumbers: held.map((d) => d.id), lastUpdated: String(Math.max(...held.map((d) => whole(d.get('changed'))))) });
    }
    const pass = await passFor(req, at[5]);
    if (!pass) return void res.sendStatus(401);
    if (req.method === 'POST') {
      const push = String(req.body?.pushToken ?? '');
      if (!/^[0-9a-fA-F]{16,200}$/.test(push)) return void res.sendStatus(400);
      const had = (pass.get('devices') ?? []).includes(device);
      await pass.ref.update({ devices: FieldValue.arrayUnion(device), [`push.${device}`]: push });
      return void res.sendStatus(had ? 200 : 201);
    }
    if (req.method === 'DELETE') { await pass.ref.update({ devices: FieldValue.arrayRemove(device), [`push.${device}`]: FieldValue.delete() }); return void res.sendStatus(200); }
    return void res.sendStatus(405);
  }
  if (at[1] === 'passes' && at[2] === PASS_TYPE && at[3] && req.method === 'GET') {
    const pass = await passFor(req, at[3]);
    if (!pass) return void res.sendStatus(401);
    const card = (await theCard(pass.get('shop'), pass.get('uid'))) ?? cardText('ChairQueue', 0, 0);
    return void res.type('application/vnd.apple.pkpass').set('Last-Modified', new Date(whole(pass.get('changed')) || Date.now()).toUTCString()).send(await makePass(pass.id, pass.get('token'), card));
  }
  res.sendStatus(404);
});
async function passFor(req, id) {
  if (!/^[0-9a-f]{32}$/.test(id)) return null;
  const d = await db().doc(`walletPasses/${id}`).get();
  return d.exists && same(req.get('authorization') ?? '', `ApplePass ${d.get('token')}`) ? d : null;
}
// Tells each iPhone holding the card that there is a new copy to collect.
function nudge(tokens) {
  const p = applePapers();
  return new Promise((done) => {
    const c = http2.connect('https://api.push.apple.com', { cert: p.cert, key: p.key });
    const end = () => { c.close(); done(); };
    c.on('error', (e) => { logger.warn('wallet push failed', { why: String(e.message).slice(0, 120) }); done(); });
    let left = tokens.length;
    for (const t of tokens) {
      const r = c.request({ ':method': 'POST', ':path': `/3/device/${t}`, 'apns-topic': PASS_TYPE });
      r.on('close', () => { if (--left === 0) end(); });
      r.on('error', () => { /* counted when it closes */ });
      r.setTimeout(8000, () => r.close());
      r.resume();
      r.end('{}');
    }
  });
}

// ---------- Google Wallet ----------
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
export function signJwt(claims, key) {
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(claims)}`;
  return `${body}.${createSign('RSA-SHA256').update(body).sign(key, 'base64url')}`;
}
const googlePapers = () => JSON.parse(GOOGLE_WALLET.value());
export const googleCard = (issuer, id, card) => ({
  id: `${issuer}.${id}`, classId: `${issuer}.chairqueue-loyalty`, state: 'ACTIVE', accountName: card.next, accountId: id.slice(0, 8).toUpperCase(),
  loyaltyPoints: { label: 'Stamps', balance: { string: card.stamps } },
  textModulesData: [{ id: 'shop', header: 'Barber shop', body: card.shop }, { id: 'next', header: 'Next', body: card.next }],
});
const LOGO = { sourceUri: { uri: 'https://chairqueue.com/icon-512.png' }, contentDescription: { defaultValue: { language: 'en-GB', value: 'ChairQueue' } } };
export const googleClass = (issuer) => ({ id: `${issuer}.chairqueue-loyalty`, issuerName: 'ChairQueue', programName: 'Barber shop loyalty card', programLogo: LOGO, hexBackgroundColor: '#111214', reviewStatus: 'UNDER_REVIEW' });
export const walletGoogle = !GOOGLE ? undefined : onCall({ region: REGION, secrets: [GOOGLE_WALLET], cors: CORS, maxInstances: 5 }, async (request) => {
  const { shop, uid, card } = await asked(request);
  const id = cardId(shop, uid), key = googlePapers();
  await db().doc(`walletPasses/${id}`).set({ shop, uid, google: true, at: Date.now() }, { merge: true });
  const jwt = signJwt({ iss: key.client_email, aud: 'google', typ: 'savetowallet', iat: Math.floor(Date.now() / 1000), payload: { loyaltyClasses: [googleClass(ISSUER)], loyaltyObjects: [googleCard(ISSUER, id, card)] } }, key.private_key);
  return { link: `https://pay.google.com/gp/v/save/${jwt}` };
});
async function updateGoogle(id, patch) {
  const key = googlePapers(), now = Math.floor(Date.now() / 1000);
  const assertion = signJwt({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/wallet_object.issuer', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600 }, key.private_key);
  const t = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(10_000) })).json();
  const r = await fetch(`https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${ISSUER}.${id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${t.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(patch), signal: AbortSignal.timeout(10_000) });
  if (!r.ok && r.status !== 404) logger.warn('google wallet not updated', { status: r.status }); // 404: they never pressed Save
}

// A stamp was added, or the customer left the card: every phone holding a copy is brought up to date.
export const walletChanged = !APPLE && !GOOGLE ? undefined : onDocumentWritten(
  { document: 'boards/{shop}/loyalty/{uid}', region: REGION, secrets: [APPLE_WALLET, GOOGLE_WALLET].filter(Boolean), maxInstances: 5, retry: false },
  async (event) => {
    const { shop, uid } = event.params, id = cardId(shop, uid);
    const ref = db().doc(`walletPasses/${id}`), pass = await ref.get();
    if (!pass.exists) return;
    const gone = !event.data?.after?.exists;
    if (!gone && event.data.before?.get('stamps') === event.data.after.get('stamps')) return;
    if (GOOGLE && pass.get('google')) await updateGoogle(id, gone ? { state: 'INACTIVE' } : googleCard(ISSUER, id, await theCard(shop, uid))).catch((e) => logger.warn('google wallet not updated', { why: String(e.message).slice(0, 120) }));
    if (APPLE) {
      await ref.update({ changed: Date.now() });
      const tokens = Object.values(pass.get('push') ?? {});
      if (tokens.length) await nudge(tokens);
    }
    // They left the card or deleted their account: forget whose it was.
    if (gone) await ref.delete();
  },
);
