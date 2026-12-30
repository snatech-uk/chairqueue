// Who is signed in, what they are to ChairQueue, which screens they may open and where their
// "home" is. One place, used by the site header on every page, the sign-in page and the page
// guards, so every screen agrees about roles.
//
//   customer      anyone with an account who is not staff: My account, queues, loyalty card
//   barber        their own chair on the barber panel
//   desk          the queue desk (queue + settings)
//   staff         a custom login: exactly the permissions the shop chose
//   coadmin       everything at their shop, but cannot touch the shop owner
//   owner         the shop owner (made by the super admin after the partner agreement)
//   super         the super admin (SNA Tech): every shop
import type { Perm, StaffInfo } from './cloud';
import { APP } from './app';
import { bizOf, business, knownShopIds, shopInfo, shopName, shopsFor, shopsOfBiz } from './shops';

export type Kind = 'guest' | 'customer' | 'barber' | 'desk' | 'staff' | 'coadmin' | 'owner' | 'super';
export type Access = {
  kind: Kind;
  uid: string;
  email: string;
  name: string;
  shop: string;        // the staff login's shop ('' for customers and the super admin)
  perms: Perm[];       // what a staff login may do at its shop (all of them for the super admin)
  b: string;           // a barber's profile at the shop, if any
  all?: boolean;       // works at every shop of its business (shop owner, co-admins, or given all branches)
};
export const GUEST: Access = { kind: 'guest', uid: '', email: '', name: '', shop: '', perms: [], b: '' };
const ALL: Perm[] = ['queue', 'chair', 'reports', 'team', 'settings', 'prices'];

export const ROLE_LABEL: Record<Kind, string> = {
  guest: 'Signed out', customer: 'Customer', barber: 'Barber', desk: 'Front desk', staff: 'Staff',
  coadmin: 'Co-admin', owner: 'Shop owner', super: 'Super admin',
};
export const PERM_LABEL: Record<Perm, [string, string]> = {
  queue: ['Queue desk', 'Run the queue: walk-ins, calling customers, payments, stop and reopen'],
  chair: ['Own chair', 'The barber panel for their own chair (pick which barber they are)'],
  reports: ['Takings and reports', 'Money: takings, sales, barbers’ percentages'],
  team: ['Team', 'Add, change and remove barbers and staff logins'],
  settings: ['Queue settings', 'Minutes per cut, how busy we look, the message to customers'],
  prices: ['Prices', 'The shop’s own price list: categories, services and prices, special dates and the shop notice'],
};

const base = () => (import.meta.env.BASE_URL ?? '/').replace(/\/$/, '');
const emu = () => (typeof location !== 'undefined' && new URLSearchParams(location.search).has('emulator') ? '?emulator' : '');
export const url = (path: string) => `${base()}${path}${emu()}`;

export function accessOf(a: { uid: string; email: string; name: string } | null, who: { role: string; staff: StaffInfo | null } | null, customerName = ''): Access {
  if (!a) return GUEST;
  const nm = (x: string) => x.trim() || a.email.split('@')[0];
  if (who?.role === 'owner') return { kind: 'super', uid: a.uid, email: a.email, name: nm(a.name), shop: '', perms: [...ALL], b: '' };
  if (who?.role === 'staff' && who.staff) {
    const s = who.staff;
    const kind: Kind = s.role === 'admin' ? 'owner' : s.role;
    return { kind, uid: a.uid, email: a.email, name: nm(s.name || a.name), shop: s.shop, perms: s.perms, b: s.b, all: s.role === 'admin' || s.role === 'coadmin' || s.all === true };
  }
  return { kind: 'customer', uid: a.uid, email: a.email, name: nm(customerName || a.name), shop: '', perms: [], b: '' };
}

export const isStaff = (x: Access) => x.kind !== 'guest' && x.kind !== 'customer';
export const can = (x: Access, p: Perm) => x.perms.includes(p);
// A login with every shop of its business is shown with the business's name once it has more than one shop.
const placeOf = (x: Access) => (x.all && shopsOfBiz(bizOf(x.shop)).length > 1 ? business(bizOf(x.shop)).name : shopName(x.shop));
export const roleLine = (x: Access) => x.kind === 'super' ? 'Super admin · every shop' : isStaff(x) ? `${ROLE_LABEL[x.kind]} · ${placeOf(x)}` : ROLE_LABEL[x.kind];

// Ask AI and Google reviews: the shops where the super admin has switched the feature on and this
// person may use it. The shop owner has them at their own shops; no other staff login does.
export type Extra = 'askAi' | 'reviews';
export const shopsWith = (x: Access, f: Extra): string[] =>
  (x.kind === 'super' ? knownShopIds() : x.kind === 'owner' ? shopsFor({ shop: x.shop, role: 'admin' }) : []).filter((id) => shopInfo(id)[f] === 1 && shopInfo(id).status !== 'paused');

