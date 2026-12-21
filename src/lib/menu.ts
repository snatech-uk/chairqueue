// One place that turns the price list into HTML for each design.
// Used at build time (for SEO) and in the browser (to show prices edited in the admin page).
import { parseVisit, type VisitSettings } from './visit';
import { menu as builtIn, type Category } from '../data/site';
import { emulatorPorts, useEmulator } from './store';

export const STORE_KEY = 'hb-menu-v1';
// Each shop's own draft on this device, and the super admin's draft of the default template.
export const draftKey = (target: string) => `${STORE_KEY}:${target}`;
// What the price editor can work on: one shop's own list, or the default template that every
// new shop starts from.
export const TEMPLATE = '__template__';
// Hampton Barbers' list from before every shop had its own. Its own website (hamptonbarbers.uk)
// may still read it, so publishing Hampton's list also keeps this copy up to date.
export const LEGACY_SHOP = 'hampton-vale';

// The published price lists live in Firebase (Firestore). Reading them needs no sign-in and no SDK.
const PROJECT_ID = import.meta.env.PUBLIC_FB_PROJECT_ID as string | undefined;
const host = () => {
  try { if (typeof location !== 'undefined' && useEmulator()) return `http://127.0.0.1:${emulatorPorts().fs}`; } catch { /* not in a browser */ }
  return 'https://firestore.googleapis.com';
};
type Published = { menu: Category[]; visit: VisitSettings };
async function readDoc(path: string): Promise<Published | null> {
  if (!PROJECT_ID) return null;
  try {
    const r = await fetch(`${host()}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const fields = (await r.json())?.fields;
    const json = fields?.json?.stringValue;
    const cats = json ? JSON.parse(json) : null;
    return Array.isArray(cats) ? { menu: cats, visit: parseVisit(fields?.visit?.stringValue) } : null;
  } catch {
    return null;
  }
}
// The old single list (site/menu). Kept for the older Hampton designs that still read it.
export const fetchLive = () => readDoc('site/menu');
// The default template new shops start from: what the super admin published, else the built-in list.
export async function fetchTemplate(): Promise<{ menu: Category[]; published: boolean }> {
  const t = await readDoc('site/template');
  return t?.menu.length ? { menu: t.menu, published: true } : { menu: builtIn, published: false };
}
// Which business a shop belongs to, and whether that business uses one price list for all its shops.
async function readFields(path: string): Promise<Record<string, { stringValue?: string }> | null> {
  if (!PROJECT_ID) return null;
  try {
    const r = await fetch(`${host()}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`, { cache: 'no-store' });
    return r.ok ? ((await r.json())?.fields ?? {}) : null;
  } catch { return null; }
}
export async function priceSource(shop: string): Promise<{ biz: string; shared: boolean }> {
  const biz = (await readFields(`shops/${encodeURIComponent(shop)}`))?.biz?.stringValue || shop;
  const shared = (await readFields(`businesses/${encodeURIComponent(biz)}`))?.prices?.stringValue === 'shared';
  return { biz, shared };
}
// One shop's price list, special dates and notice. `from` says where the list came from:
// 'shop' (the shop's own list), 'business' (one list shared by all the business's shops),
// 'legacy' (Hampton's list from before), or 'template' (nothing published yet, so the default
// template). Special dates and the notice are always the shop's own.
export async function fetchShopMenu(shop: string): Promise<Published & { from: 'shop' | 'business' | 'legacy' | 'template'; biz: string; shared: boolean }> {
  const [own, src] = await Promise.all([readDoc(`menus/${encodeURIComponent(shop)}`), priceSource(shop)]);
  const visit = own?.visit ?? parseVisit();
  if (src.shared) {
    const all = await readDoc(`bizMenus/${encodeURIComponent(src.biz)}`);
    if (all?.menu.length) return { menu: all.menu, visit, from: 'business', ...src };
  }
  if (own) return { ...own, from: 'shop', ...src };
  if (shop === LEGACY_SHOP) {
    const old = await readDoc('site/menu');
    if (old?.menu.length) return { ...old, from: 'legacy', ...src };
  }
  return { menu: (await fetchTemplate()).menu, visit, from: 'template', ...src };
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function renderMenu(design: string, cats: Category[]): string {
  const live = (cats ?? []).filter((c) => c && Array.isArray(c.items) && c.items.length);
  if (design === 'heritage') {
    return live.map((c) => `<section class="mcat"><h3 class="mcat__h">${esc(c.name)}</h3><ul class="cols">${c.items.map((i) =>
      `<li><div class="row"><h4>${esc(i.name)}</h4><i></i><b>${esc(i.price)}</b></div>${i.note ? `<p>${esc(i.note)}</p>` : ''}</li>`).join('')}</ul></section>`).join('');
  }
  if (design === 'fresh') {
    const featuredNames = ['Gents Cut', 'Gents Skin Fade', 'Beard Shape Up', 'Children 6 to 15'];
    const featured = featuredNames.flatMap((name) => live.flatMap((group) => group.items).filter((item) => item.name === name).slice(0, 1));
    const cards = (items: Category['items']) => `<div class="cards">${items.map((i) =>
      `<article class="pc"><h4>${esc(i.name)}</h4><b>${esc(i.price)}</b>${i.note ? `<p>${esc(i.note)}</p>` : ''}</article>`).join('')}</div>`;
    const full = live.map((c) => `<section class="pgroup"><h3 class="pgroup__h">${esc(c.name)}</h3>${cards(c.items)}</section>`).join('');
    return featured.length
      ? `<section class="pgroup"><h3 class="pgroup__h">Popular services</h3>${cards(featured)}</section><details class="full-menu"><summary>See the full price list</summary><div>${full}</div></details>`
      : full;
  }
  if (design === 'street') {
    let n = 0;
    return live.map((c) => `<li class="cat">${esc(c.name)}</li>${c.items.map((i) =>
      `<li><span class="no">${String(++n).padStart(2, '0')}</span><div><h4>${esc(i.name)}</h4>${i.note ? `<p>${esc(i.note)}</p>` : ''}</div><b>${esc(i.price)}</b></li>`).join('')}`).join('');
  }
  // club
  return live.map((c) => `<div><h3>${esc(c.name)}</h3><ul>${c.items.map((i) =>
    `<li><span>${esc(i.name)}${i.note ? `<small>${esc(i.note)}</small>` : ''}</span><b>${esc(i.price)}</b></li>`).join('')}</ul></div>`).join('');
}
