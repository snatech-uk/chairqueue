// Copies Hampton Barbers' ChairQueue records and everyone's logins from the old project into
// ChairQueue's own project: what belongs to ChairQueue itself into its main database, everything
// inside the shop into its owner's database. The old project is only ever read.
//   node scripts/project/move.mjs --account <google account> [--write]
// Without --write it reads, works everything out and says what it would do. It never overwrites a
// record or a login that is already there, stops at any record it does not know, and after writing
// reads everything back and compares. It prints counts, never anybody's details.
// Tests: --emulators, inside an emulator session (scripts/test-move.mjs).
import { FS as GOOGLE, has, must as google, opt, PROJECT, signIn } from './google.mjs';

const EMU = has('--emulators'), write = has('--write');
const FROM = opt('--from', EMU ? 'demo-old' : 'hampton-barbers'), TO = EMU ? 'demo-chairqueue' : PROJECT;
const SHOP = 'hampton-vale', BIZ = 'hampton-barbers', NAME = 'Hampton Barbers';
if (FROM === TO) throw new Error('From and to are the same project.');
if (EMU !== (FROM.startsWith('demo-') && TO.startsWith('demo-'))) throw new Error('Tests use demo- projects only, and nothing else does.');
if (!EMU) await signIn();
const FS = EMU ? `http://127.0.0.1:${process.env.HB_FS ?? 8080}/v1` : GOOGLE;
const AUTH = EMU ? `http://127.0.0.1:${process.env.HB_AUTH ?? 9099}/identitytoolkit.googleapis.com` : 'https://identitytoolkit.googleapis.com';
const must = !EMU ? google : async (method, url, body) => {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
};
const docs = (p, db) => `${FS}/projects/${p}/databases/${db}/documents`;

// Every record of a database, at every depth.
async function all(project, db) {
  const out = new Map();
  const walk = async (parent) => {
    const ids = (await must('POST', `${docs(project, db)}${parent && `/${parent}`}:listCollectionIds`, { pageSize: 500 }, project)).collectionIds ?? [];
    for (const c of ids) {
      const coll = parent ? `${parent}/${c}` : c;
      for (let t = ''; ;) {
        const page = await must('GET', `${docs(project, db)}/${coll}?pageSize=300&showMissing=true${t && `&pageToken=${encodeURIComponent(t)}`}`, null, project);
        for (const d of page.documents ?? []) { const path = d.name.split('/documents/')[1]; if (d.createTime) out.set(path, d.fields ?? {}); await walk(path); }
        t = page.nextPageToken ?? ''; if (!t) break;
      }
    }
  };
  await walk('');
  return out;
}
const str = (v) => ({ stringValue: v }), int = (n) => ({ integerValue: String(n) });
const old = await all(FROM, '(default)');
const main = new Map(), owner = new Map(), strange = [];

// ---------- where each record goes ----------
// A customer's details go to the shop's owner only if they have used the shop: a loyalty card, or a
// place in the queue. (The others get there the next time they join, as for any shop.)
const board = old.get(`boards/${SHOP}`), used = new Set(Object.keys(board?.t?.mapValue?.fields ?? {}));
for (const path of old.keys()) { const m = new RegExp(`^boards/${SHOP}/(?:loyalty|names)/([^/]+)`).exec(path); if (m) used.add(m[1]); }
for (const [path, f] of old) {
  const [top, id] = path.split('/');
  if (path === 'site/owner') { main.set(path, f); owner.set(path, f); }
  else if (path === 'site/live') owner.set(path, f);
  else if (path === `shops/${SHOP}`) { const d = { ...f, biz: str(BIZ) }; main.set(path, d); owner.set(path, d); }
  else if (['boards', 'menus', 'tryonShops'].includes(top) && id === SHOP) owner.set(path, f);
  else if (top === 'tickets') owner.set(path, f);
  else if (top === 'staff' && f.shop?.stringValue === SHOP) { owner.set(path, f); main.set(`logins/${id}`, { biz: str(BIZ), shop: str(SHOP), role: f.role }); }
  else if (/^customers\/[^/]+$/.test(path)) {
    main.set(path, used.has(id) ? { ...f, biz: { arrayValue: { values: [str(BIZ)] } } } : f);
    if (used.has(id)) owner.set(path, f);
  } else if (['tryonUsers', 'agreements', 'pictureReports'].includes(top) || path === 'site/template') main.set(path, f);
  else strange.push(path.replace(/[^/]+$/, '…'));
}
const now = Date.now(), business = { name: str(NAME), prices: str('shop'), createdAt: int(now), updatedAt: int(now) };
main.set(`businesses/${BIZ}`, business); owner.set(`businesses/${BIZ}`, business);

const count = (m) => { const n = {}; for (const p of m.keys()) { const k = p.split('/').filter((_, i) => i % 2 === 0).join('/'); n[k] = (n[k] ?? 0) + 1; } return Object.entries(n).map(([k, v]) => `${k} ${v}`).join(', '); };
console.log(`${FROM} → ${TO}${write ? '' : '  (DRY RUN: nothing is written)'}\n`);
console.log(`Read ${old.size} records.\n  ChairQueue's main database: ${count(main)}\n  ${NAME}' own database: ${count(owner)}`);
if (strange.length) { console.error(`\nStopped: records it does not know where to put: ${[...new Set(strange)].join(', ')}. Nothing was written.`); process.exit(1); }

