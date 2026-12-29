// ChairQueue for a shop's own website. The website adds one line:
//
//   <script src="https://chairqueue.com/embed/chairqueue.js" data-shop="hampton-vale" defer></script>
//
// and marks where things go:
//
//   <div data-cq="prices"></div>    the shop's price list (or its business's shared list)
//   <div data-cq="dates"></div>     special opening dates coming up (bank holidays, closures)
//   <p data-cq="notice"></p>        the shop's notice
//   <div data-cq="wait"></div>      the live wait, with a link to join the queue
//   <span data-cq="name"></span>    also: phone, address, hours, area, business
//   <a data-cq="join">Join the queue</a>   gets the link to the shop's queue page
//
// Everything is read from ChairQueue's published, read-only data for that shop, and refreshed
// every minute, so whatever is published in ChairQueue shows here within a minute, with no
// rebuild of the website. The website never writes anything. A website built its own way can
// call `ChairQueue.load('<shop>')` and get the same data as plain JSON.
//
// This file is built into public/embed/chairqueue.js by scripts/build-embed.mjs.
import { boardView, cleanBoard, londonDay, openToday } from '../lib/board';

type Item = { name: string; price: string; note?: string };
type Category = { name: string; items: Item[] };
type Override = { date: string; open: string; close: string; closed: boolean };
export type Feed = {
  shop: string; name: string; area: string; address: string; phone: string; hours: string;
  business: { id: string; name: string; sharedPrices: boolean };
  prices: Category[]; notice: string; dates: Override[];
  wait: { open: boolean; label: string; headline: string; unit: string; waiting: number; online: boolean } | null;
  queueUrl: string; updatedAt: number;
};

const me = document.currentScript as HTMLScriptElement | null;
const ORIGIN = (() => { try { return new URL(me?.src ?? location.href).origin; } catch { return 'https://chairqueue.com'; } })();
const PROJECT = me?.dataset.project || 'chairqueue';
// Local testing only: data-emulator="8080" reads the Firestore emulator instead of the real database.
const HOST = me?.dataset.emulator ? `http://127.0.0.1:${me.dataset.emulator}` : 'https://firestore.googleapis.com';
const QUEUE_BASE = me?.dataset.site || ORIGIN;

type Val = { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean; nullValue?: null; mapValue?: { fields?: Record<string, Val> }; arrayValue?: { values?: Val[] } };
const dec = (v: Val): unknown => v.stringValue !== undefined ? v.stringValue : v.integerValue !== undefined ? Number(v.integerValue) : v.doubleValue !== undefined ? v.doubleValue
  : v.booleanValue !== undefined ? v.booleanValue : v.mapValue ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)])) : v.arrayValue ? (v.arrayValue.values ?? []).map(dec) : null;
