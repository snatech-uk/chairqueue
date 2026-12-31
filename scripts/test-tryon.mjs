// Haircut try-on: the server function (who may use it, the three free previews, the shop's
// monthly limit, nothing stored), the database rules around it, and the customer's page end to
// end. The picture service is replaced by a stand-in started here, so no real picture is made.
//   firebase emulators:exec --only auth,firestore,functions --project hampton-barbers "node scripts/test-tryon.mjs"
import http from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, signIn, newAccount, confirmEmail, editBoard, PHONE, LAPTOP } from './harness.mjs';

import { bizOf, P, url } from './where.mjs';
const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const FN = `http://127.0.0.1:5001/${P}/europe-west2/tryOn`;
const MONTH = new Date().toISOString().slice(0, 7);

// ---------- a stand-in for the picture service ----------
const picture = `data:image/jpeg;base64,${(await readFile('public/tryon/buzz-cut.jpg')).toString('base64')}`;
const photo = `data:image/jpeg;base64,${(await readFile('public/tryon/crew-cut.jpg')).toString('base64')}`;
const asked = [];
let answer = 200;
const once = []; // answers to give first, one per request, before falling back to `answer`
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    asked.push({ url: req.url, auth: req.headers.authorization, store: req.headers['x-fal-store-io'], body: JSON.parse(body || '{}') });
    const code = once.length ? once.shift() : answer;
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(code === 200 ? { images: [{ url: picture }] } : { detail: 'refused' }));
  });
});
await new Promise((r) => fake.listen(5899, '127.0.0.1', r));

// ---------- helpers ----------
const enc = (v) => typeof v === 'number' ? { integerValue: String(Math.round(v)) } : typeof v === 'boolean' ? { booleanValue: v }
  : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { stringValue: String(v) };
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const dec = (v) => 'integerValue' in v ? Number(v.integerValue) : 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue
  : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)])) : null;
const put = (path, o, headers = ADMIN) => fetch(url(path), { method: 'PATCH', headers, body: JSON.stringify({ fields: fields(o) }) });
const get = async (path, headers = ADMIN) => { const r = await fetch(url(path), { headers }); const d = await r.json(); return { status: r.status, data: d.fields ? dec({ mapValue: { fields: d.fields } }) : null, raw: JSON.stringify(d) }; };
const del = (path, headers = ADMIN) => fetch(url(path), { method: 'DELETE', headers });
const as = (token) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
const account = async (email) => { const a = await (await newAccount(email)).json(); return { uid: a.localId, token: a.idToken }; };
const member = async (email, name = 'Sam') => { const a = await account(email); await put(`customers/${a.uid}`, { name, email, mobile: '07700900123', at: 1, seen: Date.now() }); return a; };
const call = async (token, data) => {
  const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, result: j.result, code: j.error?.status, reason: j.error?.details?.reason };
};
// A shop is on ChairQueue's list and in its owner's database; both are written, as the site does.
const putShop = async (id, d) => { for (const db of ['', bizOf(id)]) await put(`@${db}/shops/${id}`, { ...d, biz: bizOf(id) }); };
const putBoth = async (id, d, headers) => { const a = await put(`shops/${id}`, { ...d, biz: bizOf(id) }, headers), b = await put(`@${bizOf(id)}/shops/${id}`, { ...d, biz: bizOf(id) }, headers); return { status: a.status === b.status ? a.status : `${a.status}/${b.status}` }; };
const shopDoc = (name, tryOn, tryCap = 0) => ({ name, place: '', phone: '', hours: '', directionsUrl: '', offer: 0, tryOn, tryCap, updatedAt: Date.now() });
const good = { shop: 'hampton-vale', top: 'buzz', sides: 'no-fade', beard: 'keep', image: photo, consent: true };
const mine = (uid) => get(`tryonUsers/${uid}/months/all`);
const made = async (shop) => (await get(`tryonShops/${shop}/months/${MONTH}`)).data?.n ?? 0;