export type Link = { id: string; href: string; label: string };
// The main navigation for this person, in the order they use it.
export function navFor(x: Access): Link[] {
  const withShop = (path: string) => (x.shop ? `${base()}${path}?shop=${encodeURIComponent(x.shop)}${emu() ? '&emulator' : ''}` : url(path));
  if (x.kind === 'super') return [
    { id: 'super', href: url('/super/'), label: 'Shops' },
    { id: 'desk', href: url('/admin/live/'), label: 'Queue' },
    { id: 'reports', href: url('/admin/reports/'), label: 'Takings' },
    { id: 'agreement', href: url('/agreement/'), label: 'Agreements' },
    { id: 'prices', href: url('/admin/'), label: 'Prices' },
    // The super admin always has Ask AI, about every shop; reviews once a shop has them.
    { id: 'ask', href: url('/admin/ask/'), label: 'Ask AI' },
    ...(shopsWith(x, 'reviews').length ? [{ id: 'reviews', href: url('/admin/reviews/'), label: 'Reviews' }] : []),
    { id: 'viewas', href: `${url('/super/')}#view-as`, label: 'View as' },
  ];
  if (isStaff(x)) {
    const out: Link[] = [];
    if (can(x, 'queue')) out.push({ id: 'desk', href: withShop('/admin/live/'), label: 'Queue' });
    if (can(x, 'chair')) out.push({ id: 'barber', href: withShop('/barber/'), label: 'My chair' });
    if (can(x, 'team')) out.push({ id: 'team', href: `${withShop('/admin/live/')}#team`, label: 'Team' });
    if (can(x, 'settings')) out.push({ id: 'settings', href: `${withShop('/admin/live/')}#settings`, label: 'Settings' });
    if (can(x, 'prices')) out.push({ id: 'prices', href: withShop('/admin/'), label: 'Prices' });
    if (can(x, 'reports')) out.push({ id: 'reports', href: withShop('/admin/reports/'), label: 'Takings' });
    if (shopsWith(x, 'askAi').length) out.push({ id: 'ask', href: withShop('/admin/ask/'), label: 'Ask AI' });
    if (shopsWith(x, 'reviews').length) out.push({ id: 'reviews', href: withShop('/admin/reviews/'), label: 'Reviews' });
    if (x.kind === 'owner') out.push({ id: 'agreement', href: url('/agreement/'), label: 'Agreement' });
    out.push({ id: 'tv', href: url(`/board/${encodeURIComponent(x.shop)}/`), label: 'Shop TV' });
    return out;
  }
  return [
    ...(x.kind === 'guest' && !APP ? [{ id: 'shops', href: url('/barber-queue-system/'), label: 'For barber shops' }] : []),
    { id: 'home', href: url(APP ? '/' : '/find-a-barber/'), label: 'Find a barber' },
    { id: 'how', href: url('/how-it-works/'), label: 'How it works' },
    { id: 'help', href: url('/help/'), label: 'Help' },
  ];
}

// Where someone lands after signing in, or when a page is not for them.
export function homeOf(x: Access): Link {
  if (x.kind === 'guest') return { id: 'signin', href: url('/signin/'), label: 'Sign in' };
  if (x.kind === 'customer') return { id: 'account', href: url('/account/'), label: 'My account' };
  if (x.kind === 'super') return { id: 'super', href: url('/super/'), label: 'Super admin' };
  const n = navFor(x).filter((l) => l.id !== 'tv' && l.id !== 'agreement' && l.id !== 'settings' && l.id !== 'team' && l.id !== 'prices' && l.id !== 'ask' && l.id !== 'reviews');
  return n[0] ?? { id: 'account', href: url('/account/'), label: 'My account' };
}

// What each page needs. A page names one of these (Base's `need`); the header checks it.
export type Need = 'super' | 'staff' | 'owner' | 'desk' | `perm:${Perm}` | 'any';
export function allowed(x: Access, need: Need): boolean {
  if (need === 'any') return x.kind !== 'guest';
  if (need === 'super') return x.kind === 'super';
  if (need === 'staff') return isStaff(x);
  if (need === 'owner') return x.kind === 'owner' || x.kind === 'super';
  if (need === 'desk') return can(x, 'queue') || can(x, 'team') || can(x, 'settings');
  return can(x, need.slice(5) as Perm);
}
export const NEED_TEXT: Record<string, string> = {
  super: 'the super admin (SNA Tech)',
  staff: 'shop staff',
  owner: 'shop owners',
  desk: 'staff who run the queue desk or manage the team',
  'perm:queue': 'staff who run the queue desk',
  'perm:chair': 'barbers',
  'perm:reports': 'people who can see the shop’s takings',
  'perm:team': 'people who manage the shop’s team',
  'perm:settings': 'people who change the queue settings',
  'perm:prices': 'people who manage the shop’s prices',
  any: 'signed-in people',
};

// A safe "next" address after signing in: only a path on this site, never another website.
export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '';
  try { const u = new URL(raw, location.origin); return u.origin === location.origin ? u.pathname + u.search + u.hash : ''; } catch { return ''; }
}

// A note of who is signed in on this device, so the header can show it at once on every page
// (before the sign-in code has loaded). It holds what the header shows and nothing more.
const KEY = 'cq-who-v2';
export function remembered(): Access | null {
  try { const x = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return x && typeof x.kind === 'string' && x.kind !== 'guest' ? { ...GUEST, ...x } : null; } catch { return null; }
}
export function remember(x: Access) {
  try { if (x.kind === 'guest') localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(x)); } catch { /* private mode */ }
}
