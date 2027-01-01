// The cards Ask AI shows for a change it has prepared (functions/ask.js): the checks each change
// goes through, and the "list" cards, which hold up to 20 changes with a tick box for each.
// NOTHING HERE WRITES. The server checks the change against the shop's records and hands a card to
// the page; the person's own tap saves it, under their own login, and the database rules check it
// again. Every card has an id of its own, which is kept with what it saved, so a second tap, or a
// tap sent again after a lost connection, saves nothing twice (src/lib/cloud.ts).
//
// The list cards, new services and barbers' working state are off until ASK_AI_LISTS=1 is in
// functions/.env.chairqueue (docs/ask-ai.md). Off, Claude is not told that they exist.
import { randomBytes } from 'node:crypto';
import { ownerDb } from './databases.js';
import { redact } from './private.js';
import { cleanBoard, londonDay } from './queue/board.js';
import { addDays } from './queue/sales.js';

export const LISTS_ON = process.env.ASK_AI_LISTS === '1';
export const MOST_ROWS = 20;
const DATES_MAX = 60, NAME_MAX = 60, ITEM_NOTE_MAX = 120;
const LIST_BYTES = 19000; // the rules refuse a price list of 20,000 or more
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export const plain = (text) => Object.assign(new Error(text), { plain: text }); // a problem Claude is told about
export const cardId = () => `k${randomBytes(10).toString('hex')}`;
export const hoursText = (o) => (!o ? 'the usual hours' : o.closed ? 'closed all day' : `${o.open} to ${o.close}`);
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const one = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const parse = (text, empty) => { try { return JSON.parse(text ?? '') ?? empty; } catch { return empty; } };

// What a shop has published: its price list (its own, or its business's shared one), its special
// dates and its notice.
export async function publishedBy(reach, shop) {
  const { biz } = reach[shop], db = ownerDb(biz);
  const [own, business] = await Promise.all([db.doc(`menus/${shop}`).get(), db.doc(`businesses/${biz}`).get()]);
  const shared = business.data()?.prices === 'shared' ? parse((await db.doc(`bizMenus/${biz}`).get()).data()?.json, []) : [];
  const ownList = parse(own.data()?.json, []), isShared = Array.isArray(shared) && shared.length > 0;
  const visit = parse(own.data()?.visit, {});
  return { biz, list: isShared ? 'business' : 'shop', cats: isShared ? shared : Array.isArray(ownList) ? ownList : [], exists: own.exists || isShared, visit, dates: Array.isArray(visit.overrides) ? visit.overrides : [] };
}
export const needList = (p) => { if (!p.cats.length) throw plain('This shop has not published its own price list yet. Tell the person to publish it on the Prices page first.'); };
// Special hours and the notice are kept with the shop's own list. Without one, saving them would
// publish an empty list in place of the starting prices.
export const needPage = (p) => { if (!p.exists) throw plain('This shop has not published its prices page yet. Tell the person to publish it once on the Prices page; after that this can be prepared here.'); };

