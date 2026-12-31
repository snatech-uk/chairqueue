// What a page may ask the phone to do, in the app only. Pages load this behind `if (APP)` (see
// app.ts), so none of it reaches the website.
import { registerPlugin, Capacitor, type PluginListenerHandle } from '@capacitor/core';

export { APP, SITE, siteOrigin } from './app';
import { APP, SITE } from './app';
import type { LiveState } from './alerts';

export type Tab = { id: string; label: string; icon: string };
// ChairQueue's own native code: ios/App/App/CQNativePlugin.swift and
// android/app/src/main/java/com/chairqueue/app/CQNativePlugin.java.
type CQNative = {
  // The phone's own tab bar, under the page. Answers how tall it is, without the safe area.
  setTabs(o: { tabs: Tab[]; selected: string }): Promise<{ height: number }>;
  hideTabs(): Promise<void>;
  // Face ID, Touch ID or fingerprint (or the phone's passcode).
  canUnlock(): Promise<{ available: boolean; kind: string }>;
  unlock(o: { reason: string }): Promise<{ ok: boolean }>;
  // iPhone only: a reminder from the phone itself when it reaches the shop. The phone does the
  // checking; ChairQueue is never told where it is.
  watchArrival(o: { id: string; lat: number; lng: number; radius: number; title: string; body: string; url: string }): Promise<{ on: boolean }>;
  stopArrival(): Promise<void>;
  // The queue place on the lock screen: a Live Activity on an iPhone, a card that stays up on Android.
  live(o: LiveState & { shop: string; number: number; url: string }): Promise<{ on: boolean; token?: string }>;
  endLive(): Promise<void>;
  addPass(o: { data: string }): Promise<{ added: boolean }>;
  openSettings(): Promise<void>;
  addListener(name: 'tab', cb: (e: { id: string }) => void): Promise<PluginListenerHandle>;
  addListener(name: 'open', cb: (e: { url: string }) => void): Promise<PluginListenerHandle>;
  addListener(name: 'liveToken', cb: (e: { token: string }) => void): Promise<PluginListenerHandle>;
};
export const cq = registerPlugin<CQNative>('CQNative');
export const platform = () => Capacitor.getPlatform() as 'ios' | 'android' | 'web';
export const isIos = () => platform() === 'ios';
export const isNative = () => Capacitor.isNativePlatform();

// ---------- small feedback ----------
export async function buzz(kind: 'tap' | 'success' | 'warning' = 'tap') {
  if (!APP) return;
  try {
    const { Haptics, ImpactStyle, NotificationType } = await import('@capacitor/haptics');
    if (kind === 'tap') await Haptics.impact({ style: ImpactStyle.Light });
    else await Haptics.notification({ type: kind === 'success' ? NotificationType.Success : NotificationType.Warning });
  } catch { /* no motor */ }
}

// ---------- where the phone is ----------
// Asked only when the customer taps "I'm here", "Nearest first" or asks for their travel time. The
// first two are worked out on the phone; travel time sends it rounded, for one answer (travel.ts).
export async function whereAmI(ask = true): Promise<{ latitude: number; longitude: number; accuracy: number }> {
  const { Geolocation } = await import('@capacitor/geolocation');
  let p = await Geolocation.checkPermissions();
  const ok = () => p.location === 'granted' || p.coarseLocation === 'granted';
  if (!ok() && ask) p = await Geolocation.requestPermissions();
  if (!ok()) throw Object.assign(new Error('location off'), { code: 'denied' });
  const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 });
  return coords;
}
export async function locationAllowed(): Promise<boolean> {
  try {
    const { Geolocation } = await import('@capacitor/geolocation');
    const p = await Geolocation.checkPermissions();
    return p.location === 'granted' || p.coarseLocation === 'granted';
  } catch { return false; }
}

// ---------- files, sharing, links ----------
// A file for the person to keep: the phone's share sheet.
export async function shareFile(name: string, blob: Blob): Promise<void> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const data = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = no; r.readAsDataURL(blob); });
  const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
  try { await Share.share({ files: [uri], title: name }); } catch { /* closed the sheet */ }
  await Filesystem.deleteFile({ path: name, directory: Directory.Cache }).catch(() => { /* the phone clears it */ });
}
export async function shareLink(title: string, text: string, link: string) {
  const { Share } = await import('@capacitor/share');
  try { await Share.share({ title, text, url: link }); } catch { /* closed the sheet */ }
}
export async function openWeb(link: string) {
  const { Browser } = await import('@capacitor/browser');
  await Browser.open({ url: link, presentationStyle: 'popover' });
}

