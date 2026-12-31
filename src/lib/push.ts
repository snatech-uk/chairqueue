// ChairQueue as an app on the phone: adding it to the home screen, and turn alerts (messages
// about the customer's place in the queue that arrive even while the phone is locked).
// The messages themselves are sent by the server (functions/turn-alerts.js) and shown by
// the service worker (public/sw.js).
import { APP } from './app';
import { londonDay } from './board';
import { read, write } from './store';
import { cleanLead, LEAD_DEFAULT, tripOf, type Trip } from './alerts';
import type { By, Travel } from './travel';

// The public half of the key the server signs alerts with (the private half is a server secret).
export const VAPID_PUBLIC = 'BBH2f6ZZcayjKr1N15yGt3pTbzWcrS54lFFFHFs0-t9gwV717dmkzeRTus8nodybwenOmr-5Ujz7AqlfVLxVpbs';
const ALERTS_KEY = 'hb-alerts-v1'; // the ticket this phone has turned alerts on for
// In the phone app, alerts come through the phone itself rather than a browser. Whether the person
// allows them is asked of the phone once, then kept here so pages can read it straight away.
let phone: import('./native').PushState = 'ask';
const lookAtPhone = () => import('./native').then(async (n) => { if (!n.isNative()) return; phone = await n.pushState(); changed(); }).catch(() => { /* stays 'ask' */ });
const LEAD_KEY = 'hb-alert-lead-v1'; // how many minutes before their turn this customer wants the first alert
const base = import.meta.env.BASE_URL.replace(/\/$/, '');

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let installEvent: InstallEvent | null = null;
const changed = () => dispatchEvent(new Event('cq-app'));

// Runs on every page: registers the service worker, and keeps the browser's own "install
// this app" offer (Android) so the page can show it on a button at the right moment.
export function startApp() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => { /* not available here */ });
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e as InstallEvent; changed(); });
  addEventListener('appinstalled', () => { installEvent = null; changed(); });
}
export const canInstall = () => Boolean(installEvent);
export async function install(): Promise<boolean> {
  if (!installEvent) return false;
  const e = installEvent;
  installEvent = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  changed();
  return outcome === 'accepted';
}
// Opened from the home screen, as an app (not in a browser tab).
export const isApp = () => APP || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const isIPhone = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// 'yes': this phone can get turn alerts. 'add-first': an iPhone that can, once ChairQueue is
// on its home screen (Apple only allows alerts from there). 'no': this browser cannot.
export type AlertSupport = 'yes' | 'add-first' | 'no';
export function alertSupport(): AlertSupport {
  if (APP) return 'yes';
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'yes';
  return isIPhone() && !isApp() ? 'add-first' : 'no';
}
export const alertsBlocked = () => APP ? phone === 'denied' : 'Notification' in window && Notification.permission === 'denied';
export function alertsOn(shop: string, id: string): boolean {
  const x = read<{ shop: string; id: string; day: string }>(ALERTS_KEY);
  const mine = Boolean(x && x.shop === shop && x.id === id && x.day === londonDay(Date.now()));
  return mine && (APP ? phone === 'granted' : 'Notification' in window && Notification.permission === 'granted');
}

