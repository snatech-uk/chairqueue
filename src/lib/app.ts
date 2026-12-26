// Is this the phone app or the website? Both are built from the same pages. APP is true only in
// the app's own build (npm run app:build), and everything behind `if (APP)` is left out of the
// website. The phone's features themselves are in native.ts, loaded only in the app.
declare const __CQ_APP__: boolean | undefined;
export const APP: boolean = typeof __CQ_APP__ !== 'undefined' && __CQ_APP__;
// The public address of ChairQueue, for links that leave this phone (inside the app, a page's
// own address only means something on the phone itself).
export const SITE = 'https://chairqueue.com';
export const siteOrigin = () => (APP ? SITE : location.origin);

// Gives the person a file: a normal download on the website, the phone's own share sheet (with
// "Save to Files", AirDrop, email and so on) in the app, where a page cannot download.
export async function giveFile(name: string, blob: Blob): Promise<void> {
  if (APP) { const n = await import('./native'); if (n.isNative()) return n.shareFile(name, blob); }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
