// Ask AI and Google reviews: who may use them, the seal between shop owners, the monthly limit,
// what is (and is not) sent to the AI service, connecting a Google profile safely, and both
// screens end to end. Claude and Google are replaced by stand-ins started here, so nothing real
// is asked, answered or posted.   npm run test:ask   (after npm run build:test)
import http from 'node:http';
import { createHash } from 'node:crypto';
import { launch, open, ok, report, sleep, txt, tap, setValue, submit, waitText, signIn, newAccount, PHONE, LAPTOP } from './harness.mjs';
import { londonDay } from '../functions/queue/board.js';
import { addDays } from '../functions/queue/sales.js';
import { Names, redact } from '../functions/private.js';
import { rulesFor, suggesters } from '../functions/ask.js';
import { readFileSync } from 'node:fs';
import { bizOf, P, seedBusiness, seedStaff, seedSuper, shopIs, url } from './where.mjs';

const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const MONTH = new Date().toISOString().slice(0, 7), TODAY = londonDay(Date.now());

// ---------- a stand-in for Claude ----------
const sent = [];
let script = []; // what it does next: { text }, { use: [name, input] }, { stop } or { fail: status }
const listen = (port, on) => new Promise((r) => { const s = http.createServer((q, a) => { let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => on(q, a, b)); }).listen(port, '127.0.0.1', () => r(s)); });
const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
const claude = await listen(5898, (req, res, raw) => {
  const body = JSON.parse(raw);
  sent.push({ body, raw, headers: req.headers });
  const next = script.shift() ?? { text: 'All good.' };
  if (next.fail) return json(res, next.fail, { type: 'error', error: { type: 'api_error', message: 'no' } });
  const content = next.use ? [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'tool_use', id: `t${sent.length}`, name: next.use[0], input: next.use[1] }] : next.stop ? [] : [{ type: 'text', text: next.text }];
  json(res, 200, { id: 'm', type: 'message', role: 'assistant', model: body.model, content, stop_reason: next.stop ?? (next.use ? 'tool_use' : 'end_turn'), stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } });
});
// What the last look-up gave back, as Claude saw it.
const seen = () => { const c = sent.at(-1).body.messages.at(-1).content.find((x) => x.type === 'tool_result'); return { error: Boolean(c.is_error), raw: c.content, data: (() => { try { return JSON.parse(c.content); } catch { return null; } })() }; };

// ---------- a stand-in for Google ----------
const g = { calls: [], refuse: 0, dead: false, places: [['accounts/1', 'locations/11', 'North Shop'], ['accounts/1', 'locations/12', 'Someone Else’s Shop']], scope: 'https://www.googleapis.com/auth/business.manage' };
const REVIEWS = [
  { reviewId: 'rev_1', reviewer: { displayName: 'Priya Patel' }, starRating: 'TWO', comment: 'Priya here. Waited an hour, call me on 07700 900321', createTime: '2026-12-20T10:00:00Z' },
  { reviewId: 'rev_2', reviewer: { isAnonymous: true, displayName: 'x' }, starRating: 'FIVE', createTime: '2026-12-01T10:00:00Z', reviewReply: { comment: 'Thank you!', updateTime: '2026-12-02T10:00:00Z', reviewReplyState: 'APPROVED' } },
];
const google = await listen(5897, (req, res, raw) => {
  g.calls.push({ method: req.method, url: req.url, raw, auth: req.headers.authorization });
  const u = req.url;
  if (u.startsWith('/oauth2.googleapis.com/token')) {
    const f = new URLSearchParams(raw);
    if (g.dead || f.get('code') === 'bad') return json(res, 400, { error: 'invalid_grant' });
    return json(res, 200, { access_token: 'access-1', scope: g.scope, ...(f.get('grant_type') === 'authorization_code' ? { refresh_token: 'refresh-SECRET-1' } : {}) });
  }
  if (u.startsWith('/oauth2.googleapis.com/revoke')) return json(res, 200, {});
  if (g.refuse) return json(res, g.refuse, {});
  if (/\/v1\/accounts\?/.test(u)) return json(res, 200, { accounts: [{ name: 'accounts/1' }] });
  if (/\/v1\/accounts\/1\/locations\?/.test(u)) return json(res, 200, { locations: g.places.map(([, name, title]) => ({ name, title, storefrontAddress: { addressLines: ['1 High St'], locality: 'Town' } })) });
  if (/\/reviews\/[^/]+\/reply$/.test(u) && req.method === 'PUT') return json(res, 200, { comment: JSON.parse(raw).comment, updateTime: new Date().toISOString(), reviewReplyState: 'PENDING' });
  if (/\/reviews\?/.test(u)) return json(res, 200, { reviews: REVIEWS, averageRating: 3.5, totalReviewCount: 2 });
  json(res, 404, {});
});

// ---------- helpers ----------
const enc = (v) => typeof v === 'number' ? { integerValue: String(Math.round(v)) } : typeof v === 'boolean' ? { booleanValue: v }
  : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : { stringValue: String(v) };