const keyBytes = (b64url: string) => {
  const s = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

// How early the first alert comes, in minutes (1 to 180). The customer's own choice, kept on
// this phone for next time; changing it while alerts are on tells the server straight away.
export const alertLead = (): number => cleanLead(read<number>(LEAD_KEY) ?? LEAD_DEFAULT);
export async function setAlertLead(shop: string, id: string, mins: number): Promise<number> {
  const lead = cleanLead(mins);
  write(LEAD_KEY, lead);
  if (alertsOn(shop, id)) { const cloud = await import('./cloud'); await cloud.setAlertLead(shop, lead); }
  return lead;
}

// The customer's journey to the shop, for today's ticket: how long by car and on foot, and which
// they picked. Kept on this phone until the ticket closes. Where they were is not kept anywhere.
const TRIP_KEY = 'cq-trip-v1';
export type MyTrip = Travel & { shop: string; day: string; by: By; at: number };
export function myTrip(shop: string): MyTrip | null {
  const t = read<MyTrip>(TRIP_KEY);
  return t && t.shop === shop && t.day === londonDay(Date.now()) && t.car && t.walk ? t : null;
}
export const tripNow = (shop: string): Trip | null => { const t = myTrip(shop); return t ? tripOf({ by: t.by, car: t.car.mins, foot: t.walk.mins, far: Math.max(50, Math.round((t.car.m || t.walk.m) / 50) * 50) }) : null; };
export const forgetTrip = () => write(TRIP_KEY, null);
export async function setTrip(shop: string, id: string, t: Travel, by: By): Promise<void> {
  write(TRIP_KEY, { ...t, shop, by, day: londonDay(Date.now()), at: Date.now() });
  if (alertsOn(shop, id)) { const cloud = await import('./cloud'); await cloud.setAlertTrip(shop, tripNow(shop)); }
}
const tripPart = (shop: string) => { const t = tripNow(shop); return t ? { by: t.by, car: t.car, foot: t.foot, far: t.far } : {}; };

// Asks the phone for permission, then gives the shop's queue this phone's alert address.
export async function turnOnAlerts(shop: string, id: string, shopName: string): Promise<'on' | 'blocked' | 'failed'> {
  if (alertSupport() !== 'yes') return 'failed';
  if (APP) {
    try {
      const n = await import('./native');
      const fcm = await n.pushToken();
      phone = await n.pushState();
      if (!fcm) return 'blocked';
      const now = Date.now();
      const { saveAlert } = await import('./cloud');
      await saveAlert(shop, { fcm, ...(n.platform() === 'android' ? { card: true as const } : {}), ...tripPart(shop), day: londonDay(now), at: now, name: shopName.slice(0, 60), page: location.pathname.slice(0, 160), lead: alertLead() });
      write(ALERTS_KEY, { shop, id, day: londonDay(now) });
      return 'on';
    } catch { return 'failed'; }
  }
  if (await Notification.requestPermission() !== 'granted') return 'blocked';
  try {
    const reg = await within(navigator.serviceWorker.ready, 8000);
    if (!reg) return 'failed';
    const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) });
    const j = sub.toJSON();
    if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return 'failed';
    const now = Date.now();
    const { saveAlert } = await import('./cloud');
    await saveAlert(shop, { ...tripPart(shop), endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, day: londonDay(now), at: now, name: shopName.slice(0, 60), page: location.pathname.slice(0, 160), lead: alertLead() });
    write(ALERTS_KEY, { shop, id, day: londonDay(now) });
    return 'on';
  } catch {
    return 'failed';
  }
}
// Alerts belong to one ticket: the server forgets this phone when the ticket ends. The number they
// were turned on for is kept, so the same customer's next ticket that day registers the phone again.
export const alertTicket = (): number | undefined => read<{ n?: number }>(ALERTS_KEY)?.n;
export const noteAlertTicket = (n: number): void => { const x = read<object>(ALERTS_KEY); if (x) write(ALERTS_KEY, { ...x, n }); };
export async function turnOffAlerts(shop: string): Promise<void> {
  write(ALERTS_KEY, null);
  const { dropAlert } = await import('./cloud');
  await dropAlert(shop);
}
// Shows a message from the open page itself, in the same place as the server's alerts, so
// the two never pile up: a newer one replaces the older.
export async function showHere(title: string, body: string): Promise<void> {
  if (APP) return; // the page is open: the ticket itself says it, and the server's alert arrives on its own
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = 'serviceWorker' in navigator ? await within(navigator.serviceWorker.getRegistration(`${base}/`), 1500) : null;
    if (reg) { await reg.showNotification(title, { body, tag: 'cq-turn', icon: `${base}/icon-192.png` }); return; }
    new Notification(title, { body, tag: 'cq-turn' });
  } catch { /* not supported */ }
}
if (APP) { lookAtPhone(); document.addEventListener('cq-resume', lookAtPhone); }
