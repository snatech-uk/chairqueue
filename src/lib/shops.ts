// Each shop's public details (name, address, phone, opening hours). They start from
// src/data/site.ts; the super admin can change them in the owner's panel, and they are then
// read from the database by every page. A copy is kept on the device so pages do not flicker.
import { shops as START, allShops } from '../data/site';
import { docsUrl, read, write } from './store';

// `offer` is the member discount on a customer's first visit to this shop, in percent (0 = none).
// `tryOn` says whether haircut try-on is switched on at this shop (0 = off, anything else = on);
// `tryCap` is the most pictures the shop can make in a month (0 = the usual limit).
// `askAi` and `reviews` switch on Ask AI and Google reviews for the shop owner (0 = off, the default);
// `askCap` is the most questions the shop can ask in a month (0 = the usual limit).
// `loyalty` is how many paid haircuts earn a free one on the shop's loyalty card (0 = no loyalty card).
// `status` is 'setup' (being onboarded), 'live' or 'paused'; `queue` is 1 while customers can
// join the queue from their phone (0 = walk-ins at the desk only). Both are the super admin's.
export type ShopStatus = 'setup' | 'live' | 'paused';
// `biz` is the business (shop owner's company) the shop belongs to, and the name of the database
// that holds everything about it.
export type ShopInfo = { name: string; place: string; phone: string; hours: string; directionsUrl: string; offer: number; tryOn: number; tryCap: number; askAi: number; askCap: number; reviews: number; loyalty: number; status: ShopStatus; queue: number; area: string; website: string; biz: string; geo?: [number, number] | null };
const KEY = 'hb-shops-v1';
const FIELDS = ['name', 'place', 'phone', 'hours', 'directionsUrl'] as const;
let saved: Record<string, Partial<ShopInfo>> = read<Record<string, Partial<ShopInfo>>>(KEY) ?? {};
// The businesses: each shop owner's company, with its name and whether all its shops share one
// price list ('shared') or each has its own ('shop').
export type Business = { name: string; prices: 'shop' | 'shared' };
const BIZ_KEY = 'cq-biz-v1';
let businesses: Record<string, Business> = read<Record<string, Business>>(BIZ_KEY) ?? {};
export const bizOf = (shop: string) => shopInfo(shop).biz;
export const business = (biz: string): Business & { id: string } => {
  const b = businesses[biz];
  const first = knownShopIds().find((id) => bizOf(id) === biz);
  return { id: biz, name: b?.name || (first ? shopInfo(first).name : biz), prices: b?.prices ?? 'shop' };
};
export const businessIds = () => [...new Set([...Object.keys(businesses), ...knownShopIds().map(bizOf)])];
export const shopsOfBiz = (biz: string) => knownShopIds().filter((id) => bizOf(id) === biz);
export const rememberBusiness = (id: string, b: Business) => { businesses = { ...businesses, [id]: b }; write(BIZ_KEY, businesses); document.dispatchEvent(new Event('hb-shops')); };
const pct = (x: unknown) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n > 0 && n <= 50 ? n : 0; };
const stampsOf = (x: unknown) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= 2 && n <= 20 ? n : 0; };
const statusOf = (x: unknown): ShopStatus => (x === 'setup' || x === 'paused' ? x : 'live');
// Where the shop is (latitude, longitude): lets a customer's phone check itself in on arrival, and
// the app list the nearest shops first.
const geoOf = (x: unknown): [number, number] | null => (Array.isArray(x) && x.length === 2 && x.every((n) => Number.isFinite(n)) && Math.abs(x[0]) <= 90 && Math.abs(x[1]) <= 180 && (x[0] || x[1]) ? [x[0], x[1]] : null);
const upTo = (x: unknown, max: number) => { const n = Math.round(Number(x)); return Number.isFinite(n) && n > 0 && n <= max ? n : 0; };