const dec = (v) => 'integerValue' in v ? Number(v.integerValue) : 'stringValue' in v ? v.stringValue : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)])) : v.booleanValue;
const save = async (path, o, who) => (await fetch(url(path), { method: 'PATCH', headers: who ? { ...ADMIN, Authorization: `Bearer ${who.token}` } : ADMIN, body: JSON.stringify({ fields: enc(o).mapValue.fields }) })).status;
// A shop is on ChairQueue's list and in its owner's database; both are written, as the site does.
const put = async (path, o, who) => {
  const shop = /^shops\/(.+)$/.exec(path)?.[1];
  if (!shop) return save(path, o, who);
  const d = { ...o, biz: bizOf(shop) }, got = [await save(`@/${path}`, d, who), await save(`@${bizOf(shop)}/${path}`, d, who)];
  return got[0] === got[1] ? got[0] : got.join('/');
};
const get = async (path, who) => { const r = await fetch(url(path), { headers: who ? { Authorization: `Bearer ${who.token}` } : ADMIN }); const d = await r.json(); return { status: r.status, data: d.fields ? dec({ mapValue: { fields: d.fields } }) : null, raw: JSON.stringify(d) }; };
const account = async (email) => { const a = await (await newAccount(email)).json(); return { uid: a.localId, token: a.idToken, email }; };
const fn = (name) => async (who, data) => {
  const r = await fetch(`http://127.0.0.1:5001/${P}/europe-west2/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `Bearer ${who.token}` } : {}) }, body: JSON.stringify({ data }) });
  const j = await r.json().catch(() => ({}));
  return { ...(j.result ?? {}), why: j.error?.details?.reason ?? (j.error ? j.error.status : '') };
};
const askFn = fn('askAi'), rev = fn('googleReviews');
const ask = (who, shop, text, more = {}) => askFn(who, { shop, talk: [{ who: 'me', text }], ...more });
const shopDoc = (name, more = {}) => ({ name, place: '1 High St', phone: '01733 000000', hours: 'Mon to Sat 9 to 6', directionsUrl: '', updatedAt: Date.now(), status: 'live', queue: 1, ...more });
const login = (a, role, shop, name = 'Someone') => ({ name, email: a.email, role, shop, b: '', at: Date.now() });
const count = async (key) => (await get(`${key === '_super' ? '@/' : ''}aiShops/${key}/months/${MONTH}`)).data ?? { n: 0, cost: 0 };
const sale = (day, b, bn, price, pay, more = {}) => ({ shop: 'x', day, at: Date.parse(`${day}T11:30:00Z`), b, bn, chair: 1, n: 1, src: 'desk', svc: 'Skin Fade', price, pay, wait: 10, mins: 20, by: 'uid-by-SECRET', ...more });
const board = (staff) => ({ v: 2, day: TODAY, online: true, seq: 3, staff, t: {}, avg: 20, obs: { m: 0, k: 0 }, done: 0, mode: 'auto', note: '', updatedAt: Date.now() });
const man = (name, chair) => ({ name, chair, on: true, brk: false, done: 0 });

// ---------- the filter on its own ----------
{
  const n = new Names(['Imran', 'Will', 'Barber 3']);
  ok(n.hide('How is imran doing, and Imran’s wait?') === 'How is Barber A doing, and Barber A’s wait?', 'filter: a barber’s name is hidden however it is typed', n.hide('How is imran doing, and Imran’s wait?'));
  ok(n.hide('Will it be busy? Compare Will and Barber 3. Will’s cuts.') === 'Will it be busy? Compare Barber B and Barber 3. Barber B’s cuts.', 'filter: a name that is also a word is only hidden where it is a name', n.hide('Will it be busy? Compare Will and Barber 3. Will’s cuts.'));
  ok(n.restore('Barber A did 3, Barber B 2, Barber 3 1, Barber Q 0') === 'Imran did 3, Will 2, Barber 3 1, Barber Q 0', 'filter: the names come back in the answer');
  const dirty = 'Mail jo.b@x.co.uk or 07700 900123 or +44 7700 900123, card 4111 1111 1111 1111, sort 12-34-56, PE7 8FH';
  ok(!/jo\.b|900123|4111|12-34-56|8FH/.test(redact(dirty)), 'filter: emails, phones, cards, sort codes and postcodes are removed', redact(dirty));
  const fine = 'From 2026-12-01 to 2026-12-28 we took £1,234.50 at 10:30, 120 cuts, by 9 5pm';
  ok(redact(fine) === fine, 'filter: dates, money, times and counts are left alone', redact(fine));
}

const browser = await launch();
try {
  const sup = await account('owner@test.local'), a = await account('aowner@test.local'), b = await account('bowner@test.local'), co = await account('co@test.local'), cust = await account('cust@test.local');
  await seedSuper(sup.uid, ['biz-a', 'biz-b']);
  await seedBusiness('biz-a', { name: 'A Ltd' });
  await seedBusiness('biz-b', { name: 'B Ltd' });
  shopIs('a-north', 'biz-a'); shopIs('a-south', 'biz-a'); shopIs('b-high', 'biz-b');
  await put('shops/a-north', shopDoc('A North', { askAi: 1, askCap: 0, reviews: 1 }));
  await put('shops/a-south', shopDoc('A South', {}));
  await put('shops/b-high', shopDoc('B High', { askAi: 1, reviews: 1 }));
  await seedStaff(a.uid, login(a, 'admin', 'a-north', 'Asha'));
  await seedStaff(b.uid, login(b, 'admin', 'b-high', 'Bo'));
  await seedStaff(co.uid, login(co, 'coadmin', 'a-north'));
  await put('boards/a-north', board({ b1: man('Imran', 1), b2: man('Will', 2) }));
  await put('boards/a-south', board({ b1: man('Southerner', 1) }));
  await put('boards/b-high', board({ b1: man('Rival', 1) }));
  await put('boards/a-north/names/t1', { name: 'CUSTOMER-SECRET', at: 1 });
  const Y = addDays(TODAY, -1);
  await put('boards/a-north/sales/s1', sale(TODAY, 'b1', 'Imran', 2000, 'cash'));
  await put('boards/a-north/sales/s2', sale(TODAY, 'b2', 'Will', 1700, 'online'));
  await put('boards/a-north/sales/s3', sale(Y, 'b9', 'Leaver', 1000, 'cash'));
  await put('boards/a-north/sales/s4', sale(TODAY, 'b1', 'Imran', 9900, 'cash', { void: { at: 1, why: 'mistake' } }));
  await put('boards/a-south/sales/s1', sale(TODAY, 'b1', 'Southerner', 5000, 'cash'));
  await put('boards/b-high/sales/s1', sale(TODAY, 'b1', 'Rival', 77700, 'cash'));

  // ---------- who may ask ----------
  for (const [who, shop, why, label] of [
    [null, 'a-north', 'signin', 'nobody signed in'], [cust, 'a-north', 'who', 'a customer'], [co, 'a-north', 'who', 'a co-admin (only the shop owner has it)'],
    [a, 'b-high', 'shop', 'another owner’s shop'], [a, '', 'shop', 'an owner asking for every shop'], [a, 'a-south', 'off', 'the owner’s own shop with it off'], [a, '../site', 'shop', 'a made-up shop id'],
  ]) { const r = await ask(who, shop, 'Hello'); ok(r.why === why, `ask: refused for ${label}`, JSON.stringify(r)); }
  // Someone whose login note names another owner's database, but who is not on the staff list there.
  await save(`@/logins/${cust.uid}`, { biz: 'biz-b', shop: 'b-high', role: 'admin' });
  ok((await ask(cust, 'b-high', 'Hello')).why === 'who', 'seal: the owner’s own staff list decides, not the note of whose login it is');
  ok(sent.length === 0, 'ask: none of those reached the AI service');
  ok((await ask(a, 'a-north', '   ')).why === 'question' && (await ask(a, 'a-north', 'x'.repeat(4001))).why === 'long' && (await count('a-north')).n === 0, 'ask: an empty or over-long question is refused and not counted');

  ok((await get('@/shops/a-north')).data.biz === 'biz-a' && !(await get('@/boards/a-north')).data && !(await get('@biz-b/boards/a-north')).data, 'seal: a shop’s figures are only in its own owner’s database');

  // ---------- an answer, with a look-up ----------
  script = [{ use: ['takings', { from: Y, to: TODAY, group_by: 'barber' }] }, { text: 'Barber A took £20.' }];
  let r = await ask(a, 'a-north', 'How is Imran doing? His mobile is 07700 900555');
  ok(r.text === 'Imran took £20.' && r.used === 1 && r.cap === 200, 'ask: the owner gets an answer with the barber’s real name back in it', JSON.stringify(r));
  const first = sent[0];
  ok(first.body.model === 'claude-opus-5-6' && first.body.fallbacks === 'default' && first.headers.authorization === 'Bearer test-key', 'ask: it goes to the model with the server’s own key', `${first.body.model} ${first.headers.authorization}`);
  ok(!/Imran|Will"|Leaver|900555/.test(sent.map((s) => s.raw).join('')), 'ask: no barber’s name and no phone number is sent');
  let t = seen().data;
  ok(t.total.takings === '£47' && t.total.cuts === 3 && t.cancelled_sales_left_out === 1 && t.rows.length === 3, 'takings: adds up the shop’s sales, without the cancelled one', JSON.stringify(t));
  ok(!/777|50\b.*Souther|uid-by|SECRET/.test(sent.at(-1).raw), 'takings: nothing from the shop with it off, another business, or who recorded a sale');
  ok(sent.at(-1).body.messages[1].content[0].type === 'thinking', 'ask: the model’s own working is passed back unchanged between look-ups');
  ok(r.names.includes('Leaver'), 'ask: a barber who has left is remembered by the page, so later questions hide them too', r.names.join());
  let c = await count('a-north');
  ok(c.n === 1 && c.cost === 2 * (1000 * 4 + 100 * 20), 'ask: one question and its cost are counted', JSON.stringify(c));
  ok(Object.keys(c).sort().join() === 'cost,n,until', 'ask: nothing else is stored, not the question and not the answer', Object.keys(c).join());

  const look = async (who, shop, name, input) => { script = [{ use: [name, input] }, { text: 'ok' }]; await ask(who, shop, 'Look'); return seen(); };
  for (const [name, input] of [['takings', { shop: 'b-high', from: Y, to: TODAY, group_by: 'total' }], ['queue_now', { shop: 'b-high' }], ['prices', { shop: 'a-south' }], ['queue_now', { shop: '__proto__' }], ['ask_usage', {}]]) {
    const s = await look(a, 'a-north', name, input);
    ok(s.error && !/777|Rival|South/.test(s.raw), `seal: the model cannot look up ${name} at ${input.shop ?? 'every shop'} for this owner`, s.raw);
  }
  t = await look(a, 'a-north', 'list_shops', {});
  ok(t.data.length === 1 && t.data[0].id === 'a-north', 'seal: the owner’s shops with it on are the only ones listed', t.raw);
  t = await look(a, 'a-north', 'queue_now', {});
  ok(t.data[0].barbers.length === 2 && !/Imran|CUSTOMER/.test(t.raw), 'queue: the live queue, with no names', t.raw);
  t = await look(a, 'a-north', 'takings', { from: '2020-01-01', to: TODAY, group_by: 'day' });
  ok(t.error && /at most 190/.test(t.raw), 'takings: an over-long period is refused with a reason', t.raw);
  for (const by of ['day', 'weekday', 'hour', 'service', 'shop', 'total']) { t = await look(a, 'a-north', 'takings', { from: Y, to: TODAY, group_by: by }); ok(!t.error && t.data.total.takings === '£47' && (by === 'total' || t.data.rows.length > 0), `takings: split by ${by}`, t.raw); }
  t = await look(a, 'a-north', 'prices', { shop: 'a-north' });
  ok(/not published/.test(t.raw), 'prices: says so when the shop has published none');
  await put('menus/a-north', { json: JSON.stringify([{ name: 'Cuts', items: [{ name: 'Fade', price: '£20', note: '' }] }]), visit: JSON.stringify({ notice: 'Closed Monday', overrides: [] }), updatedAt: 1 });
  t = await look(a, 'a-north', 'prices', { shop: 'a-north' });
  ok(t.data.prices[0].items[0].price === '£20' && t.data.notice === 'Closed Monday', 'prices: the shop’s list and notice', t.raw);
  t = await look(a, 'a-north', 'staff_guide', {});
  ok(!t.error && t.raw.length > 2000 && !t.data.some((x) => /super/i.test(x.part)), 'guide: the staff guide, without the super admin’s part');

  // ---------- loyalty totals, discounts, and how customers joined ----------
  {
    const D = addDays(TODAY, -5), DAYMS = 86_400_000, T = Date.now();
    await put('shops/a-north', shopDoc('A North', { askAi: 1, askCap: 0, reviews: 1, loyalty: 6, offer: 10 }));
    await put('boards/a-north/loyalty/uid-CARD-SECRET-1', { at: T - 10 * DAYMS, stamps: 6, visits: 6, free: 0, last: T - DAYMS, lv: 'v1' });
    await put('boards/a-north/loyalty/uid-CARD-SECRET-1/visits/v1', { at: T - DAYMS, day: Y, svc: 'VISIT-SECRET', bn: 'Imran', free: false, by: 'uid-by-SECRET' });
    await put('boards/a-north/loyalty/uid-CARD-SECRET-2', { at: T - 100 * DAYMS, stamps: 1, visits: 8, free: 1, last: T - 60 * DAYMS, lv: 'v2' });
    await put('boards/a-north/loyalty/uid-CARD-SECRET-3', { at: T - 2 * DAYMS, stamps: 0, visits: 0, free: 0, last: T - 2 * DAYMS, lv: '' });
    await put('boards/a-north/loyaltyPhones/07700900999', { uid: 'uid-CARD-SECRET-1', at: 1 });
    await put('boards/b-high/loyalty/uid-RIVAL-CARD', { at: T, stamps: 50, visits: 555, free: 55, last: T, lv: 'v' });
    await put('boards/a-north/sales/d1', sale(D, 'b1', 'Imran', 1800, 'cash', { src: 'web', disc: 10, wait: 4 }));
    await put('boards/a-north/sales/d2', sale(D, 'b1', 'Imran', 0, 'none', { src: 'qr', free: true }));
    await put('boards/a-north/sales/d3', sale(D, 'b2', 'Will', 0, 'none'));
    await put('boards/a-north/sales/d4', sale(D, 'b2', 'Will', 2000, 'cash', { wait: 30 }));
    await put('boards/a-north/sales/d5', sale(D, 'b2', 'Will', 5000, 'cash', { src: 'web', disc: 10, void: { at: 1, why: 'mistake' } }));

    t = await look(a, 'a-north', 'loyalty_card', {});
    const card = t.data?.[0] ?? {};
    ok(!t.error && card.loyalty_card === 'on' && card.paid_haircuts_for_a_free_one === 6 && card.customers_with_a_card === 3 && card.joined_in_the_last_30_days === 2 && card.had_a_visit_recorded_in_the_last_30_days === 1
      && card.visits_recorded_on_cards === 14 && card.free_haircuts_given === 1 && card.cards_full_and_waiting_for_a_free_haircut === 1, 'loyalty: the shop’s totals add up', t.raw);
    ok(!/SECRET|uid-|900999|Imran|555/.test(t.raw) && t.data.length === 1, 'loyalty: numbers only, with no card, customer, visit, mobile number or other owner’s shop', t.raw);
    ok((await look(a, 'a-north', 'loyalty_card', { shop: 'b-high' })).error, 'seal: the model cannot look up another owner’s loyalty totals');
    t = await look(sup, 'b-high', 'loyalty_card', {});
    ok(t.data[0].customers_with_a_card === 1 && /off now/.test(t.data[0].loyalty_card) && !('cards_full_and_waiting_for_a_free_haircut' in t.data[0]), 'loyalty: a shop that stopped its card still sees its totals', t.raw);
    t = await look(sup, 'a-south', 'loyalty_card', { shop: 'a-south' });
    ok(t.data[0].loyalty_card === 'off' && !('customers_with_a_card' in t.data[0]), 'loyalty: says so when the shop runs no card', t.raw);

    t = await look(a, 'a-north', 'discounts_given', { from: D, to: D });
    const d = t.data ?? {};
    ok(!t.error && d.finished_haircuts === 4 && d.takings === '£38' && d.member_discounts_given === 1 && d.those_customers_paid === '£18' && d.taken_off_takings_about === '£2' && d.share_of_finished_haircuts === '25%'
      && d.free_haircuts_from_the_loyalty_card === 1 && d.other_haircuts_not_charged === 1 && d.average_paid_haircut === '£19' && d.member_discount_now[0].percent_off_first_visit === 10, 'discounts: member discounts, what they took off, free and uncharged haircuts, without the cancelled sale', t.raw);
    ok(/not exact/.test(t.raw) && /not known/.test(t.raw), 'discounts: says what is worked out and what is not known');
    t = await look(a, 'a-north', 'discounts_given', { from: addDays(D, -9), to: addDays(D, -8) });
    ok(!t.error && t.data.member_discounts_given === 0 && !('taken_off_takings_about' in t.data) && /No sales/.test(t.raw), 'discounts: an empty period gives noughts and says there were no sales', t.raw);
    ok((await look(a, 'a-north', 'discounts_given', { from: '2020-01-01', to: TODAY })).error && (await look(a, 'a-north', 'discounts_given', { from: D, to: D, shop: 'b-high' })).error, 'discounts: an over-long period and another owner’s shop are refused');

    {
      const mon = addDays(TODAY, -((new Date(`${TODAY}T12:00:00Z`).getUTCDay() + 6) % 7));
      if (mon === TODAY) { const w0 = await look(a, 'a-north', 'weekly_summary', { week: 'this' }); ok(!w0.error && /no day of it is finished/.test(w0.raw), 'weekly: on a Monday, this week has no finished day yet', w0.raw); }
      for (const [week, from, to] of [...(mon === TODAY ? [] : [['this', mon, addDays(TODAY, -1)]]), ['last', addDays(mon, -7), addDays(mon, -1)]]) {
        const w = await look(a, 'a-north', 'weekly_summary', { week }), same = await look(a, 'a-north', 'takings', { from, to });
        ok(!w.error && w.data.week.from === from && w.data.week.to === to && w.data.week_before.from === addDays(from, -7) && w.data.this_week.cuts === same.data.total.cuts && w.data.this_week.takings === same.data.total.takings && /weak evidence/.test(w.raw) && !/Imran|07700|@/.test(w.raw), `weekly: ${week} week covers Monday to ${week === 'this' ? 'yesterday' : 'Sunday'} and matches the takings look-up`, `${w.raw} ${same.raw}`);
      }
      const w = await look(a, 'a-north', 'weekly_summary', {});
      ok(!w.error && w.data.week.to === addDays(mon, -1) && typeof w.data.change.takings === 'string', 'weekly: with nothing said it is the latest whole week, with the change worked out here', w.raw);
      ok((await look(a, 'a-north', 'weekly_summary', { shop: 'b-high' })).error, 'weekly: another owner’s shop is refused');
      const quiet = await look(a, 'a-north', 'weekly_summary', { week: 'last' });
      ok(quiet.data.this_week.cuts !== 0 || quiet.data.the_week_before.cuts !== 0 || (quiet.data.change.takings === 'no change' && quiet.data.change.haircuts === 'no change'), 'weekly: two equal weeks read as no change', quiet.raw);
    }

    t = await look(a, 'a-north', 'how_customers_joined', { from: D, to: D });
    const j = t.data ?? {};
    ok(!t.error && j.finished_haircuts === 4 && j.walk_in_at_the_desk.haircuts === 2 && j.walk_in_at_the_desk.share === '50%' && j.walk_in_at_the_desk.takings === '£20' && j.walk_in_at_the_desk.average_wait_minutes === 20
      && j.online_before_arriving.haircuts === 1 && j.online_before_arriving.takings === '£18' && j.online_before_arriving.average_wait_minutes === 4 && j.scanned_the_door_code.haircuts === 1 && j.scanned_the_door_code.share === '25%', 'joined: walk-ins, online joins and door-code joins from finished haircuts', t.raw);
    for (const by of ['day', 'weekday', 'hour', 'shop']) { t = await look(a, 'a-north', 'how_customers_joined', { from: D, to: TODAY, group_by: by }); ok(!t.error && t.data.finished_haircuts === 7 && t.data.rows.length > 0 && t.data.rows.reduce((n, r) => n + r.walk_in_at_the_desk.haircuts + r.online_before_arriving.haircuts + r.scanned_the_door_code.haircuts, 0) === 7, `joined: split by ${by}`, t.raw); }
    t = await look(a, 'a-north', 'how_customers_joined', { from: D, to: D, group_by: '__proto__' });
    ok(!t.error && !t.data.rows, 'joined: an unknown split gives the period as a whole');
    ok(!/Imran|Will"|SECRET/.test(sent.slice(-12).map((x) => x.raw).join('')), 'new look-ups: no barber’s or customer’s name is sent');
  }

  // ---------- the super admin ----------
  t = await look(sup, '', 'takings', { from: TODAY, to: TODAY, group_by: 'shop' });
  ok(t.data.rows.length === 3, 'super admin: every shop at once', t.raw);
  t = await look(sup, 'a-north', 'list_shops', {});
  ok(t.data.map((s) => s.id).sort().join() === 'a-north,a-south', 'super admin: with a shop chosen, that owner’s shops only', t.raw);
  t = await look(sup, '', 'ask_usage', {});
  ok(t.data.find((x) => x.shop === 'a-north').questions > 1, 'super admin: how much each shop has asked', t.raw);
  ok((await count('_super')).n === 5, 'super admin: their questions are counted apart, never against a shop');

  // ---------- changes it can prepare, and never make ----------
  {
    const boardNow = async (shop = 'a-north') => (await get(`boards/${shop}`)).data;
    const suggest = async (who, shop, name, input) => { script = [{ use: [name, input] }, { text: 'Prepared.' }]; const r = await ask(who, shop, 'Please change it'); return { r, s: seen() }; };
    ok(first.body.tools.some((x) => x.name === 'suggest_queue_message') && /saved only if they tap Apply/.test(first.raw) && !/You can only look things up/.test(first.raw), 'suggest: the model is offered the suggest tools and told a tap saves, not it');
    let g1 = await suggest(a, 'a-north', 'suggest_queue_message', { shop: 'a-north', message: '  Card machine down,\ncash only. Ask Barber A.  ' });
    const s1 = g1.r.suggestions?.[0] ?? {};
    ok(g1.r.suggestions?.length === 1 && s1.action === 'note' && s1.shop === 'a-north' && s1.shopName === 'A North' && s1.from === '' && s1.to === 'Card machine down, cash only. Ask Imran.', 'suggest: a queue message comes back as a card, with the barber’s real name in the words', JSON.stringify(g1.r));
    ok(/NOT DONE/.test(g1.s.raw) && !g1.s.error && !/Imran/.test(g1.s.raw), 'suggest: the model is told it is not done', g1.s.raw);
    ok((await boardNow()).note === '', 'suggest: and nothing is saved by the server');
    for (const [name, input, why, label] of [
      ['suggest_queue_message', { shop: 'a-north', message: 'x'.repeat(121) }, /at most 120/, 'a message over 120 characters'],
      ['suggest_queue_message', { shop: 'a-north', message: 'Ring 07700 900123 to book' }, /cannot carry/, 'a message with a phone number'],
      ['suggest_queue_message', { shop: 'a-north', message: 5 }, /as text/, 'a message that is not text'],
      ['suggest_queue_message', { shop: 'b-high', message: 'Closed' }, /no such shop/, 'another owner’s shop'],
      ['suggest_queue_message', { shop: 'a-south', message: 'Closed' }, /no such shop/, 'the owner’s shop with Ask AI off'],
      ['suggest_queue_message', { shop: '__proto__', message: 'Closed' }, /no such shop/, 'a made-up shop'],
      ['suggest_minutes_per_cut', { shop: 'a-north', minutes: 4 }, /5 to 90/, 'minutes below 5'],
      ['suggest_minutes_per_cut', { shop: 'a-north', minutes: 25.5 }, /5 to 90/, 'minutes that are not whole'],
      ['suggest_minutes_per_cut', { shop: 'a-north', minutes: 20 }, /already 20 minutes/, 'the value it already has'],
      ['suggest_how_busy', { shop: 'a-north', level: 'paused' }, /must be one of/, 'a level it may not set'],
      ['suggest_online_joining', { shop: 'a-north', open: 'no' }, /true to reopen/, 'an answer that is not yes or no'],
      ['suggest_call_next', { shop: 'a-north' }, /no such tool/, 'a tool that does not exist (calling the next customer)'],
    ]) {
      const g = await suggest(a, 'a-north', name, input);
      ok(g.s.error && why.test(g.s.raw) && g.r.suggestions.length === 0 && !/777|Rival|South/.test(g.s.raw), `suggest: refused for ${label}`, `${g.s.raw} ${JSON.stringify(g.r.suggestions)}`);
    }
    script = [{ use: ['suggest_minutes_per_cut', { shop: 'a-north', minutes: 30 }] }, { use: ['suggest_how_busy', { shop: 'a-north', level: 'busy' }] }, { use: ['suggest_online_joining', { shop: 'a-north', open: false }] }, { use: ['suggest_minutes_per_cut', { shop: 'a-north', minutes: 25 }] }, { text: 'Prepared.' }];
    r = await ask(a, 'a-north', 'Change three things');
    const got = Object.fromEntries((r.suggestions ?? []).map((x) => [x.action, x]));
    ok(r.suggestions.length === 3 && got.avg.from === 20 && got.avg.to === 25 && got.mode.from === 'auto' && got.mode.to === 'busy' && got.online.from === true && got.online.to === false, 'suggest: minutes, how busy and online joining; a second go at one setting replaces the first', JSON.stringify(r.suggestions));
    const still = await boardNow();
    ok(still.avg === 20 && still.mode === 'auto' && still.online === true && still.note === '', 'suggest: the queue is untouched after all of those', JSON.stringify(still));
    script = [{ use: ['suggest_online_joining', { shop: 'a-north', open: false }] }, { stop: 'refusal' }];
    r = await ask(a, 'a-north', 'Stop it');
    ok(r.suggestions.length === 0, 'suggest: a declined answer carries no card', JSON.stringify(r));
    await put('boards/a-south', { ...board({ b1: man('Southerner', 1) }), day: Y });
    let g2 = await suggest(sup, 'a-south', 'suggest_queue_message', { shop: 'a-south', message: 'Closed' });
    ok(g2.s.error && /not been opened/.test(g2.s.raw), 'suggest: refused before today’s queue is opened', g2.s.raw);
    await put('boards/a-south', board({ b1: man('Southerner', 1) }));
    g2 = await suggest(sup, '', 'suggest_online_joining', { shop: 'a-south', open: false });
    ok(g2.r.suggestions.length === 1 && g2.r.suggestions[0].shop === 'a-south', 'suggest: the super admin can prepare one for any shop', JSON.stringify(g2.r));
    for (const who of [b, cust]) ok((await save('boards/a-north', { ...(await boardNow()), note: 'Hacked' }, who)) === 403, 'rules: a card’s change cannot be saved by another owner or a customer');
  }

  // ---------- prices, special hours and the notice: prepared, never saved by the server ----------
  {
    const menuNow = async () => { const d = (await get('menus/a-north')).data; return { cats: JSON.parse(d.json), visit: JSON.parse(d.visit ?? '{}'), raw: d }; };
    const suggest = async (who, shop, name, input) => { script = [{ use: [name, input] }, { text: 'Prepared.' }]; const r = await ask(who, shop, 'Please change it'); return { r, s: seen() }; };
    const day = addDays(TODAY, 5);
    ok(['suggest_price', 'suggest_special_hours', 'suggest_notice'].every((n) => first.body.tools.some((x) => x.name === n)), 'publish: the model is offered the price, hours and notice tools');
    let g = await suggest(a, 'a-north', 'suggest_price', { shop: 'a-north', service: ' fade ', new_price: 22.5 });
    const p1 = g.r.suggestions?.[0] ?? {};
    ok(g.r.suggestions?.length === 1 && p1.action === 'price' && p1.list === 'shop' && p1.cat === 'Cuts' && p1.item === 'Fade' && p1.from === '£20' && p1.to === '£22.50' && /NOT DONE/.test(g.s.raw), 'publish: a price change comes back as a card with the price now and the new one', JSON.stringify(g.r));
    g = await suggest(a, 'a-north', 'suggest_special_hours', { shop: 'a-north', date: day, closed: true });
    ok(g.r.suggestions?.[0]?.action === 'hours' && g.r.suggestions[0].from === null && g.r.suggestions[0].to.closed === true && g.r.suggestions[0].to.date === day, 'publish: a day closed comes back as a card', JSON.stringify(g.r));
    g = await suggest(a, 'a-north', 'suggest_special_hours', { shop: 'a-north', date: day, open: '10:00', close: '14:00' });
    ok(g.r.suggestions?.[0]?.to?.open === '10:00' && g.r.suggestions[0].to.close === '14:00' && g.r.suggestions[0].to.closed === false, 'publish: so do different hours for a date', JSON.stringify(g.r));
    g = await suggest(a, 'a-north', 'suggest_notice', { shop: 'a-north', notice: 'Closed Monday. Ask for Barber A.' });
    ok(g.r.suggestions?.[0]?.action === 'notice' && g.r.suggestions[0].from === 'Closed Monday' && g.r.suggestions[0].to === 'Closed Monday. Ask for Imran.' && !/Imran/.test(g.s.raw), 'publish: a notice comes back as a card, the barber’s name kept from the model', JSON.stringify(g.r));
    for (const [name, input, why, label] of [
      ['suggest_price', { shop: 'a-north', service: 'Perm', new_price: 30 }, /no service with exactly that name.*Fade/, 'a service that is not on the list'],
      ['suggest_price', { shop: 'a-north', service: 'Fade', new_price: 0.1 }, /£0\.50 to £500/, 'a price too low'],
      ['suggest_price', { shop: 'a-north', service: 'Fade', new_price: 9999 }, /£0\.50 to £500/, 'a price too high'],
      ['suggest_price', { shop: 'a-north', service: 'Fade', new_price: 20 }, /already £20/, 'the price it already has'],
      ['suggest_price', { shop: 'b-high', service: 'Fade', new_price: 30 }, /no such shop/, 'another owner’s shop'],
      ['suggest_special_hours', { shop: 'a-north', date: addDays(TODAY, -1), closed: true }, /from today/, 'a date in the past'],
      ['suggest_special_hours', { shop: 'a-north', date: '2027-02-30', closed: true }, /YYYY-MM-DD/, 'a date that does not exist'],
      ['suggest_special_hours', { shop: 'a-north', date: day, open: '18:00', close: '09:00' }, /opening time first/, 'closing before opening'],
      ['suggest_special_hours', { shop: 'a-north', date: day, remove: true }, /no special hours/, 'taking away hours that are not there'],
      ['suggest_notice', { shop: 'a-north', notice: 'x'.repeat(281) }, /at most 280/, 'a notice over 280 characters'],
      ['suggest_notice', { shop: 'a-north', notice: 'Email bob@example.com' }, /cannot carry/, 'a notice with an email address'],
      ['suggest_notice', { shop: 'a-north', notice: 'Closed Monday' }, /already says that/, 'the notice it already has'],
    ]) {
      g = await suggest(a, 'a-north', name, input);
      ok(g.s.error && why.test(g.s.raw) && g.r.suggestions.length === 0, `publish: refused for ${label}`, `${g.s.raw} ${JSON.stringify(g.r.suggestions)}`);
    }
    g = await suggest(sup, 'a-south', 'suggest_notice', { shop: 'a-south', notice: 'Hello' });
    ok(g.s.error && /not published its prices page yet/.test(g.s.raw), 'publish: refused where the shop has never published its prices page', g.s.raw);
    const m = await menuNow();
    ok(m.cats[0].items[0].price === '£20' && m.visit.notice === 'Closed Monday' && m.visit.overrides.length === 0 && m.raw.updatedAt === 1 && !/documents/.test((await get('menus/a-north/changes')).raw), 'publish: after all of those nothing is saved and the history is empty', JSON.stringify(m.raw));
    const line = { what: JSON.stringify({ action: 'notice', from: 'a', to: 'b' }), at: Date.now(), uid: a.uid, undo: '' };
    ok((await save('menus/a-north/changes/t1', { ...line, uid: b.uid }, b)) === 403 && (await save('menus/a-north/changes/t1', line, cust)) === 403, 'rules: another owner or a customer cannot write in a shop’s history');
    ok((await save('menus/a-north/changes/t1', { ...line, uid: b.uid }, a)) === 403 && (await save('menus/a-north/changes/t1', { ...line, extra: 1 }, a)) === 403, 'rules: a history line must carry the writer’s own id and nothing extra');
    ok((await save('menus/a-north/changes/t1', line, a)) === 200 && (await save('menus/a-north/changes/t1', { ...line, what: 'x' }, a)) === 403 && (await fetch(url('menus/a-north/changes/t1'), { method: 'DELETE', headers: { Authorization: `Bearer ${a.token}` } })).status === 403, 'rules: the owner can add a history line, and nobody can alter or remove it');
    ok((await get('menus/a-north/changes/t1', b)).status === 403 && (await get('menus/a-north/changes/t1', a)).status === 200, 'rules: only the shop’s own people can read its history');
    await fetch(url('menus/a-north/changes/t1'), { method: 'DELETE', headers: ADMIN });
  }

  // ---------- cards with several changes ----------
  {
    const suggest = async (who, shop, name, input) => { script = [{ use: [name, input] }, { text: 'Prepared.' }]; const r = await ask(who, shop, 'Please change it'); return { r, s: seen(), c: r.suggestions?.[0] ?? {} }; };
    const names4 = ['suggest_price_list', 'suggest_new_services', 'suggest_special_dates', 'suggest_barbers'];
    ok(names4.every((n) => first.body.tools.some((x) => x.name === n)) && /up to 20 changes/.test(first.raw), 'lists: switched on, the model is offered the four tools');
    const off = suggesters({ 'a-north': { name: 'A North', biz: 'biz-a' } }, new Names([]), Date.now(), [], false);
    const whys = await Promise.all(names4.map((n) => off(n, { shop: 'a-north' }).catch((e) => e.plain)));
    ok(whys.every((w) => /no such tool/.test(w)) && !/20 changes|working, on a break/.test(rulesFor(false)) && !/ASK_AI_LISTS/.test(readFileSync('functions/.env.chairqueue', 'utf8')), 'lists: switched off, none of them runs or is mentioned, and the live settings have them off', whys.join());
    const kept = (await get('menus/a-north')).raw, day = addDays(TODAY, 7);
    const cats = [{ name: 'Cuts', items: [{ name: 'Fade', price: '£20', note: '' }, { name: 'Buzz', price: '£12', note: '' }, { name: 'Odd', price: 'from £9', note: '' }] }, { name: 'Beards', items: [{ name: 'Trim', price: '£10', note: '' }] }];
    await put('menus/a-north', { json: JSON.stringify(cats), visit: JSON.stringify({ notice: 'Closed Monday', overrides: [] }), updatedAt: 1 });
    const was = (await get('menus/a-north')).raw, boardWas = (await get('boards/a-north')).raw;

    let g = await suggest(a, 'a-north', 'suggest_price_list', { shop: 'a-north', changes: [{ service: 'fade', new_price: 21 }, { service: 'Odd', new_price: 10 }, { service: 'Trim', new_price: 11.5 }, { service: 'Fade', new_price: 30 }, { service: 'Buzz', new_price: 12 }, { service: 'Perm', new_price: 12 }] });
    ok(g.r.suggestions.length === 1 && g.c.action === 'many' && g.c.of === 'price' && /^k[0-9a-f]{20}$/.test(g.c.card) && g.c.rows.map((x) => `${x.n} ${x.item} ${x.from} ${x.to}`).join() === '1 Fade £20 £21,3 Trim £10 £11.50', 'lists: several prices come back on one card, with an id of its own', JSON.stringify(g.r));
    ok(/NOT DONE/.test(g.s.raw) && g.s.data.left_out.length === 4 && /from £9/.test(g.s.raw) && /given twice/.test(g.s.raw) && /already £12/.test(g.s.raw) && /no service/.test(g.s.raw), 'lists: the model is told which were left out and why', g.s.raw);
    g = await suggest(a, 'a-north', 'suggest_new_services', { shop: 'a-north', services: [{ category: 'beards', name: ' Beard  Dye ', price: 15, note: 'By Barber A' }, { category: 'Beards', name: 'Beard dye', price: 16 }, { category: 'Perms', name: 'Perm', price: 40 }, { category: 'Cuts', name: 'Cut + Wash', price: 25 }, { category: 'Cuts', name: 'Ring 07700 900123', price: 25 }, { category: 'Cuts', name: 'Free cut', price: 0 }, { category: 'Cuts', name: 'trim', price: 5 }] });
    ok(g.c.of === 'service' && g.c.rows.length === 1 && g.c.rows[0].item === 'Beard Dye' && g.c.rows[0].cat === 'Beards' && g.c.rows[0].from === null && g.c.rows[0].to.price === '£15' && g.c.rows[0].to.note === 'By Imran' && g.s.data.left_out.length === 6 && !/Imran|900123/.test(g.s.raw), 'lists: a new service, without doubles, made-up categories, joined names, phone numbers or a price of nothing', `${JSON.stringify(g.r)} ${g.s.raw}`);
    g = await suggest(a, 'a-north', 'suggest_special_dates', { shop: 'a-north', dates: [{ date: day, closed: true }, { date: addDays(day, 1), open: '10:00', close: '14:00' }, { date: addDays(TODAY, -1), closed: true }, { date: 'soon', closed: true }, { date: '2027-99-99', closed: true }] });
    ok(g.c.of === 'hours' && g.c.rows.length === 2 && g.c.rows[0].to.closed === true && g.c.rows[1].to.close === '14:00' && g.s.data.left_out.length === 3, 'lists: several special dates', `${JSON.stringify(g.r)} ${g.s.raw}`);
    g = await suggest(a, 'a-north', 'suggest_barbers', { shop: 'a-north', barbers: [{ barber: 'Barber A', state: 'off' }, { barber: 'Barber B', state: 'break' }, { barber: 'Barber Q', state: 'off' }] });
    ok(g.c.of === 'barber' && g.c.rows.map((x) => `${x.b} ${x.name} ${x.from} ${x.to}`).join() === 'b1 Imran working off,b2 Will working break' && !/Imran|"Will"/.test(g.s.raw) && /They are: Barber A \(working\)/.test(g.s.raw), 'lists: barbers by label, with their names on the card and not sent', `${JSON.stringify(g.r)} ${g.s.raw}`);
    const chair = { ...(await get('boards/a-north')).data, t: { k1: { n: 1, s: 'chair', at: Date.now(), eta: 0, src: 'desk', b: 'b1', ct: Date.now() } } };
    await put('boards/a-south', chair);
    g = await suggest(sup, '', 'suggest_barbers', { shop: 'a-south', barbers: [{ barber: 'Barber A', state: 'off' }] });
    ok(g.s.error && /customer in the chair/.test(g.s.raw) && !g.r.suggestions.length, 'lists: a barber who is cutting cannot be set as off', g.s.raw);
    await put('boards/a-south', board({ b1: man('Southerner', 1) }));
    for (const [name, input, why, label] of [
      ['suggest_price_list', { shop: 'a-north', changes: Array.from({ length: 21 }, () => ({ service: 'Fade', new_price: 21 })) }, /at most 20/, 'more than 20 changes'],
      ['suggest_price_list', { shop: 'a-north', changes: [] }, /at least one/, 'an empty card'],
      ['suggest_price_list', { shop: 'a-north', changes: 'all' }, /at least one/, 'something that is not a list'],
      ['suggest_price_list', { shop: 'a-north', changes: [null] }, /Nothing was prepared/, 'a change with nothing in it'],
      ['suggest_barbers', { shop: 'a-north', barbers: [{ barber: 'Barber A', state: 'sacked' }] }, /must be working/, 'a state that does not exist'],
      ['suggest_price_list', { shop: 'b-high', changes: [{ service: 'Fade', new_price: 21 }] }, /no such shop/, 'another owner’s shop'],
      ['suggest_barbers', { shop: 'b-high', barbers: [{ barber: 'Rival', state: 'off' }] }, /no such shop/, 'another owner’s barber'],
      ['suggest_new_services', { shop: 'a-south', services: [{ category: 'Cuts', name: 'Perm', price: 21 }] }, /no such shop/, 'the owner’s shop with Ask AI off'],
      ['suggest_remove_service', { shop: 'a-north' }, /no such tool/, 'a tool that does not exist (removing a service)'],
    ]) { g = await suggest(a, 'a-north', name, input); ok(g.s.error && why.test(g.s.raw) && !g.r.suggestions.length, `lists: refused for ${label}`, g.s.raw); }
    const dateNow = async (p) => (await get(p)).raw.replace(/"updateTime":"[^"]*"/g, '');
    ok((await dateNow('menus/a-north')) === was.replace(/"updateTime":"[^"]*"/g, '') && (await dateNow('boards/a-north')) === boardWas.replace(/"updateTime":"[^"]*"/g, ''), 'lists: after all of those the server has saved nothing');
    const d = JSON.parse(kept).fields;
    await put('menus/a-north', { json: d.json.stringValue, visit: d.visit.stringValue, updatedAt: 1 });
  }

  // ---------- limits, failures, switching off ----------
  const before = (await count('a-north')).n;
  script = [{ fail: 500 }, { fail: 500 }];
  r = await ask(a, 'a-north', 'Hello');
  ok(r.why === 'busy' && (await count('a-north')).n === before, 'limit: a question that got no answer is given back', JSON.stringify(r));
  script = [{ stop: 'refusal' }];
  r = await ask(a, 'a-north', 'Hello');
  ok(/can’t help with that one/.test(r.text), 'ask: a declined question gets a plain answer', JSON.stringify(r));
  script = Array.from({ length: 7 }, () => ({ use: ['list_shops', {}] }));
  const n0 = sent.length;
  r = await ask(a, 'a-north', 'Loop');
  ok(sent.length - n0 === 7 && sent.at(-1).body.tool_choice?.type === 'none', 'ask: it cannot look things up for ever', `${sent.length - n0} ${JSON.stringify(sent.at(-1).body.tool_choice)}`);
  script = [];
  await put('shops/b-high', shopDoc('B High', { askAi: 1, askCap: 2, reviews: 1 }));
  const three = await Promise.all([1, 2, 3].map(() => ask(b, 'b-high', 'Hi')));
  ok(three.filter((x) => x.why === 'cap').length === 1 && (await count('b-high')).n === 2, 'limit: three at once against a limit of two, one is refused', JSON.stringify(three));
  await put('shops/a-north', shopDoc('A North', { askAi: 1, reviews: 1, status: 'paused' }));
  ok((await ask(a, 'a-north', 'Hi')).why === 'off', 'off: a paused shop has no Ask AI');
  await put('shops/a-north', shopDoc('A North', { askAi: 0, reviews: 1 }));
  ok((await ask(a, 'a-north', 'Hi')).why === 'off', 'off: switching it off takes effect at the next question');

  // ---------- connecting Google ----------
  const start = async (who, shop) => new URL((await rev(who, { action: 'start', shop })).url);
  for (const [who, shop, why, label] of [[null, 'a-north', 'signin', 'nobody signed in'], [co, 'a-north', 'who', 'a co-admin'], [a, 'b-high', 'shop', 'another owner’s shop'], [a, 'a-south', 'off', 'a shop with it off'], [a, '', 'shop', 'no shop']]) {
    r = await rev(who, { action: 'start', shop });
    ok(r.why === why, `reviews: refused for ${label}`, JSON.stringify(r));
  }
  ok((await rev(a, { action: 'constructor', shop: 'a-north' })).why === 'action', 'reviews: an unknown request is refused');
  let u = await start(a, 'a-north');
  ok(u.origin === 'https://accounts.google.com' && u.searchParams.get('client_id') === 'cid' && u.searchParams.get('access_type') === 'offline' && u.searchParams.get('scope') === g.scope, 'reviews: connecting opens Google’s own page', u.href);
  let state = u.searchParams.get('state');
  ok((await rev(b, { action: 'finish', code: 'ok', state })).why === 'state' && (await rev(a, { action: 'finish', code: 'ok', state })).why === 'state', 'reviews: a connection started by one person cannot be finished by another, and is then spent');
  state = (await start(a, 'a-north')).searchParams.get('state');
  await save(`@/gbpStates/${createHash('sha256').update(state).digest('hex')}`, { uid: a.uid, shop: 'a-north', until: Date.now() - 1 });
  ok((await rev(a, { action: 'finish', code: 'ok', state })).why === 'state', 'reviews: a connection left for too long is refused');
  g.scope = 'openid';
  state = (await start(a, 'a-north')).searchParams.get('state');
  ok((await rev(a, { action: 'finish', code: 'ok', state })).why === 'scope' && !(await rev(a, { action: 'status', shop: 'a-north' })).connected, 'reviews: without the permission nothing is connected');
  g.scope = 'https://www.googleapis.com/auth/business.manage';
  state = (await start(a, 'a-north')).searchParams.get('state');
  r = await rev(a, { action: 'finish', code: 'ok', state });
  ok(r.shop === 'a-north' && r.profiles.length === 2 && !r.profile, 'reviews: with two profiles, it asks which one', JSON.stringify(r));
  ok((await rev(a, { action: 'list', shop: 'a-north' })).why === 'choose', 'reviews: none are shown before one is chosen');
  ok((await rev(a, { action: 'choose', shop: 'a-north', profile: 'accounts/9/locations/9' })).why === 'profile', 'reviews: only a profile on that Google account can be chosen');
  ok((await rev(sup, { action: 'profiles', shop: 'a-north' })).why === 'reconnect', 'reviews: only whoever connected it sees that account’s other profiles');
  r = await rev(a, { action: 'choose', shop: 'a-north', profile: 'accounts/1/locations/11' });
  ok(r.profile?.name === 'North Shop', 'reviews: the shop’s profile is chosen', JSON.stringify(r));
  const link = await get('gbpLinks/a-north');
  ok(!(await get('@/gbpLinks/a-north')).data, 'reviews: the connection is kept in the owner’s database, not the main one');
  ok(!link.raw.includes('refresh-SECRET') && link.data.key.length > 40, 'reviews: Google’s key is stored encrypted');
  for (const who of [a, sup, cust]) ok((await get('gbpLinks/a-north', who)).status === 403, 'rules: no login can read a Google connection, not even the super admin');
  ok((await get('@/gbpStates/x', a)).status === 403 && (await save('gbpLinks/a-north', { key: 'x' }, a)) === 403, 'rules: or write one');

  // ---------- reading and answering ----------
  r = await rev(a, { action: 'list', shop: 'a-north' });
  ok(r.reviews?.length === 2 && r.reviews[0].stars === 2 && r.reviews[1].name === '' && r.average === 3.5, 'reviews: they are listed, an anonymous one without a name', JSON.stringify(r));
  ok(!(await get('gbpLinks/a-north')).raw.includes('Priya'), 'reviews: and none is stored');
  ok((await rev(b, { action: 'list', shop: 'a-north' })).why === 'shop', 'seal: another shop owner cannot read them');
  ok((await rev(b, { action: 'post', shop: 'a-north', review: 'rev_1', text: 'Hi' })).why === 'shop', 'seal: or answer them');
  ok((await rev(a, { action: 'draft', shop: 'a-north', stars: 2, text: 'x' })).why === 'ai-off', 'draft: needs Ask AI on as well');
  await put('shops/a-north', shopDoc('A North', { askAi: 1, reviews: 1 }));
  script = [{ text: 'Sorry you waited.' }];
  const cb = (await count('a-north')).n;
  r = await rev(a, { action: 'draft', shop: 'a-north', stars: 2, text: REVIEWS[0].comment, name: 'Priya Patel' });
  ok(r.text === 'Sorry you waited.' && (await count('a-north')).n === cb + 1, 'draft: a reply is drafted and counts as one question', JSON.stringify(r));
  ok(!/Priya|Patel|900321/.test(sent.at(-1).raw) && /Waited an hour/.test(sent.at(-1).raw), 'draft: the reviewer’s name and number are not sent');
  ok(!g.calls.some((x) => x.method === 'PUT'), 'draft: and nothing has been posted');
  ok((await rev(a, { action: 'post', shop: 'a-north', review: '../../x', text: 'Hi' })).why === 'review' && (await rev(a, { action: 'post', shop: 'a-north', review: 'rev_1', text: ' ' })).why === 'empty' && (await rev(a, { action: 'post', shop: 'a-north', review: 'rev_1', text: '£'.repeat(2049) })).why === 'long', 'post: a bad review id, an empty reply and one over Google’s limit are refused');
  r = await rev(a, { action: 'post', shop: 'a-north', review: 'rev_1', text: 'Sorry about the wait.' });
  const p = g.calls.at(-1);
  ok(r.reply?.state === 'PENDING' && p.method === 'PUT' && p.url === '/mybusiness.googleapis.com/v4/accounts/1/locations/11/reviews/rev_1/reply' && JSON.parse(p.raw).comment === 'Sorry about the wait.', 'post: exactly what was written goes to that review', JSON.stringify(p));
  g.refuse = 403;
  ok((await rev(a, { action: 'list', shop: 'a-north' })).why === 'google', 'reviews: Google not allowing it is explained');
  g.refuse = 0;
  g.dead = true;
  ok((await rev(a, { action: 'list', shop: 'a-north' })).why === 'reconnect', 'reviews: a connection ended at Google asks to connect again');
  g.dead = false;

  // ---------- the rules ----------
  ok((await get(`aiShops/a-north/months/${MONTH}`, sup)).status === 200 && (await get(`aiShops/a-north/months/${MONTH}`, a)).status === 403, 'rules: only the super admin reads the counts');
  ok((await save(`aiShops/a-north/months/${MONTH}`, { n: 0 }, a)) === 403 && (await save(`aiShops/a-north/months/${MONTH}`, { n: 0 }, sup)) === 403, 'rules: nobody can change a count');
  ok((await put('shops/a-south', shopDoc('A South', { askAi: 1, askCap: 50, reviews: 1 }), a)) === 403, 'rules: a shop owner cannot switch it on for themselves');
  ok((await put('shops/a-south', shopDoc('A South', { askAi: 1, askCap: 50, reviews: 1 }), sup)) === 200 && (await put('shops/a-south', shopDoc('A South', { askAi: 2 }), sup)) === 403 && (await put('shops/a-south', shopDoc('A South', { askCap: 5001 }), sup)) === 403, 'rules: the super admin can, within range');
  await put('shops/a-south', shopDoc('A South', {}));

  // ---------- the screens ----------
  const shots = process.env.HB_SHOTS;
  const shot = (pg, name) => (shots ? pg.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) : null);
  const fits = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const shown = (pg, sel) => pg.$eval(sel, (e) => e.getBoundingClientRect().height > 0).catch(() => false);
  const until = async (f, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(250); } return false; };
  const person = async (who, path, size, tag) => { const pg = await open(await browser.createBrowserContext(), path, size, tag); await until(() => pg.$('#tool-signin')); await signIn(pg, '#tool-signin', who.email); return pg; };

  const A = await person(a, '/admin/ask/?emulator', LAPTOP, 'ask-owner');
  ok(await until(() => shown(A, '[data-hello]')), 'ask page: opens for the shop owner', await txt(A, 'main'));
  ok(/Ask AI/.test(await txt(A, '[data-hd-nav]')) && /Reviews/.test(await txt(A, '[data-hd-nav]')), 'menu: the owner sees Ask AI and Reviews', await txt(A, '[data-hd-nav]'));
  ok(!(await shown(A, '[data-shop-row]')), 'ask page: no shop picker with one shop');
  await shot(A, 'ask-start');
  script = [{ text: '**£47** so far.\n\n| Barber | Takings |\n|---|---|\n| Barber A | £20 |\n| Barber B | £17 |\n\n<img src=x onerror="window.bad=1">' }];
  await setValue(A, '#ai-q', 'How are we doing?');
  await submit(A, '[data-form]');
  ok(await waitText(A, '[data-log]', /£47 so far/) && (await A.$$('[data-log] table td')).length === 4 && /Imran/.test(await txt(A, '[data-log]')), 'ask page: the answer shows, with its table and real names', await txt(A, '[data-log]'));
  ok(!(await A.evaluate(() => window.bad)) && !(await A.$('[data-log] img')), 'ask page: HTML in an answer is never run');
  ok(/of 200 questions used/.test(await txt(A, '[data-used]')), 'ask page: shows how many questions are used');
  await shot(A, 'ask-answer');
  script = [{ text: 'Fine.' }];
  await setValue(A, '#ai-q', 'And Imran?');
  await submit(A, '[data-form]');
  await waitText(A, '[data-log]', /Fine\./);
  const m = sent.at(-1).body.messages;
  ok(m.length === 3 && !/Imran/.test(sent.at(-1).raw) && /And Barber A\?/.test(JSON.stringify(m)), 'ask page: a follow-up sends the conversation, names hidden again', JSON.stringify(m));
  // A change it prepared: shown on a card, and saved only by the tap.
  {
    const boardNow = async () => (await get('boards/a-north')).data;
    script = [{ use: ['suggest_queue_message', { shop: 'a-north', message: 'Back at 2pm <b>x</b>' }] }, { use: ['suggest_minutes_per_cut', { shop: 'a-north', minutes: 25 }] }, { text: 'I have prepared both. Check the cards and tap Apply.' }];
    await setValue(A, '#ai-q', 'Say back at 2pm and allow 25 minutes a cut');
    await submit(A, '[data-form]');
    ok(await until(async () => (await A.$$('[data-card]')).length === 2), 'card: each prepared change shows on its own card', await txt(A, '[data-log]'));
    const cardText = await txt(A, '[data-card="note"]');
    ok(/A North/.test(cardText) && /No message/.test(cardText) && /“Back at 2pm <b>x<\/b>”/.test(cardText) && /Nothing changes until you tap Apply/.test(cardText) && !(await A.$('[data-card] b b')), 'card: it shows the shop, the value now and the exact new words, as text', cardText);
    await sleep(1500);
    let live = await boardNow();
    ok(live.note === '' && live.avg === 20, 'card: nothing is saved while the card just sits there', JSON.stringify(live));
    await shot(A, 'ask-cards');
    await tap(A, '[data-card="note"] [data-apply]');
    ok(await waitText(A, '[data-card="note"]', /Saved\./) && (await boardNow()).note === 'Back at 2pm <b>x</b>' && !(await A.$('[data-card="note"] [data-apply]')), 'card: Apply saves it, once, under the owner’s own login', await txt(A, '[data-card="note"]'));
    ok((await boardNow()).avg === 20, 'card: applying one card leaves the other alone');
    await tap(A, '[data-card="avg"] [data-skip]');
    ok(await waitText(A, '[data-card="avg"]', /Not changed\./) && (await boardNow()).avg === 20 && !(await A.$('[data-card="avg"] [data-apply]')), 'card: “Don’t change” saves nothing and takes the button away');
    script = [{ use: ['suggest_online_joining', { shop: 'a-north', open: false }] }, { text: 'Prepared. Tap Apply to stop online joining.' }];
    await setValue(A, '#ai-q', 'Stop online joining');
    await submit(A, '[data-form]');
    await until(() => A.$('[data-card="online"]'));
    ok(/tapped Apply and it is now “Back at 2pm/.test(sent.at(-1).raw) && /chose not to change it/.test(sent.at(-1).raw), 'card: the next question tells the model what became of the cards', JSON.stringify(sent.at(-1).body.messages).slice(0, 600));
    await put('boards/a-north', { ...(await boardNow()), online: false, updatedAt: Date.now() }); // the desk stops the queue first
    await tap(A, '[data-card="online"] [data-apply]');
    ok(await waitText(A, '[data-card="online"]', /changed by someone else/), 'card: a card made before someone else changed the setting is refused', await txt(A, '[data-card="online"]'));
    await put('boards/a-north', { ...(await boardNow()), online: true, note: '', updatedAt: Date.now() });
    await shot(A, 'ask-cards-done');
  }
  // Prices, special hours and the notice: saved by the tap, written in the history, and undone from it.
  {
    const menuNow = async () => { const d = (await get('menus/a-north')).data; return { cats: JSON.parse(d.json), visit: JSON.parse(d.visit ?? '{}') }; };
    const day = addDays(TODAY, 5);
    script = [{ use: ['suggest_price', { shop: 'a-north', service: 'Fade', new_price: 22 }] }, { use: ['suggest_special_hours', { shop: 'a-north', date: day, closed: true }] }, { use: ['suggest_notice', { shop: 'a-north', notice: 'Cash only <i>today</i>' }] }, { text: 'I have prepared all three. Check the cards and tap Apply.' }];
    await setValue(A, '#ai-q', 'Fade to £22, closed that day, and a notice');
    await submit(A, '[data-form]');
    ok(await until(async () => (await A.$('[data-card="price"]')) && (await A.$('[data-card="hours"]')) && (await A.$('[data-card="notice"]'))), 'publish card: price, hours and notice each show on a card', await txt(A, '[data-log]'));
    const priceText = await txt(A, '[data-card="price"]');
    ok(/Price of Fade/.test(priceText) && /£20/.test(priceText) && /£22/.test(priceText) && /Nothing changes until you tap Apply/.test(priceText) && !/not published yet/.test(priceText), 'publish card: it shows the service, the price now and the new price', priceText);
    await sleep(1200);
    ok((await menuNow()).cats[0].items[0].price === '£20', 'publish card: nothing is saved while the cards just sit there');
    await shot(A, 'ask-publish-cards');
    await tap(A, '[data-card="price"] [data-apply]');
    let now = await menuNow();
    ok(await waitText(A, '[data-card="price"]', /Saved and published/) && (now = await menuNow()).cats[0].items[0].price === '£22' && now.cats[0].items[0].name === 'Fade' && now.visit.notice === 'Closed Monday', 'publish card: Apply saves the new price and keeps the rest of the record', JSON.stringify(now));
    await tap(A, '[data-card="hours"] [data-apply]');
    await waitText(A, '[data-card="hours"]', /Saved and published/);
    await tap(A, '[data-card="notice"] [data-apply]');
    await waitText(A, '[data-card="notice"]', /Saved and published/);
    now = await menuNow();
    ok(now.visit.notice === 'Cash only <i>today</i>' && now.visit.overrides.length === 1 && now.visit.overrides[0].date === day && now.visit.overrides[0].closed === true && now.cats[0].items[0].price === '£22', 'publish card: hours and notice save too, each keeping the others', JSON.stringify(now));
    ok(await until(async () => (await A.$$('[data-hist-list] li')).length === 3) && !(await A.$('[data-hist-list] i')), 'history: each applied change is listed, as text', await txt(A, '[data-hist]'));
    const lines = (await get('menus/a-north/changes')).raw;
    ok((lines.match(/"uid"/g) ?? []).length === 3 && lines.includes(a.uid), 'history: each line records who made the change', lines.slice(0, 300));
    await A.$eval('[data-hist]', (e) => { e.open = true; });
    await shot(A, 'ask-history');
    const undo = async (n) => { const b = (await A.$$('[data-hist-list] [data-undo]'))[n]; await b.evaluate((e) => e.click()); };
    await undo(2); // the oldest: the price
    ok(await waitText(A, '[data-hist-msg]', /Undone\./) && (await menuNow()).cats[0].items[0].price === '£20' && (await menuNow()).visit.notice === 'Cash only <i>today</i>', 'history: Undo puts the old price back and leaves the rest', JSON.stringify(await menuNow()));
    ok(await until(async () => /Undone/.test(await txt(A, '[data-hist-list]')) && (await A.$$('[data-hist-list] li')).length === 4 && (await A.$$('[data-hist-list] [data-undo]')).length === 2), 'history: the undo is itself listed, and an undone change cannot be undone twice', await txt(A, '[data-hist-list]'));
    const d = (await get('menus/a-north')).data;
    await put('menus/a-north', { ...d, visit: JSON.stringify({ notice: 'Someone else wrote this', overrides: JSON.parse(d.visit).overrides }), updatedAt: Date.now() });
    await undo(0); // the newest: the notice, since changed on the Prices page
    ok(await waitText(A, '[data-hist-msg]', /changed again since/) && (await menuNow()).visit.notice === 'Someone else wrote this', 'history: Undo is refused when it has been changed again since', await txt(A, '[data-hist-msg]'));
    script = [{ use: ['suggest_price', { shop: 'a-north', service: 'Fade', new_price: 25 }] }, { text: 'Prepared.' }];
    await A.evaluate(() => localStorage.setItem('hb-menu-v1:a-north', '[]'));
    await setValue(A, '#ai-q', 'Fade to £25');
    await submit(A, '[data-form]');
    await until(async () => (await A.$$('[data-card="price"]')).length === 2);
    const last = (await A.$$('[data-card="price"]')).at(-1);
    ok(/not published yet/.test(await last.evaluate((e) => e.textContent)), 'publish card: it warns about unpublished edits on the Prices page on this device');
    await put('menus/a-north', { json: JSON.stringify([{ name: 'Cuts', items: [{ name: 'Fade', price: '£21', note: '' }] }]), visit: JSON.stringify({ notice: 'Closed Monday', overrides: [] }), updatedAt: Date.now() });
    await (await last.$('[data-apply]')).evaluate((e) => e.click());
    ok(await until(async () => /changed by someone else/.test(await last.evaluate((e) => e.textContent))) && (await menuNow()).cats[0].items[0].price === '£21', 'publish card: a card made before the price was changed elsewhere is refused');
    await A.evaluate(() => localStorage.removeItem('hb-menu-v1:a-north'));
  }
  // One card with several changes: only the ticked ones are saved, all together, and once.
  {
    const menuNow = async () => { const d = (await get('menus/a-north')).data; return { cats: JSON.parse(d.json), visit: JSON.parse(d.visit ?? '{}') }; };
    const lines = async () => ((await get('menus/a-north/changes')).raw.match(/"what"/g) ?? []).length;
    const prices = async () => (await menuNow()).cats.flatMap((c) => c.items.map((i) => `${i.name} ${i.price}`)).join();
    const start = { json: JSON.stringify([{ name: 'Cuts', items: [{ name: 'Fade', price: '£20', note: '' }, { name: 'Buzz', price: '£12', note: '' }, { name: 'Kids', price: '£9', note: '' }] }]), visit: JSON.stringify({ notice: 'Hello', overrides: [] }), updatedAt: 1 };
    let answer = null;
    A.on('response', async (r) => { if (/askAi$/.test(r.url()) && r.request().method() === 'POST') answer = (await r.json().catch(() => null))?.result ?? null; });
    const show = async (name, input, of) => {
      const n = (await A.$$('[data-card]')).length;
      script = [{ use: [name, { shop: 'a-north', ...input }] }, { text: 'I have prepared it. Check the card and tap Apply.' }];
      await setValue(A, '#ai-q', 'Several changes please');
      await submit(A, '[data-form]');
      await until(async () => (await A.$$('[data-card]')).length > n);
      const c = (await A.$$(`[data-card="${of}"]`)).at(-1);
      return { c, text: () => c.evaluate((e) => e.textContent), untick: (row) => c.$eval(`[data-row="${row}"]`, (e) => e.click()), apply: () => c.$eval('[data-apply]', (e) => e.click()), says: (re) => until(async () => re.test(await c.evaluate((e) => e.textContent))) };
    };
    const threePrices = { changes: [{ service: 'Fade', new_price: 22 }, { service: 'Buzz', new_price: 13 }, { service: 'Kids', new_price: 10 }] };
    await put('menus/a-north', start);
    let k = await show('suggest_price_list', threePrices, 'many'), n0 = await lines();
    ok(/Fade£20 → £22/.test(await k.text()) && /Apply 3 of 3/.test(await k.text()) && /No message is sent to anyone/.test(await k.text()), 'list card: every change with its old and new value, and who is told', await k.text());
    await shot(A, 'ask-list-card');
    await k.untick(2);
    ok(/Apply 2 of 3/.test(await k.text()), 'list card: the button counts what is ticked');
    await k.apply();
    ok((await k.says(/2 prices saved and published\. Left as it was: Price of Buzz/)) && (await prices()) === 'Fade £22,Buzz £12,Kids £10' && (await menuNow()).visit.notice === 'Hello' && (await lines()) === n0 + 2, 'list card: only the ticked changes are saved, each with a line in the history', `${await k.text()} ${await prices()} ${await lines()}`);
    ok(await until(async () => /Price of Kids: £9 to £10/.test(await txt(A, '[data-hist-list]'))), 'list card: they are listed under the changes made');
    await A.$eval('[data-hist-list] [data-undo]', (e) => e.click());
    ok(await until(async () => (await prices()) !== 'Fade £22,Buzz £12,Kids £10') && (await lines()) === n0 + 3, 'list card: and each can be undone on its own', await prices());

    // The first tap was saved but its answer was lost: the second tap finds that and saves nothing twice.
    await put('menus/a-north', start);
    k = await show('suggest_price_list', { changes: threePrices.changes.slice(0, 2) }, 'many');
    ok(/Price of Buzz/.test(sent.at(-1).raw) && /left out/.test(sent.at(-1).raw), 'list card: the next question tells the model what was applied and what was left out');
    const id = answer.suggestions[0].card;
    await put('menus/a-north', { ...start, json: JSON.stringify([{ name: 'Cuts', items: [{ name: 'Fade', price: '£22', note: '' }, { name: 'Buzz', price: '£13', note: '' }] }]) });
    for (const x of [1, 2]) await put(`menus/a-north/changes/${id}-${x}`, { what: '{}', at: Date.now(), uid: a.uid, undo: '' });
    n0 = await lines();
    await k.apply();
    ok((await k.says(/2 prices saved/)) && (await prices()) === 'Fade £22,Buzz £13' && (await lines()) === n0, 'list card: a tap sent again after a lost answer saves nothing twice', `${await k.text()} ${await prices()}`);

    await put('menus/a-north', start);
    k = await show('suggest_price_list', threePrices, 'many');
    await put('menus/a-north', { ...start, json: start.json.replace('£12', '£14') }); // changed on the Prices page meanwhile
    n0 = await lines();
    await k.apply();
    ok((await k.says(/Nothing was saved: one of these was changed/)) && (await prices()) === 'Fade £20,Buzz £14,Kids £9' && (await lines()) === n0, 'list card: when one has changed since, none is saved', `${await k.text()} ${await prices()}`);

    k = await show('suggest_new_services', { services: [{ category: 'Cuts', name: 'Wash <b>x</b>', price: 5, note: 'Any time' }] }, 'many');
    ok(/Not on the list → £5, “Any time”/.test(await k.text()) && !(await k.c.$('b b')), 'service card: a new service is shown as text', await k.text());
    await k.apply();
    ok((await k.says(/1 service saved/)) && (await prices()).endsWith('Wash <b>x</b> £5'), 'service card: Apply adds it to its category', await prices());
    await until(async () => /New service: Wash/.test(await txt(A, '[data-hist-list]')));
    await A.$eval('[data-hist-list] [data-undo]', (e) => e.click());
    ok(await until(async () => (await prices()) === 'Fade £20,Buzz £14,Kids £9'), 'service card: Undo takes it off again', await prices());

    const day = addDays(TODAY, 9);
    k = await show('suggest_special_dates', { dates: [{ date: day, closed: true }, { date: addDays(day, 1), open: '10:00', close: '14:00' }] }, 'many');
    await k.apply();
    ok((await k.says(/2 dates saved/)) && (await menuNow()).visit.overrides.map((o) => o.date).join() === `${day},${addDays(day, 1)}` && (await menuNow()).visit.notice === 'Hello', 'dates card: both dates are saved and the notice is kept', JSON.stringify((await menuNow()).visit));

    const staffNow = async () => (await get('boards/a-north')).data.staff;
    k = await show('suggest_barbers', { barbers: [{ barber: 'Barber A', state: 'off' }, { barber: 'Barber B', state: 'break' }] }, 'many');
    ok(/ImranWorking → Off/.test(await k.text()) && /turned on alerts are told/.test(await k.text()) && /until someone sets them/.test(await k.text()), 'barbers card: names, states and who may be told', await k.text());
    await k.apply();
    ok((await k.says(/2 barbers saved/)) && (await staffNow()).b1.on === false && (await staffNow()).b2.on === true && (await staffNow()).b2.brk === true, 'barbers card: Apply sets them on the queue', JSON.stringify(await staffNow()));
    k = await show('suggest_barbers', { barbers: [{ barber: 'Barber A', state: 'working' }, { barber: 'Barber B', state: 'off' }] }, 'many');
    const b0 = (await get('boards/a-north')).data;
    await put('boards/a-north', { ...b0, staff: { ...b0.staff, b2: { ...b0.staff.b2, brk: false } }, t: { k1: { n: 1, s: 'chair', at: Date.now(), eta: 0, src: 'desk', b: 'b2', ct: Date.now() } } });
    await k.apply();
    ok((await k.says(/Nothing was saved: one of these/)) && (await staffNow()).b1.on === false, 'barbers card: when one has moved since, none is changed', await k.text());
    await put('boards/a-north', board({ b1: man('Imran', 1), b2: man('Will', 2) }));
    await A.setViewport({ width: PHONE.width, height: PHONE.height }); // the width alone: a change to a touch screen would load the page again
    k = await show('suggest_price_list', { changes: [{ service: 'Fade', new_price: 22 }, { service: 'Kids', new_price: 10 }] }, 'many');
    ok((await k.c.$$('[data-row]')).length === 2 && await fits(A), 'list card: fits a phone');
    await shot(A, 'ask-list-phone');
    await A.setViewport(LAPTOP);
  }
  script = [{ fail: 500 }, { fail: 500 }];
  await setValue(A, '#ai-q', 'Keep my words');
  await submit(A, '[data-form]');
  ok(await waitText(A, '[data-msg]', /not counted/) && (await A.$eval('#ai-q', (e) => e.value)) === 'Keep my words', 'ask page: when it fails, the question is still in the box');
  await tap(A, '[data-new]');
  ok(await shown(A, '[data-hello]') && !(await txt(A, '[data-log]')), 'ask page: a new conversation starts clean');

  const F = await person(a, '/admin/ask/?emulator', PHONE, 'ask-phone');
  await until(() => shown(F, '[data-hello]'));
  ok(await fits(F), 'ask page: fits a phone');
  await shot(F, 'ask-phone');
  const C = await person(co, '/admin/ask/?emulator', LAPTOP, 'ask-co');
  ok(await waitText(C, 'main', /This page is for shop owners/) && !/Ask AI/.test(await txt(C, '[data-hd-nav]')), 'ask page: a co-admin is told it is for shop owners, and has no link to it', await txt(C, 'main'));
  const S = await person(sup, '/admin/ask/?emulator', LAPTOP, 'ask-super');
  ok(await until(() => shown(S, '[data-shop-row]')) && /All shops/.test(await txt(S, '[data-shop-pick]')) && /A South/.test(await txt(S, '[data-shop-pick]')), 'ask page: the super admin can pick any shop, or all of them', await txt(S, '[data-shop-pick]'));

  // Reviews, coming back from Google with the one-time code.
  await rev(a, { action: 'disconnect', shop: 'a-north' });
  ok(g.calls.at(-1).url.includes('/revoke') && g.calls.at(-1).raw.includes('refresh-SECRET-1') && !(await get('gbpLinks/a-north')).data, 'disconnect: the connection is deleted and Google is told');
  const R = await person(a, '/admin/reviews/?emulator', LAPTOP, 'reviews');
  ok(await until(() => shown(R, '[data-connect]')), 'reviews page: asks to connect the profile', await txt(R, 'main'));
  await shot(R, 'reviews-connect');
  state = (await start(a, 'a-north')).searchParams.get('state');
  await R.goto(R.url().replace(/\?.*/, `?emulator&state=${state}&code=ok&scope=x`), { waitUntil: 'load' });
  ok(await until(() => shown(R, '[data-choose]')) && !/code=|state=/.test(R.url()), 'reviews page: back from Google, it asks which profile, and the code is gone from the address', R.url());
  await tap(R, '[data-profile-id="accounts/1/locations/11"]');
  ok(await until(async () => (await R.$$('[data-review]')).length === 2) && /3\.5 out of 5 from 2 reviews/.test(await txt(R, '[data-score]')), 'reviews page: then shows the reviews', await txt(R, 'main'));
  await R.select('[data-filter]', 'open');
  ok((await R.$$('[data-review]')).length === 1, 'reviews page: can show only those not answered');
  await tap(R, '[data-write]');
  script = [{ text: 'We are sorry about the wait.' }];
  const puts = () => g.calls.filter((x) => x.method === 'PUT').length;
  const n1 = puts();
  await tap(R, '[data-draft]');
  ok(await until(() => R.$eval('[data-reply] textarea', (e) => /sorry about the wait/.test(e.value))) && puts() === n1, 'reviews page: a draft fills the box and posts nothing');
  await shot(R, 'reviews-draft');
  await submit(R, '[data-reply]');
  ok(await waitText(R, '[data-list]', /Google is checking it/) && puts() === n1 + 1, 'reviews page: Post sends it, once', await txt(R, '[data-list]'));
  await R.setViewport(PHONE);
  ok(await fits(R), 'reviews page: fits a phone');
  await shot(R, 'reviews-phone');

  const U = await open(await browser.createBrowserContext(), '/super/?emulator', LAPTOP, 'super');
  await until(() => U.$('#su-signin'));
  await signIn(U, '#su-signin', sup.email);
  ok(await waitText(U, '[data-shop="a-north"] [data-ask-usage]', /This month so far: \d+ questions, about \$/), 'super admin: a shop’s questions and cost this month', await txt(U, '[data-shop="a-north"] [data-ask-usage]'));
  const card = '[data-shop="a-south"]';
  ok(/Ask AI Off/.test(await txt(U, `${card} [data-feats]`)) && /Google reviews Off/.test(await txt(U, `${card} [data-feats]`)), 'super admin: both start off', await txt(U, `${card} [data-feats]`));
  await setValue(U, `${card} [name=askAi]`, '1');
  await setValue(U, `${card} [name=askCap]`, '30');
  await submit(U, `${card} form[data-details]`);
  ok(await waitText(U, `${card} [data-feats]`, /Ask AI On: 30 questions a month/), 'super admin: switching Ask AI on for one shop', await txt(U, `${card} [data-savebar]`));
  const saved = (await get('shops/a-south')).data, inOwners = (await get('@biz-a/shops/a-south')).data;
  ok(inOwners.askAi === 1 && inOwners.askCap === 30 && saved.askAi === 1 && saved.askCap === 30 && saved.reviews === 0, 'super admin: is saved for that shop', JSON.stringify(saved));
} catch (e) { ok(false, 'the test ran to the end', e.stack); }
await browser.close();
claude.close(); google.close();
process.exit(report());