// ChairQueue's list of shops is in its main database; everything about a shop is in its owner's own
// database, named after the business.
async function read(path: string, biz = '(default)'): Promise<Record<string, unknown> | null> {
  try {
    const r = await fetch(`${HOST}/v1/projects/${PROJECT}/databases/${biz}/documents/${path}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return dec({ mapValue: { fields: j.fields ?? {} } }) as Record<string, unknown>;
  } catch { return null; }
}
const list = (json: unknown): Category[] => { try { const x = JSON.parse(String(json ?? '')); return Array.isArray(x) ? x.filter((c) => c && Array.isArray(c.items) && c.items.length) : []; } catch { return []; } };
const visitOf = (json: unknown): { notice: string; overrides: Override[] } => { try { const x = JSON.parse(String(json ?? '')); return { notice: typeof x?.notice === 'string' ? x.notice : '', overrides: Array.isArray(x?.overrides) ? x.overrides : [] }; } catch { return { notice: '', overrides: [] }; } };

// Everything the shop has published, as plain data.
async function load(shop: string): Promise<Feed> {
  const id = encodeURIComponent(shop);
  const info = await read(`shops/${id}`);
  const bizId = encodeURIComponent(String(info?.biz ?? shop));
  const [own, board, biz] = await Promise.all([read(`menus/${id}`, bizId), read(`boards/${id}`, bizId), read(`businesses/${bizId}`, bizId)]);
  const shared = biz?.prices === 'shared';
  let prices = shared ? list((await read(`bizMenus/${bizId}`, bizId))?.json) : [];
  if (!prices.length) prices = list(own?.json);
  if (!prices.length) prices = list((await read('site/template'))?.json);
  const visit = visitOf(own?.visit);
  const today = londonDay(Date.now());
  let wait: Feed['wait'] = info ? { open: false, label: 'Not opened today', headline: '', unit: '', waiting: 0, online: false } : null;
  if (board) {
    const now = Date.now();
    const b = cleanBoard(board);
    const open = b.day === today;
    const v = boardView(open ? b : { ...openToday(null, now), staff: {} }, now);
    wait = { open, label: open ? v.label : 'Not opened today', headline: open ? String(v.headline) : '', unit: open ? String(v.unit ?? '') : '', waiting: open ? v.inShop + v.onWay : 0, online: open && b.online && Number(info?.queue ?? 1) !== 0 };
  }
  return {
    shop, name: String(info?.name ?? ''), area: String(info?.area ?? ''), address: String(info?.place ?? ''), phone: String(info?.phone ?? ''), hours: String(info?.hours ?? ''),
    business: { id: bizId, name: String(biz?.name ?? info?.name ?? ''), sharedPrices: shared },
    prices, notice: visit.notice, dates: visit.overrides.filter((o) => o && o.date >= today).sort((a, b) => a.date.localeCompare(b.date)),
    wait, queueUrl: `${QUEUE_BASE}/queue/${id}/`, updatedAt: Date.now(),
  };
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmt = (t: string) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}${m ? ':' + String(m).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`; };
const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

function paint(root: ParentNode, f: Feed) {
  const set = (el: HTMLElement, html: string) => { if (el.dataset.cqHtml !== html) { el.innerHTML = html; el.dataset.cqHtml = html; } };
  root.querySelectorAll<HTMLElement>('[data-cq]').forEach((el) => {
    // An element belongs to the shop named by its nearest data-cq-shop, otherwise to the script's shop.
    if ((el.closest<HTMLElement>('[data-cq-shop]')?.dataset.cqShop ?? me?.dataset.shop) !== f.shop) return;
    const what = el.dataset.cq;
    if (what === 'prices') set(el, f.prices.map((c) => `<section class="cq-cat"><h3>${esc(c.name)}</h3><ul>${c.items.map((i) => `<li><span class="cq-svc">${esc(i.name)}${i.note ? `<small>${esc(i.note)}</small>` : ''}</span><b class="cq-price">${esc(i.price)}</b></li>`).join('')}</ul></section>`).join(''));
    else if (what === 'dates') { set(el, f.dates.length ? `<ul>${f.dates.slice(0, 6).map((o) => `<li><b>${esc(dayName(o.date))}</b> ${o.closed ? 'Closed' : `${esc(fmt(o.open))} to ${esc(fmt(o.close))}`}</li>`).join('')}</ul>` : ''); el.hidden = !f.dates.length; }
    else if (what === 'notice') { el.textContent = f.notice; el.hidden = !f.notice; }
    else if (what === 'wait') set(el, !f.wait ? '' : `<p class="cq-wait"><span class="cq-wait__label">${esc(f.wait.label)}</span>${f.wait.headline ? ` <b>${esc(f.wait.headline)}${f.wait.unit ? ` ${esc(f.wait.unit)}` : ''}</b>` : ''}</p>${f.wait.online ? `<a class="cq-join" href="${esc(f.queueUrl)}?join">Join the queue</a>` : ''}`);
    else if (what === 'join') (el as HTMLAnchorElement).href = `${f.queueUrl}?join`;
    else if (what === 'business') el.textContent = f.business.name;
    else if (what === 'address') el.textContent = f.address;
    else if (what && ['name', 'phone', 'hours', 'area'].includes(what)) el.textContent = String(f[what as 'name']);
  });
}

async function start() {
  // Each element may name its own shop (data-cq-shop); otherwise the script's data-shop is used.
  const shops = new Set<string>([...document.querySelectorAll<HTMLElement>('[data-cq-shop]')].map((e) => e.dataset.cqShop!).concat(me?.dataset.shop ? [me.dataset.shop] : []));
  const run = async () => {
    for (const shop of shops) {
      const f = await load(shop);
      paint(document, f);
      document.dispatchEvent(new CustomEvent('chairqueue:update', { detail: f }));
    }
  };
  await run();
  setInterval(run, 60_000);
}

(window as unknown as { ChairQueue: { load: typeof load } }).ChairQueue = { load };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
