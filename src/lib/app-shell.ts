// Runs on every page of the phone app (never on the website): the tab bar, links, door codes and
// alerts that open the app, the offline notice, and the staff screen lock.
import { APP, buzz, cq, isNative, openWeb, pathFor, platform, scanDoorCode, SITE, type Tab } from './native';
import { can, isStaff, navFor, remembered, type Access } from './access';
import { londonDay } from './board';
import { read, TICKET_KEY, write, type Mine } from './store';

const HEIGHT_KEY = 'cq-app-tabh';
const LOCK_KEY = 'cq-app-lock';       // this phone asks for Face ID or a fingerprint before staff screens open
const AWAY_KEY = 'cq-app-away';       // when the app was last left (ms)
const LOCK_AFTER = 60_000;            // coming back within a minute does not ask again
const html = document.documentElement;
const here = () => location.pathname.replace(/index\.html$/, '');
const go = (path: string) => { if (path && path !== here() + location.search + location.hash) location.href = path; };
const emu = () => (new URLSearchParams(location.search).has('emulator') ? `?emulator${location.search.includes('emulator=') ? `=${new URLSearchParams(location.search).get('emulator')}` : ''}` : '');

// ---------- the tab bar ----------
// Customers: shops, their ticket, the scanner, their account. Staff: their own tools first.
type AppTab = Tab & { href: string; match: (p: string, hash: string) => boolean };
const customerTabs = (): AppTab[] => [
  { id: 'shops', label: 'Shops', icon: 'shops', href: '/', match: (p) => p === '/' },
  { id: 'ticket', label: 'My ticket', icon: 'ticket', href: '/app/ticket/', match: (p) => p === '/app/ticket/' || (p.startsWith('/queue/') && holds(p)) },
  { id: 'scan', label: 'Scan', icon: 'scan', href: '', match: () => false },
  { id: 'loyalty', label: 'Loyalty', icon: 'loyalty', href: '/app/loyalty/', match: (p) => p === '/app/loyalty/' },
  { id: 'more', label: 'More', icon: 'more', href: '/app/more/', match: (p) => /^\/(app\/|account|help|privacy|signin|how-it-works)/.test(p) },
];
const holds = (p: string) => { const m = read<Mine>(TICKET_KEY); return Boolean(m && londonDay(m.at) === londonDay(Date.now()) && p === `/queue/${m.shop}/`); };
function staffTabs(x: Access): AppTab[] {
  const icon: Record<string, string> = { desk: 'queue', barber: 'chair', team: 'team', settings: 'settings', reports: 'takings', super: 'shops', prices: 'prices', agreement: 'agreement' };
  // A phone's tab bar holds five at most. The rest are listed under More.
  const order = x.kind === 'super' ? ['super', 'desk', 'reports', 'prices'] : can(x, 'chair') && !can(x, 'team') ? ['barber', 'desk', 'reports', 'settings'] : ['desk', 'reports', 'team', 'barber', 'settings'];
  const nav = navFor(x);
  const picked = order.map((id) => nav.find((n) => n.id === id)).filter((n) => n !== undefined).slice(0, 4);
  const path = (href: string) => href.split(/[?#]/)[0];
  const hashOf = (href: string) => href.split('#')[1] ?? '';
  return [
    ...picked.map((n): AppTab => ({ id: n.id, label: n.label, icon: icon[n.id] ?? 'more', href: n.href, match: (p, h) => p === path(n.href) && (n.id !== 'desk' || !/^#(team|settings)$/.test(h)) && (!hashOf(n.href) || h === `#${hashOf(n.href)}`) })),
    { id: 'more', label: 'More', icon: 'more', href: '/app/more/', match: (p) => /^\/(app|account|help|privacy|agreement|signin)/.test(p) },
  ];
}
let tabs: AppTab[] = [];
let shownTabs = '';
export async function drawTabs() {
  const who = remembered();
  const staff = Boolean(who && isStaff(who));
  // The shop TV and the door poster fill the screen; a tablet's staff screens have their own side menu.
  const none = /^\/(board|poster)\//.test(here()) || (staff && innerWidth >= 1100 && document.body.classList.contains('cq-shell'));
  const covered = Boolean(document.querySelector('dialog[open], .cq-lock'));
  tabs = staff ? staffTabs(who!) : customerTabs();
  const sel = tabs.find((t) => t.match(here(), location.hash))?.id ?? '';
  const key = none || covered ? 'none' : JSON.stringify([tabs.map((t) => t.id), sel]);
  if (key === shownTabs) return;
  shownTabs = key;
  html.classList.toggle('cq-tabs', !none);
  if (!isNative()) return drawTestTabs(key === 'none' ? [] : tabs, sel);
  try {
    if (key === 'none') { await cq.hideTabs(); return; }
    const { height } = await cq.setTabs({ tabs: tabs.map(({ id, label, icon }) => ({ id, label, icon })), selected: sel });
    html.style.setProperty('--cq-tabh', `${height}px`);
    write(HEIGHT_KEY, height);
  } catch { html.classList.remove('cq-tabs'); }
}
// In a computer's browser there is no phone to draw the bar: a plain one stands in, for tests.
function drawTestTabs(list: AppTab[], sel: string) {
  let bar = document.querySelector<HTMLElement>('.cq-testtabs');
  if (!bar) { bar = document.createElement('nav'); bar.className = 'cq-testtabs'; bar.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (b) press(b.dataset.tab!); }); document.body.append(bar); }
  bar.hidden = !list.length;
  bar.innerHTML = list.map((t) => `<button type="button" data-tab="${t.id}"${t.id === sel ? ' aria-current="page"' : ''}>${t.label}</button>`).join('');
}
async function press(id: string) {
  buzz();
  if (id === 'scan') { await scan(); shownTabs = ''; drawTabs(); return; }
  const t = tabs.find((x) => x.id === id);
  if (!t) return;
  if (t.match(here(), location.hash)) { scrollTo({ top: 0, behavior: 'smooth' }); if (id === 'more' && here() !== '/app/more/') go(t.href); return; }
  const [p, h] = t.href.split('#');
  if (h && p.split('?')[0] === here()) { location.hash = h; return; }
  if (!h && p.split('?')[0] === here()) { location.hash = '#queue'; return; }
  go(t.href.includes('emulator') ? t.href : `${t.href}${emu() && !t.href.includes('?') ? emu() : ''}`);
}

// ---------- the scanner ----------
export async function scan() {
  const r = await scanDoorCode();
  if (r === 'none') return;
  if (r === 'blocked') return notice('ChairQueue cannot use the camera. Allow it in your phone’s settings to scan the code on the shop door.', 'Open settings', () => cq.openSettings());
  if (r === 'other') { buzz('warning'); return notice('That code is not a ChairQueue code. Look for the one on the shop door or on the shop’s screen.'); }
  buzz('success');
  go(r.path);
}

// ---------- short notices ----------
export function notice(text: string, action = '', run?: () => void) {
  document.querySelector('.cq-note')?.remove();
  const n = document.createElement('div');
  n.className = 'cq-note';
  n.setAttribute('role', 'status');
  const p = document.createElement('p');
  p.textContent = text;
  n.append(p);
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action; b.addEventListener('click', () => { n.remove(); run?.(); }); n.append(b); }
  document.body.append(n);
  setTimeout(() => n.remove(), action ? 9000 : 5000);
}

// ---------- no internet ----------
async function watchNetwork() {
  const { Network } = await import('@capacitor/network');
  const show = (on: boolean) => {
    let bar = document.querySelector<HTMLElement>('.cq-offline');
    if (on) { if (bar) { bar.remove(); document.dispatchEvent(new Event('visibilitychange')); } return; }
    if (bar) return;
    bar = document.createElement('p');
    bar.className = 'cq-offline';
    bar.setAttribute('role', 'status');
    bar.textContent = 'No internet connection. You see the last update; it refreshes by itself when you are back online.';
    (document.querySelector('.cq-hd') ?? document.body.firstElementChild)!.after(bar);
  };
  show((await Network.getStatus()).connected);
  Network.addListener('networkStatusChange', (s) => show(s.connected));
}

// ---------- links ----------
// Pages inside the app stay in the app. Another website opens in the phone's own in-app browser,
// with a Done button; phone numbers, maps and email go to the phone.
function watchLinks() {
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (!a || e.defaultPrevented) return;
    const raw = a.getAttribute('href')!;
    if (raw.startsWith('#')) return;
    const u = new URL(raw, location.href);
    if (!/^https?:|^capacitor:/.test(u.protocol)) return;
    if (u.origin === location.origin) {
      // The shop TV, the door poster and the long films belong on a bigger screen: the website's copy.
      if (/^\/(board|poster|how-it-works|demo|embed)\//.test(u.pathname)) { e.preventDefault(); openWeb(`${SITE}${u.pathname}${u.search.replace(/[?&]emulator[^&]*/, '')}`); }
      else if (a.target === '_blank') { e.preventDefault(); go(u.pathname + u.search + u.hash); }
      return;
    }
    const inside = pathFor(u.href);
    if (inside) { e.preventDefault(); go(inside); return; }
    if (/(^|\.)google\.[a-z.]+$/.test(u.hostname) && u.pathname.startsWith('/maps')) return; // the maps app
    e.preventDefault();
    openWeb(u.href);
  });
}

// ---------- the staff screen lock ----------
export const lockOn = () => read(LOCK_KEY) === 1;
export async function setLock(on: boolean): Promise<boolean> {
  const r = await cq.unlock({ reason: on ? 'Confirm it is you to turn on the lock' : 'Confirm it is you to turn off the lock' }).catch(() => ({ ok: false }));
  if (r.ok) { write(LOCK_KEY, on ? 1 : null); write(AWAY_KEY, null); sessionStorage.setItem('cq-open', '1'); }
  return r.ok;
}
let locked = false;
async function lock() {
  const who = remembered();
  if (locked || !lockOn() || !who || !isStaff(who)) return;
  locked = true;
  const cover = document.createElement('div');
  cover.className = 'cq-lock';
  cover.innerHTML = '<img src="/brand/chairqueue-icon.svg" alt="" width="72" height="72" /><h1>ChairQueue is locked</h1><button type="button" class="cq-btn cq-btn--primary">Unlock</button><button type="button" class="cq-lock__out" data-hd-out>Sign out</button>';
  document.body.append(cover);
  drawTabs();
  const ask = async () => {
    const r = await cq.unlock({ reason: 'Unlock your shop’s screens' }).catch(() => ({ ok: false }));
    if (!r.ok) return;
    locked = false;
    sessionStorage.setItem('cq-open', '1');
    write(AWAY_KEY, null);
    cover.remove();
    drawTabs();
  };
  cover.querySelector('button')!.addEventListener('click', ask);
  ask();
}
const away = () => { const t = read<number>(AWAY_KEY); return Boolean(t && Date.now() - t > LOCK_AFTER); };

// ---------- starting ----------
export async function startAppShell() {
  if (!APP) return;
  html.classList.add('cq-app');
  html.dataset.phone = platform();
  const h = read<number>(HEIGHT_KEY);
  if (h) html.style.setProperty('--cq-tabh', `${h}px`);
  watchLinks();
  // First opened (or away a while) on a phone with the lock on: ask before anything shows.
  if (!sessionStorage.getItem('cq-open') || away()) await Promise.race([lock(), new Promise((r) => setTimeout(r, 50))]);
  if (!locked) sessionStorage.setItem('cq-open', '1');
  drawTabs();
  addEventListener('hashchange', drawTabs);
  addEventListener('resize', drawTabs);
  document.addEventListener('cq-access', () => drawTabs());
  document.addEventListener('cq-signedout', () => drawTabs());
  // A sheet over the page covers the tab bar too.
  new MutationObserver(() => drawTabs()).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  document.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-app-scan]')) scan(); });
  watchNetwork().catch(() => { /* no news about the network */ });
  if (!isNative()) return;
  const { App } = await import('@capacitor/app');
  const { SplashScreen } = await import('@capacitor/splash-screen');
  SplashScreen.hide().catch(() => { /* already hidden */ });
  cq.addListener('tab', (e) => press(e.id));
  // A door code scanned with the phone's own camera, a link, or a tapped alert.
  const openFrom = (raw: unknown) => { const p = typeof raw === 'string' ? pathFor(raw) : ''; if (p) go(p); };
  App.addListener('appUrlOpen', (e) => openFrom(e.url));
  cq.addListener('open', (e) => openFrom(e.url));
  if (!sessionStorage.getItem('cq-launched')) {
    sessionStorage.setItem('cq-launched', '1');
    App.getLaunchUrl().then((x) => { if (x?.url) openFrom(x.url); }).catch(() => { /* opened from its icon */ });
  }
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  FirebaseMessaging.addListener('notificationActionPerformed', (e) => openFrom((e.notification.data as { url?: string } | undefined)?.url));
  FirebaseMessaging.addListener('notificationReceived', () => { buzz('success'); document.dispatchEvent(new Event('cq-push')); });
  App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) { write(AWAY_KEY, Date.now()); return; }
    if (away()) lock(); else write(AWAY_KEY, null);
    document.dispatchEvent(new Event('cq-resume'));
  });
  App.addListener('backButton', ({ canGoBack }) => {
    const d = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (d) d.close(); else if (locked || here() === '/' || !canGoBack) App.minimizeApp(); else history.back();
  });
}