const poundsOf = (n) => {
  const pence = Math.round(n * 100);
  if (pence < 50 || pence > 50000) throw plain('A price must be from £0.50 to £500.');
  return `£${pence % 100 ? (pence / 100).toFixed(2) : pence / 100}`;
};
export function checkPrice(p, input) {
  if (typeof input?.service !== 'string' || !Number.isFinite(input.new_price)) throw plain('Give the service’s name and the new price in pounds.');
  const to = poundsOf(input.new_price);
  const found = p.cats.flatMap((c) => (c.items ?? []).filter((i) => same(i.name, input.service) && (!input.category || same(c.name, input.category))).map((i) => ({ cat: String(c.name), item: i })));
  if (found.length !== 1) throw plain(found.length ? 'More than one service has that name. Give its category too.' : `There is no service with exactly that name. The names are: ${p.cats.flatMap((c) => (c.items ?? []).map((i) => i.name)).slice(0, 80).join(', ')}.`);
  const { cat, item } = found[0], from = String(item.price ?? '');
  if (!/^£\d+(\.\d\d)?$/.test(from)) throw plain(`That price is written as “${from}”, not a plain amount. Tell the person to change it on the Prices page.`);
  if (from === to) throw plain(`It is already ${to}, so there is nothing to change. Tell the person.`);
  return { action: 'price', list: p.list, biz: p.biz, cat, item: String(item.name), from, to };
}
export function checkHours(p, input, now) {
  const { date } = input ?? {}, today = londonDay(now);
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T12:00:00Z`)) || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date) throw plain('Give the date as YYYY-MM-DD.');
  if (date < today || date > addDays(today, 366)) throw plain(`The date must be from today (${today}) to a year ahead.`);
  const was = p.dates.find((o) => o?.date === date), from = was ? { date, open: String(was.open ?? ''), close: String(was.close ?? ''), closed: Boolean(was.closed) } : null;
  let to = null;
  if (input.remove === true) { if (!from) throw plain('That date has no special hours, so the usual hours already apply. Tell the person.'); }
  else if (input.closed === true) to = { date, open: '', close: '', closed: true };
  else if (TIME.test(input.open ?? '') && TIME.test(input.close ?? '') && input.open < input.close) to = { date, open: input.open, close: input.close, closed: false };
  else throw plain('Give closed as true, or an opening and a closing time as HH:MM with the opening time first, or remove as true.');
  if (hoursText(from) === hoursText(to) && Boolean(from) === Boolean(to)) throw plain(`That date is already ${hoursText(from)}, so there is nothing to change. Tell the person.`);
  if (!from && p.dates.length >= DATES_MAX) throw plain('This shop already has as many special dates as it can hold. Tell the person to remove old ones on the Prices page.');
  return { action: 'hours', date, from, to };
}
function checkService(p, input, names) {
  if (!Number.isFinite(input?.price)) throw plain('Give the price in pounds.');
  const name = one(names.restore(one(input.name))), note = one(names.restore(one(input.note)));
  if (name.length < 2 || name.length > NAME_MAX) throw plain(`The service’s name must be 2 to ${NAME_MAX} characters.`);
  if (/ \+ /.test(name)) throw plain('A service’s name cannot have “ + ” in it: that is how the till joins two services.');
  if (note.length > ITEM_NOTE_MAX) throw plain(`The note can be at most ${ITEM_NOTE_MAX} characters.`);
  if (redact(`${name}\n${note}`) !== `${name}\n${note}`) throw plain('A service cannot carry a phone number, email, card number or postcode.');
  const cat = p.cats.find((c) => same(c.name, input.category));
  if (!cat) throw plain(`There is no category with exactly that name. The categories are: ${p.cats.map((c) => c.name).slice(0, 40).join(', ')}. A new category is made on the Prices page.`);
  const there = p.cats.flatMap((c) => c.items ?? []).find((i) => same(i.name, name));
  if (there) throw plain(`A service with that name is already on the list at ${there.price}. Offer to prepare the new price instead.`);
  return { action: 'service', list: p.list, biz: p.biz, cat: String(cat.name), item: name, from: null, to: { price: poundsOf(input.price), note } };
}
const STATES = { working: 'working', break: 'on a break', off: 'off' };
const stateOf = (s) => (!s.on ? 'off' : s.brk ? 'break' : 'working');
function checkBarber(b, input, names) {
  if (!Object.hasOwn(STATES, input?.state ?? '')) throw plain('The state must be working, break or off.');
  const shown = (s) => s.name || `Barber ${s.chair}`, all = Object.entries(b.staff);
  const want = names.restore(one(input.barber)), found = all.filter(([, s]) => same(shown(s), want));
  if (found.length !== 1) throw plain(found.length ? 'Two barbers here have that name. Tell the person to change it on the queue desk.' : `There is no such barber here. They are: ${all.map(([, s]) => `${names.label(shown(s))} (${STATES[stateOf(s)]})`).join(', ') || 'none'}.`);
  const [id, s] = found[0], from = stateOf(s);
  if (from === input.state) throw plain(`They are already ${STATES[from]}, so there is nothing to change.`);
  if (input.state !== 'working' && Object.values(b.t).some((k) => k.s === 'chair' && k.b === id)) throw plain('They have a customer in the chair. That has to be finished on the queue desk first.');
  return { action: 'barber', b: id, name: shown(s), chair: s.chair, from, to: input.state };
}

// ---------- the list cards' tools ----------
const CARD = `It saves nothing: the person is shown one card with the values now and the new values, a tick box for each change, and an Apply button. Only the changes left ticked are saved, and only if they tap Apply. At most ${MOST_ROWS} changes.`;
const shopHere = { type: 'string', description: 'The shop’s id, from list_shops.' };
const list = (description, properties, required) => ({ type: 'array', description, items: { type: 'object', properties, required, additionalProperties: false } });
const tool = (name, description, properties) => ({ name, description, input_schema: { type: 'object', properties: { shop: shopHere, ...properties }, required: ['shop', ...Object.keys(properties)], additionalProperties: false } });
export const LIST_TOOLS = [
  tool('suggest_price_list', `Prepares new prices for several services on the shop’s published price list. For one service use suggest_price. ${CARD}`, {
    changes: list('One entry for each service.', { service: { type: 'string', description: 'The service’s name, exactly as in the price list.' }, category: { type: 'string', description: 'Its category. Only needed when two services share a name.' }, new_price: { type: 'number', description: 'The new price in pounds, for example 25 or 22.5.' } }, ['service', 'new_price']),
  }),
  tool('suggest_new_services', `Prepares new services for the shop’s published price list, each in a category that is already there. ${CARD}`, {
    services: list('One entry for each new service.', { category: { type: 'string', description: 'A category’s name, exactly as in the price list.' }, name: { type: 'string', description: 'The service’s name, as customers will read it.' }, price: { type: 'number', description: 'The price in pounds.' }, note: { type: 'string', description: 'A short note customers read under it. Leave out for none.' } }, ['category', 'name', 'price']),
  }),
  tool('suggest_special_dates', `Prepares special opening hours for several dates on the shop’s page (for example Christmas), or takes them away. For one date use suggest_special_hours. ${CARD}`, {
    dates: list('One entry for each date.', { date: { type: 'string', description: 'YYYY-MM-DD, today or later.' }, closed: { type: 'boolean', description: 'true if the shop is closed all that day.' }, open: { type: 'string', description: 'Opening time HH:MM (24 hour). Leave out when closed.' }, close: { type: 'string', description: 'Closing time HH:MM (24 hour). Leave out when closed.' }, remove: { type: 'boolean', description: 'true to take away that date’s special hours.' } }, ['date']),
  }),
  tool('suggest_barbers', `Prepares setting barbers as working, on a break or off on today’s queue, which the waiting times are worked out from. Off lasts until someone sets them as working again. It does not touch their login. ${CARD}`, {
    barbers: list('One entry for each barber.', { barber: { type: 'string', description: 'The barber’s label, exactly as given, for example “Barber A”.' }, state: { type: 'string', enum: Object.keys(STATES) } }, ['barber', 'state']),
  }),
];
export const isListTool = (name) => LIST_TOOLS.some((t) => t.name === name);

// Checks each change and returns one card, with the changes that could not be prepared and why.
export async function listCard(name, input, reach, names, now) {
  const { shop } = input, shopName = String(reach[shop].name ?? shop);
  const [want, of] = { suggest_price_list: [input.changes, 'price'], suggest_new_services: [input.services, 'service'], suggest_special_dates: [input.dates, 'hours'], suggest_barbers: [input.barbers, 'barber'] }[name];
  if (!Array.isArray(want) || !want.length) throw plain('Give at least one change.');
  if (want.length > MOST_ROWS) throw plain(`A card holds at most ${MOST_ROWS} changes. Prepare the first ${MOST_ROWS} and tell the person that the rest need a second card.`);
  let check;
  if (of === 'barber') {
    const b = cleanBoard((await ownerDb(reach[shop].biz).doc(`boards/${shop}`).get()).data());
    if (b.day !== londonDay(now)) throw plain('Today’s queue has not been opened at this shop. Tell the person to open today’s queue on the queue desk first.');
    check = (x) => checkBarber(b, x, names);
  } else {
    const p = await publishedBy(reach, shop);
    (of === 'hours' ? needPage : needList)(p);
    check = of === 'price' ? (x) => checkPrice(p, x) : of === 'hours'
      ? (x) => { const row = checkHours(p, x, now); if (!row.from) p.dates = [...p.dates, row.to]; return row; } // each new date uses up a place
      : (x) => {
        const row = checkService(p, x, names);
        // Added to our own copy, so the same name twice, or a list grown too long, is caught here.
        p.cats = p.cats.map((c) => (c.name === row.cat ? { ...c, items: [...(c.items ?? []), { name: row.item, ...row.to }] } : c));
        if (JSON.stringify(p.cats).length > LIST_BYTES) throw plain('The price list is full. Tell the person to take some services off on the Prices page first.');
        return row;
      };
  }
  const rows = [], leftOut = [], seen = new Set();
  for (const [i, x] of want.entries()) {
    try {
      const row = check(x), key = row.b ?? row.date ?? `${row.cat}/${row.item}`;
      if (seen.has(key)) throw plain('It was given twice: only the first is used.');
      seen.add(key);
      rows.push({ n: i + 1, ...row });
    } catch (e) { if (!e.plain) throw e; leftOut.push(`Change ${i + 1}: ${e.plain}`); }
  }
  if (!rows.length) throw plain(`Nothing was prepared. ${leftOut.join(' ')}`);
  return { card: { id: `list:${of}:${shop}`, card: cardId(), action: 'many', of, shop, shopName, rows }, leftOut };
}
const text = (v, of) => (of === 'hours' ? hoursText(v) : of === 'barber' ? STATES[v] : of === 'service' ? (v ? `${v.price}${v.note ? ` (${v.note})` : ''}` : 'not on the list') : v);
export const rowsText = (card, names) => card.rows.map((r) => ({ change: r.date ?? (r.name ? names.label(r.name) : r.item), value_now: text(r.from, card.of), new_value: text(r.to, card.of) }));