// ---------- logins ----------
const loginsOf = async (p) => { const out = []; for (let t = ''; ;) { const g = await must('GET', `${AUTH}/v1/projects/${p}/accounts:batchGet?maxResults=500${t && `&nextPageToken=${encodeURIComponent(t)}`}`, null, p); out.push(...(g.users ?? [])); t = g.nextPageToken ?? ''; if (!t || !g.users?.length) return out; } };
const people = await loginsOf(FROM), google_ = people.filter((u) => u.providerUserInfo?.some((x) => x.providerId === 'google.com')).length;
console.log(`  Logins: ${people.length} (${people.filter((u) => u.passwordHash).length} with a password, ${google_} with Google)`);

const same = (a, b) => { const s = (v) => (Array.isArray(v) ? v.map(s) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, s(v[k])])) : v); return JSON.stringify(s(a)) === JSON.stringify(s(b)); };
if (!write) { console.log('\nDry run: nothing was written. Add --write to copy.'); process.exit(0); }

for (const [db, want] of [['(default)', main], [BIZ, owner]]) {
  const there = await all(TO, db), fresh = [...want].filter(([p]) => !there.has(p));
  for (let i = 0; i < fresh.length; i += 300) await must('POST', `${docs(TO, db)}:commit`, { writes: fresh.slice(i, i + 300).map(([p, fields]) => ({ update: { name: `projects/${TO}/databases/${db}/documents/${p}`, fields }, currentDocument: { exists: false } })) }, TO);
  console.log(`\n${db}: ${fresh.length} copied${want.size - fresh.length ? `, ${want.size - fresh.length} already there and left alone` : ''}`);
}
const have = new Set((await loginsOf(TO)).map((u) => u.localId)), move = people.filter((u) => !have.has(u.localId));
if (move.length) {
  // Passwords travel only as the sign-in service keeps them: scrambled, readable by nobody.
  const h = !EMU && move.some((u) => u.passwordHash) ? (await must('GET', `${AUTH}/admin/v2/projects/${FROM}/config`, null, FROM)).signIn?.hashConfig : null;
  if (!EMU && move.some((u) => u.passwordHash) && !h?.algorithm) throw new Error('The old project did not say how passwords are scrambled. Logins not copied.');
  const KEEP = ['localId', 'email', 'emailVerified', 'displayName', 'photoUrl', 'disabled', 'passwordHash', 'salt', 'createdAt', 'lastLoginAt'];
  const r = await must('POST', `${AUTH}/v1/projects/${TO}/accounts:batchCreate`, {
    users: move.map((u) => ({ ...Object.fromEntries(KEEP.filter((k) => u[k] !== undefined).map((k) => [k, u[k]])), // Google's own number for the person (rawId) is what links the login; the address form of it is refused.
      providerUserInfo: (u.providerUserInfo ?? []).filter((x) => x.providerId !== 'password').map(({ providerId, rawId, email, displayName, photoUrl }) => ({ providerId, rawId, ...(email ? { email } : {}), ...(displayName ? { displayName } : {}), ...(photoUrl ? { photoUrl } : {}) })) })),
    allowOverwrite: false, ...(h ? { hashAlgorithm: h.algorithm, signerKey: h.signerKey, saltSeparator: h.saltSeparator, rounds: h.rounds, memoryCost: h.memoryCost } : {}),
  }, TO);
  console.log(`logins: ${move.length - (r.error?.length ?? 0)} copied${r.error?.length ? `, ${r.error.length} refused: ${r.error.map((e) => e.message).join('; ').slice(0, 200)}` : ''}`);
}

// ---------- read back ----------
let bad = 0;
const check = (good, what) => { console.log(`${good ? '✓' : '✗'} ${what}`); if (!good) bad++; };
console.log('\nChecking');
for (const [db, want] of [['(default)', main], [BIZ, owner]]) {
  const there = await all(TO, db), ok = [...want].filter(([p, f]) => there.has(p) && (p.startsWith('businesses/') || same(there.get(p), f))).length;
  check(ok === want.size, `${db}: ${ok} of ${want.size} records the same`);
}
const after = new Map((await loginsOf(TO)).map((u) => [u.localId, u]));
const g = (u) => u.providerUserInfo?.find((x) => x.providerId === 'google.com')?.rawId;
const fine = people.filter((u) => { const v = after.get(u.localId); return v && v.email === u.email && g(v) === g(u) && Boolean(v.passwordHash) === Boolean(u.passwordHash); }).length;
check(fine === people.length, `logins: ${fine} of ${people.length} the same (id, address, Google link, password)`);
const still = await all(FROM, '(default)');
console.log(still.size === old.size && [...old].every(([p, f]) => same(still.get(p), f)) ? '✓ the old project is as it was' : '! the old project changed while copying (somebody used it): run this again, or compare by hand');
console.log(bad ? `\n${bad} check(s) failed.` : '\nAll copied.');
process.exit(bad ? 1 : 0);