await mkdir('.check', { recursive: true });
const browser = await launch();
// Blank pictures as a phone would send them: a white one, a black one, and a plain wall.
const blanks = async () => {
  const pg = await browser.newPage();
  const made = await pg.evaluate(() => {
    const draw = (fill) => { const c = document.createElement('canvas'); c.width = 768; c.height = 1024; const g = c.getContext('2d'); fill(g); g.fillRect(0, 0, 768, 1024); return c.toDataURL('image/jpeg', 0.86); };
    return { 'a white picture': draw((g) => { g.fillStyle = '#fff'; }), 'a black picture': draw((g) => { g.fillStyle = '#000'; }),
      'a plain wall': draw((g) => { const s = g.createLinearGradient(0, 0, 768, 1024); s.addColorStop(0, '#d8d2c6'); s.addColorStop(1, '#c4beb2'); g.fillStyle = s; }) };
  });
  await pg.close();
  return made;
};
try {
  // ---------- the page and the server must agree ----------
  const server = await import('../functions/styles.js');
  const lib = await readFile('src/lib/tryon.ts', 'utf8');
  const listed = (name) => [...(lib.match(new RegExp(`export const ${name}: Option\\[\\] = \\[([\\s\\S]*?)\\n\\];`))?.[1] ?? '').matchAll(/id: '([a-z-]+)'/g)].map((m) => m[1]);
  for (const [name, n] of [['TOPS', 9], ['SIDES', 7], ['BEARDS', 5]]) ok(listed(name).length === n && listed(name).join() === Object.keys(server[name]).join(), `choices: the page and the server offer the same ${n} for ${name.toLowerCase()}`, `${listed(name).join()} vs ${Object.keys(server[name]).join()}`);
  const looks = [...lib.matchAll(/\{ id: '([a-z-]+)', name: '[^']+', top: '([a-z-]+)', sides: '([a-z-]+)' \}/g)];
  ok(looks.length === 9 && looks.every((m) => server.validChoice({ top: m[2], sides: m[3], beard: 'keep' })), 'choices: every popular look is a top and sides the server knows', String(looks.length));
  ok(![...Object.values(server.TOPS), ...Object.values(server.SIDES)].some((t) => /beard/i.test(t)) && /Keep the beard and all facial hair exactly as they are now/.test(server.promptFor({ top: 'quiff', sides: 'mid-fade' })), 'choices: a haircut never changes a beard unless a beard style is chosen');
  ok(/Beard: trim the beard right down to short, even stubble\. Do not add facial hair where there is none now/.test(server.promptFor({ top: 'quiff', sides: 'mid-fade', beard: 'stubble' })), 'choices: a beard style is added only when chosen, and never adds a beard');
  const wording = server.promptFor({ top: 'quiff', sides: 'mid-fade' });
  ok(/ears must not become bigger or stick out more/.test(wording) && /do not add grey or white hairs/.test(wording) && /draw no stray hairs or lines/.test(wording), 'choices: the wording guards the ears, the hair color and stray lines');
  const freeOnServer = Number((await readFile('functions/index.js', 'utf8')).match(/const FREE_PREVIEWS = (\d+);/)?.[1]);
  const freeOnPage = Number(lib.match(/export const FREE_PREVIEWS = (\d+);/)?.[1]);
  ok(freeOnServer === 3 && freeOnPage === 3, 'free previews: the page and the server both say three', `${freeOnServer} ${freeOnPage}`);

  // ---------- setting up: an owner, and the shops ----------
  const owner = await account('owner@test.local');
  await putShop('hampton-vale', shopDoc('Hampton Barbers', 1));
  await putShop('kings', shopDoc('Kings Barbers', 1, 1));
  await putShop('rivergate', shopDoc('Rivergate Barbers', 0));

  // ---------- who may use it ----------
  let r = await call(null, good);
  ok(r.code === 'UNAUTHENTICATED' && asked.length === 0, 'server: nobody signed in is refused', JSON.stringify(r));
  const anon = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) })).json();
  r = await call(anon.idToken, good);
  ok(r.code === 'UNAUTHENTICATED', 'server: an anonymous visitor is refused', JSON.stringify(r));
  const bare = await account('nodetails@test.local');
  r = await call(bare.token, good);
  ok(r.code === 'FAILED_PRECONDITION' && r.reason === 'details', 'server: an account with no details is asked for them first', JSON.stringify(r));
  const fake = await (await newAccount('made-up@test.local', 'test-pass-1', false)).json();
  await put(`customers/${fake.localId}`, { name: 'Fay', email: 'made-up@test.local', mobile: '07700900123', at: 1, seen: Date.now() });
  r = await call(fake.idToken, good);
  ok(r.code === 'FAILED_PRECONDITION' && r.reason === 'confirm', 'server: an account whose email was never confirmed gets no previews', JSON.stringify(r));
  const sam = await member('sam@test.local');
  for (const [what, file] of Object.entries(await blanks())) {
    r = await call(sam.token, { ...good, image: file });
    ok(r.reason === 'blank', `server: ${what} is refused as blank, both times it is sent`, JSON.stringify(r));
    r = await call(sam.token, { ...good, image: file });
    ok(r.reason === 'blank', `server: ${what} again`, JSON.stringify(r));
  }
  r = await call(sam.token, { ...good, shop: 'rivergate' });
  ok(r.reason === 'off', 'server: a shop that has not switched it on makes no pictures', JSON.stringify(r));
  r = await call(sam.token, { ...good, shop: 'elsewhere' });
  ok(r.code === 'INVALID_ARGUMENT' && r.reason === 'shop', 'server: an unknown shop is refused', JSON.stringify(r));
  r = await call(sam.token, { ...good, top: 'make me a film star' });
  ok(r.code === 'INVALID_ARGUMENT' && r.reason === 'style', 'server: only the listed haircuts can be asked for', JSON.stringify(r));
  r = await call(sam.token, { ...good, sides: 'anything' });
  const r2 = await call(sam.token, { ...good, beard: 'shave it into a message' });
  ok(r.reason === 'style' && r2.reason === 'style', 'server: and only the listed fades and beard styles', `${r.reason} ${r2.reason}`);
  r = await call(sam.token, { ...good, image: 'data:image/png;base64,AAAA' });
  ok(r.reason === 'photo', 'server: a file that is not a JPEG photo is refused', JSON.stringify(r));
  r = await call(sam.token, { ...good, image: `data:image/jpeg;base64,${'A'.repeat(1_500_000)}` });
  ok(r.reason === 'photo', 'server: a photo that is too large is refused', JSON.stringify(r));
  r = await call(sam.token, { ...good, image: 'https://example.com/someone.jpg' });
  ok(r.reason === 'photo', 'server: a link to a photo somewhere else is refused', JSON.stringify(r));
  r = await call(sam.token, { ...good, consent: false });
  ok(r.reason === 'consent', 'server: no picture without the member agreeing first', JSON.stringify(r));
  ok(asked.length === 0, 'server: none of those refusals reached the picture service', String(asked.length));
  ok((await mine(sam.uid)).data === null, 'server: and none of them used a preview');

  // ---------- a picture is made ----------
  r = await call(sam.token, good);
  ok(r.result?.image === picture && r.result?.used === 1 && r.result?.free === 3, 'server: a member gets their picture back, and one of three free previews is counted', JSON.stringify({ ...r, result: r.result && { ...r.result, image: `${String(r.result.image).slice(0, 30)}…` } }));
  const sent = asked[0] ?? { body: { prompt: '' } };
  ok(asked.length === 1 && sent.url === '/fal-ai/nano-banana-2/edit', 'server: one request went to the picture service', `${asked.length} ${sent?.url}`);
  ok(sent.auth === 'Key not-a-real-key-for-local-tests' && sent.store === '0', 'server: it used the server’s own key and asked for nothing to be kept', `${sent.auth} ${sent.store}`);
  ok(sent.body.image_urls?.[0] === photo && sent.body.prompt.includes(server.TOPS.buzz) && sent.body.prompt.includes(server.SIDES['no-fade']) && /Keep the beard and all facial hair exactly/.test(sent.body.prompt) && /Keep everything else exactly the same/.test(sent.body.prompt) && /Do not turn, tilt or move the head/.test(sent.body.prompt), 'server: it sent the photo with the fixed wording for that top and fade, beard untouched', sent.body.prompt?.slice(0, 120));
  let count = await mine(sam.uid);
  ok(count.data?.n?.total === 1 && count.data?.n?.['hampton-vale'] === 1 && count.data?.until > Date.now() + 1e12 && count.data?.consentAt > 0, 'server: the member’s running total is saved, with when they agreed', count.raw.slice(0, 220));
  ok(await made('hampton-vale') === 1, 'server: the shop’s count for the month is saved');
  const stored = `${count.raw}${(await get(`tryonShops/hampton-vale/months/${MONTH}`)).raw}${(await get(`customers/${sam.uid}`)).raw}`;
  ok(!/base64|data:image/.test(stored) && stored.length < 3000, 'server: no photo and no picture is stored anywhere', String(stored.length));

  // ---------- three free previews, in total ----------
  r = await call(sam.token, { ...good, top: 'crew', sides: 'skin-fade', beard: 'line-up' });
  ok(r.result?.used === 2 && asked.at(-1).body.prompt.includes(server.TOPS.crew) && asked.at(-1).body.prompt.includes(server.SIDES['skin-fade']) && asked.at(-1).body.prompt.includes(server.BEARDS['line-up']), 'server: the second free preview works, with a chosen fade and beard style', JSON.stringify(r.code ?? r.result?.used));
  r = await call(sam.token, { shop: 'hampton-vale', view: 'turn', image: picture, consent: true });
  ok(r.result?.image === picture && r.result?.used === 3, 'side and back: a member gets the second picture, and it counts as one preview', JSON.stringify(r.code ?? r.result?.used));
  ok(asked.at(-1).body.prompt === server.TURN_PROMPT && asked.at(-1).body.aspect_ratio === '3:2' && asked.at(-1).body.image_urls[0] === picture && /Left panel: the person seen from their left side/.test(server.TURN_PROMPT) && /Right panel: the person seen from directly behind/.test(server.TURN_PROMPT), 'side and back: it sends the front picture with its own fixed wording, and nothing typed by the customer');
  const n3 = asked.length;
  r = await call(sam.token, good);
  ok(r.code === 'RESOURCE_EXHAUSTED' && r.reason === 'member' && asked.length === n3, 'server: the fourth is refused, and the picture service is not asked', `${r.code} ${r.reason} ${asked.length - n3}`);
  r = await call(sam.token, { ...good, shop: 'kings' });
  ok(r.code === 'RESOURCE_EXHAUSTED' && r.reason === 'member' && asked.length === n3, 'server: the three are in total, so another shop gives no more', `${r.code} ${r.reason}`);
  r = await call(sam.token, { shop: 'hampton-vale', view: 'turn', image: picture, consent: true });
  ok(r.reason === 'member', 'server: and the side and back needs a preview too', JSON.stringify(r));
  count = await mine(sam.uid);
  ok(count.data?.n?.total === 3 && await made('hampton-vale') === 3, 'server: the member’s total stays at three and the shop’s count at three', count.raw.slice(0, 160));
  const kim = await member('kim@test.local', 'Kim');
  r = await call(kim.token, { shop: 'hampton-vale', view: 'turn', image: 'not a picture', consent: true });
  ok(r.reason === 'photo', 'side and back: it still refuses anything that is not a JPEG picture', JSON.stringify(r));
  r = await call(kim.token, { shop: 'rivergate', view: 'turn', image: picture, consent: true });
  ok(r.reason === 'off', 'side and back: and a shop with try-on off', JSON.stringify(r));

  // ---------- the shop's monthly limit ----------
  r = await call(kim.token, { ...good, shop: 'kings' });
  ok(r.result?.used === 1 && await made('kings') === 1, 'server: a shop with a limit of one picture makes that one', JSON.stringify(r.code ?? r.result?.used));
  const alex = await member('alex@test.local', 'Alex');
  const nCap = asked.length;
  r = await call(alex.token, { ...good, shop: 'kings' });
  ok(r.code === 'RESOURCE_EXHAUSTED' && r.reason === 'shop' && asked.length === nCap, 'server: a shop at its monthly limit makes no more pictures', `${r.code} ${r.reason} ${asked.length - nCap}`);
  ok((await mine(alex.uid)).data === null, 'server: and the member who was refused loses no preview');

  // ---------- when the picture service fails ----------
  answer = 500;
  r = await call(alex.token, good);
  ok(r.code === 'UNAVAILABLE' && r.reason === 'busy', 'server: a failure at the picture service is reported as "try again"', JSON.stringify(r));
  ok(((await mine(alex.uid)).data?.n?.total ?? 0) === 0 && await made('hampton-vale') === 3, 'server: a failed picture costs the member and the shop nothing');
  answer = 422;
  r = await call(alex.token, good);
  ok(r.code === 'FAILED_PRECONDITION' && r.reason === 'photo', 'server: a photo the service refuses is reported as a photo problem', JSON.stringify(r));
  answer = 200;
  const lee = await member('lee@test.local', 'Lee');
  once.push(422);
  const n422 = asked.length;
  r = await call(lee.token, good);
  ok(r.result?.used === 1 && asked.length === n422 + 2, 'server: when the picture service fails once for no lasting reason, it tries once more and the member gets the picture', `${r.code ?? 'ok'} ${asked.length - n422}`);
  // Two requests at the same moment cannot both take the last preview.
  await call(alex.token, good);
  await call(alex.token, good);
  const both = await Promise.all([call(alex.token, good), call(alex.token, good)]);
  ok(both.filter((x) => x.result).length === 1 && both.filter((x) => x.reason === 'member').length === 1 && (await mine(alex.uid)).data?.n?.total === 3, 'server: two requests at once cannot both take the last free preview', JSON.stringify(both.map((x) => x.code ?? 'ok')));

  // ---------- database rules ----------
  ok((await mine(sam.uid)).status === 200 && (await get(`tryonUsers/${sam.uid}/months/all`, as(sam.token))).status === 200, 'rules: a member can see their own count');
  ok((await get(`tryonUsers/${sam.uid}/months/all`, as(alex.token))).status === 403, 'rules: nobody else can see it');
  ok((await put(`tryonUsers/${sam.uid}/months/all`, { n: { total: 0 }, until: 1 }, as(sam.token))).status === 403, 'rules: a member cannot reset their own count');
  ok((await del(`tryonUsers/${sam.uid}/months/all`, as(sam.token))).status === 403, 'rules: or delete it to get the free previews again');
  await put(`tryonUsers/${sam.uid}/months/2020-01`, { n: { kings: 3 }, until: 1580515200000 });
  ok((await del(`tryonUsers/${sam.uid}/months/2020-01`, as(alex.token))).status === 403 && (await del(`tryonUsers/${sam.uid}/months/2020-01`, as(sam.token))).status === 200, 'rules: a member (and only that member) can remove an old count that is past its date');
  ok((await get(`tryonShops/hampton-vale/months/${MONTH}`, as(owner.token))).status === 200, 'rules: the owner can see how many pictures a shop has made');
  ok((await get(`tryonShops/hampton-vale/months/${MONTH}`, as(sam.token))).status === 403, 'rules: a customer cannot');
  ok((await put(`tryonShops/hampton-vale/months/${MONTH}`, { n: 0, until: 1 }, as(owner.token))).status === 403, 'rules: nobody can change a shop’s count by hand, not even the owner');
  ok((await putBoth('kings', shopDoc('Kings Barbers', 1, 100), as(owner.token))).status === 200, 'rules: the owner can switch try-on on and set a shop’s monthly limit');
  ok((await putBoth('kings', shopDoc('Kings Barbers', 21, 100), as(owner.token))).status === 403 && (await putBoth('kings', shopDoc('Kings Barbers', 1, 5001), as(owner.token))).status === 403, 'rules: but not with a value out of range or a limit above 5000 pictures');
  ok((await putBoth('kings', shopDoc('Kings Barbers', 1, 100), as(sam.token))).status === 403, 'rules: a customer cannot switch try-on on');
  ok((await put(`boards/hampton-vale/names/${sam.uid}`, { name: 'Sam', at: Date.now(), want: 'Skin fade, textured crop' }, as(sam.token))).status === 200, 'rules: a customer can add the haircut they want to their own ticket');
  ok((await put(`boards/hampton-vale/names/${sam.uid}`, { name: 'Sam', at: Date.now(), want: 'x'.repeat(81) }, as(sam.token))).status === 403, 'rules: but not a long message');
  ok((await put(`boards/hampton-vale/names/${alex.uid}`, { name: 'Alex', at: Date.now(), want: 'Buzz cut' }, as(sam.token))).status === 403, 'rules: and not on someone else’s ticket');
  await del(`boards/hampton-vale/names/${sam.uid}`);

  // ---------- the websites and the queue page ----------
  await putShop('kings', shopDoc('Kings Barbers', 1, 0));
  await del(`tryonShops/kings/months/${MONTH}`);
  const shown = (pg, sel) => pg.$eval(sel, (e) => e.getBoundingClientRect().height > 0 && !e.closest('[hidden]')).catch(() => false);
  const stepIs = (pg, name, ms = 20000) => pg.waitForFunction((n) => { const el = document.querySelector(`[data-step="${n}"]`); return el && !el.hidden; }, { timeout: ms }, name).then(() => true, () => false);
  const visitor = await browser.createBrowserContext();
  const off = await open(visitor, '/try/rivergate/?emulator', PHONE, 'try-off');
  ok(await stepIs(off, 'off') && /not switched on/.test(await txt(off, '[data-step="off"]')), 'page: a shop without try-on says so and offers nothing else', await txt(off, '[data-step="off"]'));
  ok(!(await shown(off, '[data-take]')) && !(await shown(off, '[data-si-root]')), 'page: no camera button and no sign-in there');
  const q0 = await open(visitor, '/queue/rivergate/?emulator', PHONE, 'queue-off');
  await sleep(1500);
  ok(!(await shown(q0, '[data-tryon-link]')), 'queue page: no try-on link at a shop that has not switched it on');
  const q1 = await open(visitor, '/queue/kings/?emulator', PHONE, 'queue-on');
  ok(await q1.waitForFunction(() => { const a = document.querySelector('[data-tryon-link]'); return a && !a.hidden; }, { timeout: 15000 }).then(() => true, () => false) && (await q1.$eval('[data-tryon-link]', (a) => a.getAttribute('href'))).endsWith('/try/kings/'), 'queue page: a shop with try-on shows the link to its own try-on page');
  ok(/Members get 3 free previews/.test(await txt(q1, '[data-tryon-link]')) && !/free for members/i.test(await txt(q1, '[data-tryon-link]')), 'queue page: the link says three free previews, not "free"', await txt(q1, '[data-tryon-link]'));
  await sleep(1500);
  // The front page tells customers what an account gets them, and lists only perks a shop really offers.
  const home = await open(visitor, '/find-a-barber/?emulator', PHONE, 'front-page');
  ok(await home.waitForFunction(() => { const el = document.querySelector('[data-perk="tryon"]'); return el && !el.hidden; }, { timeout: 15000 }).then(() => true, () => false) && /3 free previews/.test(await txt(home, '[data-perk="tryon"]')), 'front page: with a shop offering try-on, customers are told about it and the three free previews', await txt(home, '[data-perk="tryon"]'));
  ok(!(await shown(home, '[data-perk="offer"]')), 'front page: a member discount is not mentioned while no shop offers one');
  const cust = await txt(home, '#customers');
  ok(/you need a free account/.test(cust) && /Your first name/.test(cust) && /Your email/.test(cust) && /Your mobile number/.test(cust) && /no date of birth, no home address, no card details/.test(cust), 'front page: it says an account is needed to join, and exactly which three details are asked for', cust.slice(0, 160));
  ok((await home.$eval('#customers [data-acct-cta]', (a) => a.getAttribute('href'))).endsWith('/account/?new=1') && await home.$eval('header img', (i) => i.getAttribute('src').endsWith('/brand/chairqueue-icon.svg') && i.naturalWidth > 0) && await home.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'front page: it links to creating an account, shows the ChairQueue icon, and fits a phone');
  await off.close(); await q0.close(); await q1.close(); await home.close();

  // ---------- the customer's page ----------
  const T = await open(visitor, '/try/kings/?emulator', PHONE, 'try-page');
  ok(await stepIs(T, 'signin'), 'page: signed out, it asks you to sign in first');
  ok(!(await shown(T, '[data-take]')) && !(await shown(T, '.tr__grid')), 'page: signed out, there is no camera button and no haircut list');
  ok(/Premium feature · 3 free previews/.test(await txt(T, '.tr__kicker')), 'page: it is labelled a premium feature with three free previews', await txt(T, '.tr__kicker'));
  await newAccount('jo@test.local', 'test-pass-1', false);
  await signIn(T, '[data-step="signin"] [data-si-form]', 'jo@test.local');
  ok(await stepIs(T, 'confirm') && /emailed a link to jo@test\.local/.test(await txt(T, '[data-step="confirm"]')), 'page: an email login that was never confirmed is asked to confirm it first', await txt(T, '[data-step="confirm"]'));
  await confirmEmail(T, 'jo@test.local');
  ok(await stepIs(T, 'details'), 'page: a new member is asked for a first name and mobile');
  await submit(T, '[data-details]');
  ok(await waitText(T, '[data-details-msg]', /first name/), 'page: the details cannot be skipped', await txt(T, '[data-details-msg]'));
  await setValue(T, '[data-details] input[name=name]', 'Jo');
  await setValue(T, '[data-details] input[name=mobile]', 'not a number');
  await submit(T, '[data-details]');
  ok(await waitText(T, '[data-details-msg]', /mobile number/), 'page: a mobile number is needed', await txt(T, '[data-details-msg]'));
  await setValue(T, '[data-details] input[name=mobile]', '07700 900456');
  await submit(T, '[data-details]');
  ok(await stepIs(T, 'consent'), 'page: then it explains how the photo is used');
  const consent = await txt(T, '[data-step="consent"]');
  ok(/outside the UK/.test(consent) && /does not keep your photo/.test(consent) && /18 or over/.test(consent) && /not a promise/.test(consent), 'page: the explanation covers where the photo goes, what is kept, age and "not a promise"', consent.slice(0, 160));
  await submit(T, '[data-consent]');
  ok(await waitText(T, '[data-consent-msg]', /Tick the box/) && !(await shown(T, '[data-take]')), 'page: it does not start until the box is ticked');
  await tap(T, '[data-consent] input[name=ok]');
  await submit(T, '[data-consent]');
  ok(await stepIs(T, 'photo') && await shown(T, '[data-take]') && await shown(T, '[data-choose]'), 'page: after agreeing, it offers "Take a selfie" and "Choose a photo"');
  ok(await waitText(T, '[data-left]', /^3 of 3 free previews left$/), 'page: it shows the free previews left', await txt(T, '[data-left]'));
  const reached = asked.length;
  for (const [what, file] of Object.entries(await blanks())) {
    await writeFile('.check/blank.jpg', Buffer.from(file.split(',')[1], 'base64'));
    await (await T.$('[data-pick]')).uploadFile('.check/blank.jpg');
    ok(await waitText(T, '[data-photo-msg]', /looks blank or too dark.*No preview was used/) && await stepIs(T, 'photo'), `page: ${what} is not accepted as a photo`, await txt(T, '[data-photo-msg]'));
  }
  ok(asked.length === reached && await waitText(T, '[data-left]', /^3 of 3 free previews left$/), 'page: a blank photo reaches nobody and uses no preview', await txt(T, '[data-left]'));
  await (await T.$('[data-pick]')).uploadFile('public/tryon/crew-cut.jpg');
  ok(await stepIs(T, 'style'), 'page: with a photo chosen, it shows the haircuts');
  ok((await T.$$eval('[data-look]', (bs) => bs.filter((b) => b.getBoundingClientRect().height > 0).length)) === 9, 'page: all nine popular looks are there');
  ok((await T.$$eval('[data-top]', (bs) => bs.length)) === 9 && (await T.$$eval('[data-sides]', (bs) => bs.length)) === 7 && (await T.$$eval('[data-beard]', (bs) => bs.length)) === 5, 'page: and the choices for the top, the fade and the beard');
  ok(await T.$eval('[data-beard="keep"]', (b) => b.getAttribute('aria-checked') === 'true'), 'page: the beard starts on "Leave it as it is"');
  ok(await T.$eval('[data-go]', (b) => b.disabled && /Pick a look/.test(b.textContent)), 'page: "Show me" waits until a look is picked');
  await tap(T, '[data-top="quiff"]');
  ok(await T.$eval('[data-go]', (b) => b.disabled && /Now pick the sides and back/.test(b.textContent)), 'page: with only the top chosen, it asks for the sides');
  ok(!(await T.evaluate(() => JSON.stringify({ ...localStorage }).includes('data:image'))), 'page: the photo is not saved on the device');
  // The button lives in a solid bar at the bottom of the screen, never on top of the pictures.
  const bar = await T.evaluate(() => { const d = document.querySelector('.tr__dock').getBoundingClientRect(); const b = document.querySelector('[data-go]').getBoundingClientRect(); const cs = getComputedStyle(document.querySelector('.tr__dock')); return { atBottom: Math.abs(d.bottom - window.innerHeight) <= 1, inside: b.top >= d.top && b.bottom <= d.bottom + 1, solid: cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && !/, 0(\.\d+)?\)$/.test(cs.backgroundColor), sticky: cs.position === 'sticky' }; });
  ok(bar.atBottom && bar.inside && bar.solid && bar.sticky, 'page: "Show me" sits in a solid bar pinned to the bottom of the screen, not over the pictures', JSON.stringify(bar));
  // When the picture cannot be made, the message is where the customer is looking.
  await tap(T, '[data-look="french-crop"]');
  await T.evaluate(() => window.scrollTo(0, 0));
  answer = 500;
  await tap(T, '[data-go]');
  ok(await waitText(T, '[data-style-msg]', /could not be made\. Your preview was not used/), 'page: a failure says so, and that no preview was used', await txt(T, '[data-style-msg]'));
  await sleep(700);
  ok(await T.evaluate(() => { const m = document.querySelector('[data-style-msg]').getBoundingClientRect(), dock = document.querySelector('.tr__dock').getBoundingClientRect(); return m.top >= 0 && m.bottom <= dock.top && document.activeElement.matches('[data-style-msg]'); }), 'page: and the message is on the screen, above the bar, not somewhere below', await T.evaluate(() => JSON.stringify([document.querySelector('[data-style-msg]').getBoundingClientRect(), document.querySelector('.tr__dock').getBoundingClientRect().top])));
  answer = 200;
  const before = asked.length;
  await tap(T, '[data-look="french-crop"]');
  ok(await T.$eval('[data-go]', (b) => !b.disabled && /^Show me$/.test(b.textContent.trim())) && /^Your choice: French crop, mid fade$/.test(await txt(T, '[data-summary]')) && await T.$eval('[data-look="french-crop"]', (b) => b.getAttribute('aria-pressed') === 'true') && await T.$eval('[data-top="french-crop"]', (b) => b.getAttribute('aria-checked') === 'true') && await T.$eval('[data-sides="mid-fade"]', (b) => b.getAttribute('aria-checked') === 'true'), 'page: a popular look fills in the top and the fade, and says so', await txt(T, '[data-summary]'));
  await tap(T, '[data-go]');
  ok(await stepIs(T, 'result'), 'page: the picture comes back and is shown');
  ok(asked.length === before + 1 && asked.at(-1).body.prompt.includes(server.TOPS['french-crop']) && asked.at(-1).body.prompt.includes(server.SIDES['mid-fade']) && /Keep the beard and all facial hair exactly/.test(asked.at(-1).body.prompt) && asked.at(-1).body.image_urls[0].startsWith('data:image/jpeg;base64,'), 'page: it asked for exactly that look, beard untouched, with the photo as a JPEG');
  ok((await T.$eval('[data-after]', (i) => i.src)) === picture && /^French crop, mid fade$/.test(await txt(T, '[data-result-name]')), 'page: the result shows the new picture and the look’s name');
  ok(await waitText(T, '[data-left]', /^2 of 3 free previews left$/), 'page: one preview has been used', await txt(T, '[data-left]'));
  ok((await T.$eval('[data-save]', (a) => a.getAttribute('download') === 'my-haircut.jpg' && a.href.startsWith('data:image/jpeg'))), 'page: the picture can be saved to the phone');
  await T.$eval('[data-slide]', (i) => { i.value = '80'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  ok((await T.$eval('[data-compare]', (c) => c.style.getPropertyValue('--x'))) === '80%', 'page: the before and after slider moves');
  ok(await T.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'page: nothing runs off the side of a phone screen');
  await tap(T, '[data-want]');
  ok(await waitText(T, '[data-result-msg]', /Join the queue and your barber will see “Wants: French crop, mid fade”/) && await shown(T, '[data-join-link]'), 'page: "I want this one" saves the choice and offers the queue', await txt(T, '[data-result-msg]'));
  await tap(T, '[data-another]');
  ok(await stepIs(T, 'style') && /French crop, mid fade/.test(await txt(T, '[data-summary]')), 'page: "Try another haircut" goes back to the choices with the same photo and the last look');
  await tap(T, '[data-top="quiff"]');
  await tap(T, '[data-sides="skin-fade"]');
  await tap(T, '[data-beard="line-up"]');
  ok(/^Your choice: Quiff, skin fade, beard: line-up$/.test(await txt(T, '[data-summary]')) && await T.$eval('[data-look="french-crop"]', (b) => b.getAttribute('aria-pressed') === 'false'), 'page: the customer can build their own top, fade and beard', await txt(T, '[data-summary]'));
  await tap(T, '[data-go]');
  await stepIs(T, 'result');
  ok(asked.at(-1).body.prompt.includes(server.TOPS.quiff) && asked.at(-1).body.prompt.includes(server.SIDES['skin-fade']) && asked.at(-1).body.prompt.includes(server.BEARDS['line-up']) && /^Quiff, skin fade, beard: line-up$/.test(await txt(T, '[data-result-name]')), 'page: and that exact combination is what is asked for and shown', await txt(T, '[data-result-name]'));
  ok(await waitText(T, '[data-left]', /^1 of 3 free previews left$/), 'page: two previews have been used', await txt(T, '[data-left]'));

  // ---------- the side and back, on the page: the third and last free preview ----------
  ok(/See the side and back \(uses 1 preview\)/.test(await txt(T, '[data-turn]')) && !(await shown(T, '[data-turn-box]')) && !(await shown(T, '[data-paid-note]')), 'side and back: the result offers it, and says it uses a preview', await txt(T, '[data-turn]'));
  const n0 = asked.length;
  await tap(T, '[data-turn]');
  ok(await T.waitForFunction(() => { const b = document.querySelector('[data-turn-box]'); return b && !b.hidden; }, { timeout: 20000 }).then(() => true, () => false), 'side and back: the second picture appears under the first');
  ok(asked.length === n0 + 1 && asked.at(-1).body.prompt === server.TURN_PROMPT && asked.at(-1).body.image_urls[0] === picture, 'side and back: it was made from the front picture the customer was shown');
  ok(/AI’s impression/.test(await txt(T, '[data-turn-box]')) && /not seen the back of your head/.test(await txt(T, '[data-turn-box]')), 'side and back: the page says plainly that it is the AI’s impression', await txt(T, '[data-turn-box]'));
  ok(await waitText(T, '[data-left]', /^Free previews used$/) && !(await shown(T, '[data-turn]')) && await shown(T, '[data-save-turn]'), 'side and back: it used the last preview, the button is gone and the picture can be saved', await txt(T, '[data-left]'));

  // ---------- the free previews are finished: more is a paid feature ----------
  ok(await shown(T, '[data-paid-note]') && /last free preview\. More previews are a paid feature, coming in the ChairQueue app/.test(await txt(T, '[data-paid-note]')), 'paid: after the last free preview, the result says more is a paid feature', await txt(T, '[data-paid-note]'));
  ok(await T.$eval('[data-another]', (b) => b.disabled), 'paid: and "Try another haircut" is switched off');
  await T.reload({ waitUntil: 'load' });
  ok(await stepIs(T, 'paid') && /You have used your 3 free previews/.test(await txt(T, '[data-step="paid"]')) && /paid feature, coming later/.test(await txt(T, '[data-step="paid"]')), 'paid: coming back later shows "you have used your 3 free previews" and that more is paid', await txt(T, '[data-step="paid"]'));
  ok(!(await shown(T, '[data-take]')) && !(await shown(T, '.tr__grid')) && !/month/i.test(await txt(T, '[data-step="paid"]').then((t) => t.replace('do not come back each month', ''))), 'paid: with no camera button and no haircut list, and no promise of more next month');
  const nPaid = asked.length;
  const jo = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'jo@test.local', password: 'test-pass-1', returnSecureToken: true }) })).json();
  r = await call(jo.idToken, { ...good, shop: 'kings' });
  ok(r.reason === 'member' && asked.length === nPaid, 'paid: asking the server directly for a fourth is refused too', JSON.stringify(r));

  // ---------- the choice reaches the barber ----------
  const kept = JSON.parse(await T.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k === 'hb-want-v1')))));
  ok(/quiff/.test(kept['hb-want-v1'] ?? '') === false && /"top":"french-crop","sides":"mid-fade","beard":"keep"/.test(kept['hb-want-v1'] ?? ''), 'want: only the three choices are kept on the device', JSON.stringify(kept));
  const own = await browser.createBrowserContext();
  const A = await open(own, '/admin/live/?shop=kings&emulator', LAPTOP, 'owner-desk');
  await signIn(A, '#qd-signin');
  await A.waitForSelector('[data-open]', { visible: true, timeout: 20000 });
  await tap(A, '[data-open]');
  await waitText(A, '#qd-status', /Live for everyone/);
  const Q = await open(visitor, '/queue/kings/?emulator&join=1', PHONE, 'jo-queue');
  await Q.waitForSelector('#join-dialog[open]', { timeout: 20000 }).catch(() => tap(Q, '[data-join]'));
  await Q.waitForFunction(() => { const f = document.querySelector('[data-join-form]'); return f && !f.hidden; }, { timeout: 20000 });
  await submit(Q, '[data-join-form]');
  await Q.waitForFunction(() => { const t = document.querySelector('[data-ticket]'); return t && !t.hidden; }, { timeout: 20000 });
  let named = null;
  for (let i = 0; i < 20 && !named?.want; i++) { await sleep(400); const all = await (await fetch(`${url('boards/kings/names')}?pageSize=20`, { headers: ADMIN })).json(); named = (all.documents ?? []).map((d) => dec({ mapValue: { fields: d.fields } }))[0] ?? null; }
  ok(named?.name === 'Jo' && named?.want === 'French crop, mid fade', 'want: joining the queue passes the haircut to the shop with the first name', JSON.stringify(named));

  // The customer arrives; the barber's own screen shows what they want, before and after calling them.
  const joId = Object.keys((await (await fetch(url('boards/kings'), { headers: ADMIN })).json()).fields.t.mapValue.fields)[0];
  await editBoard({ [`t.\`${joId}\`.s`]: 'here', [`t.\`${joId}\`.arr`]: Date.now() }, 'kings');
  const B = await open(own, '/barber/?shop=kings&emulator', PHONE, 'barber');
  await B.waitForSelector('[data-me="b1"]', { timeout: 20000 });
  await tap(B, '[data-me="b1"]');
  await sleep(800);
  if (await B.$('[data-shift="on"]')) await tap(B, '[data-shift="on"]');
  ok(await waitText(B, '[data-chair]', /Next for you 1 Jo Wants: French crop, mid fade/), 'want: the barber sees "Wants: French crop, mid fade" under the next customer’s name', await txt(B, '[data-chair]'));
  await tap(B, '[data-call]');
  ok(await waitText(B, '[data-chair]', /In your chair 1 Jo Wants: French crop, mid fade/), 'want: and still sees it once the customer is in the chair', await txt(B, '[data-chair]'));
  ok(await waitText(A, '.u-chair.is-busy', /Jo · wants French crop, mid fade/), 'want: the shop’s desk shows it next to the chair too', await txt(A, '.u-chair.is-busy'));

  // ---------- the owner's switch ----------
  const S = await open(own, '/super/?emulator', LAPTOP, 'owner-panel');
  ok(await S.waitForFunction(() => { const b = document.querySelector('[data-body]'); return b && !b.hidden; }, { timeout: 20000 }).then(() => true, () => false), 'owner: the panel opens');
  ok(await waitText(S, '[data-shop="kings"] [data-try-usage]', /This month so far: 3 pictures, about \$0\.24\./), 'owner: the panel shows how many pictures a shop has made and the rough cost', await txt(S, '[data-shop="kings"] [data-try-usage]'));
  await S.$eval('[data-shop="rivergate"] details', (d) => { d.open = true; });
  const form = '[data-details="rivergate"]';
  ok((await S.$eval(`${form} select[name=tryOn]`, (i) => i.value)) === '0' && (await S.$eval('[data-details="kings"] select[name=tryOn]', (i) => i.value)) === '1', 'owner: each shop shows whether try-on is off or on');
  ok(/3 free previews in total, across all shops/.test(await txt(S, form)), 'owner: the panel explains the three free previews in total', (await txt(S, form)).slice(-260));
  await setValue(S, `${form} input[name=tryCap]`, '6000');
  await submit(S, form);
  ok(await waitText(S, `${form} .u-savebar__msg`, /between 0 and 5000/), 'owner: a monthly limit above 5000 pictures is refused', await txt(S, `${form} .u-savebar__msg`));
  await setValue(S, `${form} select[name=tryOn]`, '1');
  await setValue(S, `${form} input[name=tryCap]`, '40');
  await submit(S, form);
  ok(await waitText(S, `${form} .u-savebar__msg`, /^(Saved|Published)/), 'owner: switches try-on on for a shop', await txt(S, `${form} .u-savebar__msg`));
  const saved = (await get('@kings/shops/rivergate')).data;
  ok(saved?.tryOn === 1 && saved?.tryCap === 40 && saved?.name === 'Rivergate Barbers', 'owner: the setting is saved with the shop’s other details', JSON.stringify(saved));
  const on = await open(visitor, '/try/rivergate/?emulator', PHONE, 'try-now-on');
  ok(await stepIs(on, 'paid'), 'owner: the shop’s try-on page now opens, and a member who has used all three sees the paid message there too');
  const nia = await member('nia@test.local', 'Nia');
  r = await call(nia.token, { ...good, shop: 'rivergate' });
  ok(r.result?.used === 1 && r.result?.free === 3, 'owner: and a member with previews left gets a picture at the shop just switched on', JSON.stringify(r.code ?? r.result?.used));
} finally {
  await browser.close();
  fake.close();
}
process.exit(report());