export function shopInfo(id: string): ShopInfo {
  const d = START.find((s) => s.id === id) ?? START[0];
  const o = saved[id] ?? {};
  const pick = (k: (typeof FIELDS)[number]) => (typeof o[k] === 'string' && (k !== 'name' || o[k]) ? o[k]! : d[k]);
  return {
    name: pick('name'), place: pick('place'), phone: pick('phone'), hours: pick('hours'), directionsUrl: pick('directionsUrl'), offer: pct(o.offer), tryOn: upTo(o.tryOn, 20), tryCap: upTo(o.tryCap, 5000), askAi: o.askAi ? 1 : 0, askCap: upTo(o.askCap, 5000), reviews: o.reviews ? 1 : 0, loyalty: stampsOf(o.loyalty),
    status: o.status ? statusOf(o.status) : (d.status ?? 'live'), queue: o.queue === 0 ? 0 : 1, area: typeof o.area === 'string' ? o.area : d.area, website: typeof o.website === 'string' ? o.website : '',
    biz: typeof o.biz === 'string' && o.biz ? o.biz : (d.id === id && d.biz) || id, geo: geoOf(o.geo) ?? (d.id === id ? d.geo : null),
  };
}
export const shopName = (id: string) => shopInfo(id).name;
const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
export const directionsHref = (i: ShopInfo) => i.directionsUrl || `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${i.name}, ${i.place}`)}`;

// Fills the page: data-s="shop:field" sets text, data-s-href="shop:tel|dir" sets a link,
// data-s-show="shop:field" hides the element while that detail is empty.
export function paintShops(root: ParentNode = document) {
  const value = (id: string, field: string): string => {
    const i = shopInfo(id);
    const words = i.name.split(' ');
    if (field === 'name1') return words[0];
    if (field === 'name2') return words.slice(1).join(' ');
    if (field === 'initials') return words.map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    if (field === 'offer') return i.offer ? String(i.offer) : '';
    if (field === 'tryOn') return i.tryOn ? String(i.tryOn) : '';
    if (field === 'loyalty') return i.loyalty ? String(i.loyalty) : '';
    if (field === 'loyaltyNext') return i.loyalty ? String(i.loyalty + 1) : '';
    return (i as unknown as Record<string, string>)[field] ?? '';
  };
  root.querySelectorAll<HTMLElement>('[data-s]').forEach((el) => { const [id, f] = el.dataset.s!.split(':'); const t = value(id, f); if (el.textContent !== t) el.textContent = t; });
  root.querySelectorAll<HTMLAnchorElement>('[data-s-href]').forEach((el) => { const [id, f] = el.dataset.sHref!.split(':'); const i = shopInfo(id); el.href = f === 'tel' ? telHref(i.phone) : directionsHref(i); });
  root.querySelectorAll<HTMLElement>('[data-s-show]').forEach((el) => { const [id, f] = el.dataset.sShow!.split(':'); el.hidden = !value(id, f); });
}

const dec = (v: Record<string, unknown>) => ('stringValue' in v ? String(v.stringValue) : '');
export async function loadShops(): Promise<boolean> {
  if (!docsUrl()) return false;
  try {
    const r = await fetch(`${docsUrl()}/shops?pageSize=300`, { cache: 'no-store' });
    if (!r.ok) return false;
    const next: Record<string, Partial<ShopInfo>> = {};
    for (const d of ((await r.json()).documents ?? []) as { name: string; fields?: Record<string, Record<string, unknown>> }[]) {
      const o: Partial<ShopInfo> = {};
      for (const k of FIELDS) if (d.fields?.[k]) o[k] = dec(d.fields[k]).slice(0, 300);
      if (d.fields?.offer) o.offer = pct((d.fields.offer as Record<string, unknown>).integerValue);
      if (d.fields?.tryOn) o.tryOn = upTo((d.fields.tryOn as Record<string, unknown>).integerValue, 20);
      if (d.fields?.loyalty) o.loyalty = stampsOf((d.fields.loyalty as Record<string, unknown>).integerValue);
      if (d.fields?.status) o.status = statusOf(dec(d.fields.status));
      if (d.fields?.queue) o.queue = Number((d.fields.queue as Record<string, unknown>).integerValue) === 0 ? 0 : 1;
      if (d.fields?.area) o.area = dec(d.fields.area).slice(0, 40);
      if (d.fields?.website) o.website = dec(d.fields.website).slice(0, 200);
      if (d.fields?.lat && d.fields?.lng) { const at = (k: string) => { const v = d.fields![k] as Record<string, unknown>; return Number(v.doubleValue ?? v.integerValue); }; o.geo = geoOf([at('lat'), at('lng')]); }
      if (d.fields?.biz) o.biz = dec(d.fields.biz).slice(0, 40);
      if (d.fields?.tryCap) o.tryCap = upTo((d.fields.tryCap as Record<string, unknown>).integerValue, 5000);
      for (const k of ['askAi', 'reviews'] as const) if (d.fields?.[k]) o[k] = upTo((d.fields[k] as Record<string, unknown>).integerValue, 1);
      if (d.fields?.askCap) o.askCap = upTo((d.fields.askCap as Record<string, unknown>).integerValue, 5000);
      next[d.name.split('/').pop()!] = o;
    }
    let names: Record<string, Business> = {};
    try {
      const rb = await fetch(`${docsUrl()}/businesses?pageSize=300`, { cache: 'no-store' });
      if (rb.ok) for (const d of ((await rb.json()).documents ?? []) as { name: string; fields?: Record<string, Record<string, unknown>> }[]) {
        names[d.name.split('/').pop()!] = { name: d.fields?.name ? dec(d.fields.name).slice(0, 60) : '', prices: d.fields?.prices && dec(d.fields.prices) === 'shared' ? 'shared' : 'shop' };
      }
    } catch { names = businesses; }
    const changed = JSON.stringify(next) !== JSON.stringify(saved) || JSON.stringify(names) !== JSON.stringify(businesses);
    saved = next;
    businesses = names;
    write(KEY, next);
    write(BIZ_KEY, names);
    if (changed) { paintShops(); document.dispatchEvent(new Event('hb-shops')); } // whoever asked, every part of the page hears of it
    return changed;
  } catch {
    return false;
  }
}
// Waits until it is known which owner a shop belongs to (a shop added since this copy of the site
// was built, opened on a device that has never seen it, has to be looked up first).
let looking: Promise<boolean> | null = null;
export async function shopReady(shop: string): Promise<void> {
  if (saved[shop]?.biz || START.some((s) => s.id === shop && s.biz)) return;
  await (looking ??= loadShops().finally(() => { looking = null; }));
}
// Called once on every page: paint from the device's copy, then again if the database differs.
export function startShops() {
  paintShops();
  loadShops();
}
// After the super admin saves a change on this device.
export function rememberShop(id: string, info: ShopInfo) {
  saved = { ...saved, [id]: info };
  write(KEY, saved);
  paintShops();
  document.dispatchEvent(new Event('hb-shops'));
}
// Every shop the database knows about (including ones the super admin added after this copy
// of the site was built), in the order they were saved, plus the ones built into the site.
const ON_HOLD = allShops.filter((s) => s.onHold).map((s) => s.id);
export const knownShopIds = (): string[] => [...new Set([...START.map((s) => s.id), ...Object.keys(saved)])].filter((id) => !ON_HOLD.includes(id));

// A staff screen's own list of shops, kept in step with the live list: the shops built into the page
// come first, and one added since joins the list as soon as this device hears of it. `added` runs then.
export function followShops(list: { id: string; name: string }[], added: () => void) {
  const more = () => knownShopIds().filter((id) => !list.some((s) => s.id === id)).map((id) => list.push({ id, name: shopName(id) })).length > 0;
  more();
  document.addEventListener('hb-shops', () => { if (more()) added(); });
}
// The shop a link asks for (?shop=), looked up in the live list when this page does not know it.
// Null when there is no such shop: the page then says so and never opens another shop instead.
export async function askedShop(): Promise<string | null> {
  const id = new URLSearchParams(location.search).get('shop') ?? '';
  if (!id || knownShopIds().includes(id)) return id;
  await shopReady(id);
  return knownShopIds().includes(id) ? id : null;
}
export function shopNotFound(main: HTMLElement) {
  const box = document.createElement('section');
  box.className = 'cq-guard';
  box.dataset.shopMissing = '';
  box.setAttribute('role', 'alert');
  box.innerHTML = '<div class="cq-guard__card"><h1>Shop not found</h1><p>ChairQueue could not find the shop this link is for. Check the link and your internet connection, then try again.</p><div class="cq-guard__acts"><button type="button" class="cq-btn cq-btn--primary">Try again</button></div></div>';
  box.querySelector('button')!.addEventListener('click', () => location.reload());
  main.prepend(box);
  document.body.classList.add('cq-noshop');
}

// The shops a staff login works at: its own shop, or every shop of its business when it is the
// shop owner, a co-admin, or was given all branches.
export const shopsFor = (s: { shop: string; role: string; all?: boolean }): string[] => {
  const whole = s.role === 'admin' || s.role === 'coadmin' || s.all === true;
  if (!whole) return [s.shop];
  const biz = bizOf(s.shop);
  return [...new Set([s.shop, ...shopsOfBiz(biz)])];
};
