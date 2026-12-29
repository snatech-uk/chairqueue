// The move from the old project into ChairQueue's own (scripts/project/move.mjs), with made-up
// people on the emulators: everything lands in the right database, a password and a staff login
// still work, a second run changes nothing, and the old project is left as it was.
//   npm run test:move
import { execFileSync } from 'node:child_process';
import { ADMIN, AUTH, enc, url } from './where.mjs';
const res = [], ok = (c, l, d = '') => res.push(`${c ? 'PASS' : 'FAIL'}  ${l}${!c && d ? `: ${d}` : ''}`);
const OLD = 'http://127.0.0.1:8080/v1/projects/demo-old/databases/(default)/documents';
const old = (p, d) => fetch(`${OLD}/${p}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields: enc(d).mapValue.fields }) });
const get = async (p) => { const r = await fetch(url(p), { headers: ADMIN }); return r.ok ? (await r.json()).fields : null; };
const person = async (email) => (await (await fetch(`${AUTH.replace('/v1', '')}/v1/projects/demo-old/accounts`, { method: 'POST', headers: ADMIN, body: JSON.stringify({ email, password: 'test-pass-1' }) })).json()).localId;
const run = (...a) => { try { return { code: 0, out: execFileSync('node', ['scripts/project/move.mjs', '--emulators', ...a], { encoding: 'utf8', stdio: 'pipe' }) }; } catch (e) { return { code: e.status, out: `${e.stdout}${e.stderr}` }; } };

const boss = await person('boss@test.local'), sam = await person('sam@test.local'), eve = await person('eve@test.local');
const now = Date.now(), who = (n, e) => ({ name: n, email: e, mobile: '07700900123', at: now, seen: now });
await old('site/owner', { uid: boss });
await old('shops/hampton-vale', { name: 'Hampton Barbers', place: 'x' });
await old('boards/hampton-vale', { v: 2, day: '2026-01-01', t: {} });
await old(`boards/hampton-vale/loyalty/${sam}`, { stamps: 3 });
await old(`boards/hampton-vale/loyalty/${sam}/visits/v1`, { svc: 'Cut' });
await old(`staff/${boss}`, { email: 'boss@test.local', shop: 'hampton-vale', role: 'admin', b: '' });
await old(`customers/${sam}`, who('Sam', 'sam@test.local'));
await old(`customers/${eve}`, who('Eve', 'eve@test.local'));
await old(`tryonUsers/${sam}/months/2026-01`, { n: 2 });

let r = run();
ok(r.code === 0 && /Dry run/.test(r.out) && !(await get('site/owner')), 'a dry run writes nothing', r.out.slice(-300));
await old('mystery/one', { a: 1 });
r = run('--write');
ok(r.code === 1 && /does not know/.test(r.out) && !(await get('site/owner')), 'it stops at a record it does not know, before writing anything', r.out.slice(-300));
await fetch(`${OLD}/mystery/one`, { method: 'DELETE', headers: ADMIN });
r = run('--write');
ok(r.code === 0 && /All copied/.test(r.out), 'the copy runs and checks itself', r.out.slice(-600));
ok(!/sam@|Eve|07700/.test(r.out), 'nobody’s details are printed');
ok((await get('site/owner'))?.uid.stringValue === boss && (await get('@hampton-barbers/site/owner'))?.uid.stringValue === boss, 'the super admin is the super admin in both databases');
ok((await get('shops/hampton-vale'))?.biz.stringValue === 'hampton-barbers' && Boolean(await get('businesses/hampton-barbers')), 'the shop is listed under its owner');
ok((await get(`boards/hampton-vale/loyalty/${sam}`))?.stamps.integerValue === '3' && Boolean(await get(`boards/hampton-vale/loyalty/${sam}/visits/v1`)), 'loyalty cards and visits are in the owner’s database');
ok(!(await get('@/boards/hampton-vale')) && !(await get(`@/staff/${boss}`)), 'and not in ChairQueue’s main one');
ok((await get(`logins/${boss}`))?.role.stringValue === 'admin' && Boolean(await get(`@hampton-barbers/staff/${boss}`)), 'the staff login works for its shop');
ok(Boolean(await get(`customers/${eve}`)) && !(await get(`@hampton-barbers/customers/${eve}`)), 'a customer who never used the shop is not shown to its owner');
ok((await get(`customers/${sam}`))?.biz.arrayValue.values.length === 1 && Boolean(await get(`@hampton-barbers/customers/${sam}`)), 'one who has is');
const inn = await (await fetch(`${AUTH}/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'sam@test.local', password: 'test-pass-1' }) })).json();
ok(inn.localId === sam, 'a customer signs in with the password they had', JSON.stringify(inn).slice(0, 200));
r = run('--write');
ok(r.code === 0 && /0 copied/.test(r.out) && /All copied/.test(r.out), 'running it again changes nothing', r.out.slice(-600));
console.log(res.join('\n')); const good = res.filter((x) => x.startsWith('PASS')).length;
console.log(`\n${good} of ${res.length} passed`); process.exit(good === res.length ? 0 : 1);
