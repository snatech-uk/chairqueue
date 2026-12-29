// Turn alerts and the lock screen in the phone app: what the server sends through Firebase Cloud
// Messaging, caught by a stand-in on this computer (nothing leaves it). Emulators only.
import http from 'node:http';
import { ok, report, sleep } from './harness.mjs';
import { seedBusy } from './seed-busy.mjs';

const got = [];
const post = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => { got.push(JSON.parse(b)); r.end('{}'); }); }).listen(Number(new URL(process.env.FCM_URL).port), '127.0.0.1');
const { uid, day, now, url, ADMIN } = await seedBusy();
const key = async (who) => (await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${who}@layout.test`, password: 'test-pass-1', returnSecureToken: true }) })).json()).idToken;
const enc = (v) => typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
const SAM = await key('sam'), OTHER = await key('newcust');
const at = url(`boards/hampton-vale/alerts/${uid.sam}`);
const save = (data, token = SAM, url = at) => fetch(`${url}?${Object.keys(data).map((k) => `updateMask.fieldPaths=${k}`).join('&')}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) }) }).then((r) => r.status);
const write = (fields, mask) => fetch(`${url('boards/hampton-vale')}?updateMask.fieldPaths=${encodeURIComponent(mask)}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields }) });
// The phone that changes the queue tells the server, as the site does.
const moved = () => fetch('http://127.0.0.1:5001/demo-chairqueue/europe-west2/queueMoved', { method: 'POST', headers: { Authorization: `Bearer ${SAM}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { shop: 'hampton-vale' } }) });
const board = async (fields, mask) => { await write(fields, mask); await moved(); };
const wait = async (test) => { for (let i = 0; i < 40; i++) { const m = got.find(test); if (m) return m; await sleep(250); } return null; };
const FCM = 'app-token:0123456789_abcdefghij', LIVE = 'ab'.repeat(40);
const base = { day, at: now, name: 'Hampton Barbers', page: '/queue/hampton-vale/', lead: 180 };

ok(await save(base) === 403, 'an alert record with no address is refused');
ok(await save({ ...base, live: LIVE }) === 403, 'a lock screen address alone is refused');
ok(await save({ ...base, fcm: 'bad token!' }) === 403, 'an address that is not one is refused');
ok(await save({ ...base, fcm: FCM }, OTHER) === 403, 'nobody can file an address under someone else');
ok(await save({ ...base, fcm: FCM }) === 200, 'the app’s address is saved');
ok(await save({ live: LIVE }) === 200, 'then the lock screen’s');
ok(await save({ ls: '{}' }) === 403, 'the phone cannot change what the server noted');

await board({ note: enc('Hello') }, 'note');
const first = await wait((m) => m.notification);
ok(first?.token === FCM && /to go at Hampton Barbers/.test(first?.notification.title ?? '') && first.data.url === '/queue/hampton-vale/', 'the first alert goes to the app, and opens the ticket', JSON.stringify(first));
ok(first?.android?.notification.channelId === 'turn' && first?.apns?.payload.aps.sound === 'default', 'with sound on both kinds of phone');
const live = await wait((m) => m.apns?.liveActivityToken);
ok(live?.apns.liveActivityToken === LIVE && live.apns.payload.aps.event === 'update' && /in line$/.test(live.apns.payload.aps['content-state'].headline), 'the lock screen gets the place in line', JSON.stringify(live));
ok(!JSON.stringify(got).includes('Sam'), 'no message holds the customer’s name');

await board({ online: enc(false) }, 'online');
ok(await wait((m) => /has stopped the queue/.test(m.notification?.title ?? '')), 'the shop stops the queue: told their place is safe');
const seen = got.length;
await board({ t: { mapValue: { fields: { [uid.sam]: { mapValue: { fields: { n: enc(9), s: enc('chair'), at: enc(now - 300000), src: enc('web'), eta: enc(30), b: enc('b1'), ct: enc(now) } } } } } } }, `t.\`${uid.sam}\``);
ok(await wait((m) => /^It’s your turn/.test(m.notification?.title ?? '')), 'called to a chair: told straight away');
ok(await wait((m) => m.apns?.payload.aps['content-state']?.stage === 'turn'), 'and the lock screen says it is their turn', JSON.stringify(got.slice(seen)));
await board({}, `t.\`${uid.sam}\``);
ok(await wait((m) => m.apns?.payload.aps.event === 'end'), 'finished: the lock screen is cleared');
await sleep(500);
ok((await fetch(at, { headers: ADMIN })).status === 404, 'and the phone’s address is deleted');

// a reported haircut picture: only the super admin can read it
const reports = url('pictureReports');
const file = (extra = {}) => fetch(url('x').replace('/x', ':commit'), { method: 'POST', headers: { Authorization: `Bearer ${SAM}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{ update: { name: `projects/demo-chairqueue/databases/(default)/documents/pictureReports/r${Object.keys(extra).length}`, fields: { shop: enc('hampton-vale'), look: enc('Skin fade'), why: enc('Not right'), uid: enc(uid.sam), ...extra } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }] }) }).then((r) => r.status);
ok(await file() === 200, 'a customer can report a picture');
ok(await file({ photo: enc('data:') }) === 403, 'but never send the picture with it');
ok((await fetch(`${reports}/r0`, { headers: { Authorization: `Bearer ${SAM}` } })).status === 403, 'and nobody but the super admin can read reports');
post.close();
process.exit(report());