// ---------- the door code ----------
// The path inside the app for a ChairQueue web address (a door code, an alert, a shared link),
// or '' for anything else. Only customer and account pages open this way.
export function pathFor(raw: string): string {
  let u: URL;
  try { u = new URL(raw, SITE); } catch { return ''; }
  const ours = /^(www\.)?chairqueue\.(com|co\.uk)$/.test(u.hostname) || u.hostname === 'chairqueue.snatech.co.uk';
  if (u.protocol === 'chairqueue:') u = new URL(`/${u.host}${u.pathname}${u.search}`, SITE);
  else if (!ours || !/^https?:$/.test(u.protocol)) return '';
  if (!/^\/(queue|try)\/[a-z0-9]+(-[a-z0-9]+)*\/?$|^\/(account|help|privacy|signin|agreement|barber|admin|admin\/live|admin\/reports|super|app\/[a-z]+)?\/?$/.test(u.pathname)) return '';
  u.searchParams.delete('emulator');
  const path = u.pathname.endsWith('/') ? u.pathname : `${u.pathname}/`;
  const q = u.searchParams.toString();
  return `${path}${q ? `?${q}` : ''}${/^#[\w-]*$/.test(u.hash) ? u.hash : ''}`;
}
// Opens the camera to read a code. Gives back the page to open, 'none' if it was closed, or
// 'other' for a code that is not ChairQueue's.
export async function scanDoorCode(): Promise<{ path: string } | 'none' | 'other' | 'blocked'> {
  const { CapacitorBarcodeScanner, CapacitorBarcodeScannerTypeHint } = await import('@capacitor/barcode-scanner');
  let text = '';
  try {
    text = (await CapacitorBarcodeScanner.scanBarcode({
      hint: CapacitorBarcodeScannerTypeHint.QR_CODE, scanInstructions: 'Point at the code on the shop door or the shop screen', scanButton: false,
      cancelButtonAccessibilityLabel: 'Close', torchButtonOnAccessibilityLabel: 'Turn the light off', torchButtonOffAccessibilityLabel: 'Turn the light on',
    })).ScanResult;
  } catch (e) {
    return /permission|access|denied/i.test(String((e as Error).message)) ? 'blocked' : 'none';
  }
  if (!text) return 'none';
  const path = pathFor(text);
  return /^\/queue\//.test(path) ? { path } : 'other';
}

// ---------- turn alerts through the phone ----------
export type PushState = 'granted' | 'denied' | 'ask';
export async function pushState(): Promise<PushState> {
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  const { receive } = await FirebaseMessaging.checkPermissions();
  return receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'ask';
}
// Asks once, then gives this phone's address for messages.
export async function pushToken(): Promise<string | null> {
  const { FirebaseMessaging, Importance, Visibility } = await import('@capacitor-firebase/messaging');
  if ((await FirebaseMessaging.requestPermissions()).receive !== 'granted') return null;
  if (platform() === 'android') await FirebaseMessaging.createChannel({ id: 'turn', name: 'Your turn', description: 'Your place in the queue and when a barber calls you', importance: Importance.High, vibration: true, visibility: Visibility.Public });
  return (await FirebaseMessaging.getToken()).token;
}
export async function forgetPush() {
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  await FirebaseMessaging.removeAllDeliveredNotifications().catch(() => { /* none shown */ });
}

// ---------- Google's and Apple's own sign-in windows ----------
export type NativeCredential = { idToken: string; accessToken: string; nonce: string; code: string; name: string };
export async function nativeSignIn(who: 'google' | 'apple'): Promise<NativeCredential> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  const r = who === 'google' ? await FirebaseAuthentication.signInWithGoogle() : await FirebaseAuthentication.signInWithApple();
  const c = r.credential;
  if (!c?.idToken) throw Object.assign(new Error('no credential'), { code: 'auth/popup-closed-by-user' });
  return { idToken: c.idToken, accessToken: c.accessToken ?? '', nonce: c.nonce ?? '', code: c.authorizationCode ?? '', name: r.user?.displayName ?? '' };
}
export async function nativeSignOut() {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  await FirebaseAuthentication.signOut();
}

// The ticket is over, or this person signed out: nothing about it stays on the phone's lock screen.
export async function endTicketExtras() {
  if (!isNative()) return;
  await Promise.allSettled([forgetPush(), cq.endLive(), ...(isIos() ? [cq.stopArrival()] : [])]);
}
