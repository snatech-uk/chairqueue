// Shared helpers for the browser tests: serve the built site to headless Chrome, drive the
// pages, and reach into the local Firebase emulators the way an administrator could.
import puppeteer from 'puppeteer-core';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { ADMIN, bizOf, P, pressEmailLink, proven, seedPlatform, url } from './where.mjs';

// HB_ORIGIN serves the site from a real address instead (the turn-alert test needs one that
// counts as secure, such as http://127.0.0.1:4599, for the service worker).
// HB_DIST tests another build: dist-app is the phone app's pages (npm run app:build).
export const DIST = path.resolve(process.env.HB_DIST ?? 'dist-test'), ORIGIN = process.env.HB_ORIGIN ?? 'http://dist.test', BASE = (process.env.BASE_PATH ?? '').replace(/\/$/, '');
export const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.vtt': 'text/vtt' };
export const PHONE = { width: 390, height: 844, isMobile: true, hasTouch: true };
export const LAPTOP = { width: 1366, height: 900 };
export const TV = { width: 1920, height: 1080 };

export const launch = () => puppeteer.launch({
  // CHROME_PATH runs the tests elsewhere than a Mac (e.g. a Linux machine with Chromium).
  executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 60000,
  // Pages kept for the Back button hold on to their connections, and a browser allows only six to the
  // local emulator (the real service has no such limit), so a long test would run out.
  args: [...(process.env.CHROME_PATH ? ['--no-sandbox'] : []), '--mute-audio', '--disable-features=BackForwardCache,LocalNetworkAccessChecks,PrivateNetworkAccessSendPreflights,BlockInsecurePrivateNetworkRequests'],
});

// Results, and script errors seen on any page.
export const res = [];
export const errs = [];
export const ok = (c, label, detail = '') => { res.push(`${c ? 'PASS' : 'FAIL'}  ${label}${!c && detail ? ': ' + detail : ''}`); if (process.env.HB_LIVE) console.log(res.at(-1)); };
export const report = () => {
  ok(errs.length === 0, 'no script errors on any page', errs.join(' | ').slice(0, 400));
  console.log(res.join('\n'));
  console.log(`\n${res.filter((r) => r.startsWith('PASS')).length} of ${res.length} passed`);
  return res.some((r) => !r.startsWith('PASS')) ? 1 : 0;
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function open(ctx, p, vp, tag) {
  const page = await ctx.newPage();
  await page.setViewport(vp);
  page.on('pageerror', (e) => errs.push(`${tag}: ${e.message}`));
  if (process.env.HB_CONSOLE) page.on('console', (m) => console.log(`[${tag}] ${m.text()}`));
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'test reason' : undefined));
  await page.setRequestInterception(true);
  page.on('request', async (req) => {
    const u = new URL(req.url());
    if (u.origin !== ORIGIN) return req.continue();
    let f = path.join(DIST, decodeURIComponent(u.pathname).slice(BASE.length));
    if (u.pathname.endsWith('/')) f = path.join(f, 'index.html');
    // The phone app opens a shop it was not built with on its stand-in page, as the phones do.
    if (process.env.HB_DIST === 'dist-app') await stat(f).catch(() => { f = path.join(DIST, u.pathname.replace(/^\/(queue|try)\/[^/]+\/$/, '/$1/any-shop/index.html')); });
    try { await stat(f); req.respond({ status: 200, contentType: MIME[path.extname(f)] ?? 'application/octet-stream', body: await readFile(f) }); }
    catch { req.respond({ status: 404, body: '' }); }
  });
  await page.goto(ORIGIN + BASE + p, { waitUntil: 'load' });
  await sleep(1500);
  return page;
}
// The text of an element, with a space between each piece of text inside it.
export const txt = (pg, sel) => pg.$eval(sel, (e) => {
  const out = [], walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) { const t = walk.currentNode.textContent.replace(/\s+/g, ' ').trim(); if (t) out.push(t); }
  return out.join(' ');
}).catch(() => '');
export const tap = (pg, sel) => pg.$eval(sel, (el) => el.click());
export const setValue = (pg, sel, value) => pg.$eval(sel, (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, value);
export const submit = (pg, sel) => pg.$eval(sel, (f) => f.requestSubmit());
export async function waitText(pg, sel, re, ms = 20000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (re.test(await txt(pg, sel))) return true; await sleep(300); }
  return false;
}
export async function signIn(pg, form, email = 'owner@test.local', password = 'test-pass-1') {
  await setValue(pg, `${form} input[name=email]`, email);
  await setValue(pg, `${form} input[name=password]`, password);
  await submit(pg, form);
}
// The payment step: tap a service, tap Cash or Online, save.
export async function pay(pg, svc, how) {
  await pg.waitForSelector('dialog.pay[open]', { timeout: 6000 });
  await tap(pg, `.pay [data-svc="${svc}"]`);
  await tap(pg, `.pay [data-pay="${how}"]`);
  await tap(pg, '.pay [data-save]');
}
export async function joinAs(pg, name) {
  await tap(pg, '[data-join]');
  await setValue(pg, '#join-dialog input[name=name]', name);
  await submit(pg, '[data-join-form]');
}

// ---------- the emulators, with administrator access (this never touches the real project) ----------
export { bizOf, P, url };
// owner@test.local is the super admin: making it also makes the three test shops, each with its
// owner's own database, as the real project has.
// Its email is confirmed already, unless `confirmed` is false.
export async function newAccount(email, password = 'test-pass-1', confirmed = true) {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const { localId } = await r.clone().json();
  if (email === 'owner@test.local' && localId) await seedPlatform(localId);
  return localId && confirmed ? proven(localId, email, password) : r;
}
// After making an account on the page: "Confirm your email" shows, and the link in it is pressed.
export async function confirmEmail(pg, email, where = '') {
  await pg.waitForFunction((s) => { const el = document.querySelector(s); return el && el.getClientRects().length > 0; }, { timeout: 15000 }, `${where} [data-confirm-box]`);
  if (!(await pressEmailLink(email))) throw new Error(`no email was sent to ${email}`);
  await tap(pg, `${where} [data-confirm="check"]`);
}
const dec = (v) => 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'stringValue' in v ? v.stringValue : 'booleanValue' in v ? v.booleanValue
  : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, dec(x)])) : null;
export async function readBoard(shop = 'hampton-vale') {
  const d = await (await fetch(url(`boards/${shop}`), { headers: ADMIN })).json();
  return d.fields ? dec({ mapValue: { fields: d.fields } }) : null;
}
// Changes single fields of a shop's queue, e.g. { 'day': '2026-01-01' } or { 't.`abc`.at': 123 }.
export function editBoard(changes, shop = 'hampton-vale') {
  const enc = (v) => typeof v === 'number' ? { integerValue: String(Math.round(v)) } : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: String(v) };
  const fields = {};
  for (const [pathStr, value] of Object.entries(changes)) {
    const parts = pathStr.split('.').map((x) => x.replace(/`/g, ''));
    let at = fields;
    parts.forEach((key, i) => {
      if (i === parts.length - 1) at[key] = enc(value);
      else { at[key] ??= { mapValue: { fields: {} } }; at = at[key].mapValue.fields; }
    });
  }
  const mask = Object.keys(changes).map((m) => `updateMask.fieldPaths=${encodeURIComponent(m)}`).join('&');
  return fetch(`${url(`boards/${shop}`)}?${mask}`, { method: 'PATCH', headers: ADMIN, body: JSON.stringify({ fields }) });
}
export async function countSales(shop = 'hampton-vale') {
  const d = await (await fetch(`${url(`boards/${shop}/sales`)}?pageSize=300`, { headers: ADMIN })).json();
  return (d.documents ?? []).length;
}

// The queue desk changes a barber's name in a dialog with Save (no live typing any more).
export async function renameBarber(pg, id, name) {
  await pg.$eval(`[data-edit-barber="${id}"]`, (b) => b.click());
  await pg.waitForSelector('[data-barber-dlg][open]', { timeout: 10000 });
  await setValue(pg, '[data-barber-form] input[name=name]', name);
  await submit(pg, '[data-barber-form]');
  await sleep(1200);
}
// The queue settings save only with the Save button.
export async function saveSettings(pg, values) {
  for (const [k, v] of Object.entries(values)) await setValue(pg, `[data-settings] [name=${k}]`, v);
  await submit(pg, '[data-settings]');
  await sleep(1500);
}

// The Team tab: "Add a person" opens a dialog with their name, email, role and (for a barber) chair.
export async function addLogin(pg, { name, email, password, role, b }) {
  await pg.bringToFront(); // a background tab does not run visibility polling
  await pg.waitForSelector('[data-new-person]', { visible: true, timeout: 15000 });
  await tap(pg, '[data-new-person]');
  await pg.waitForSelector('[data-person-dlg][open]', { timeout: 10000 });
  await setValue(pg, '[data-person-form] [data-pd-role]', role);
  await setValue(pg, '[data-person-form] input[name=name]', name);
  await setValue(pg, '[data-person-form] input[name=email]', email);
  await setValue(pg, '[data-person-form] input[name=password]', password);
  if (b) await setValue(pg, '[data-person-form] [data-pd-b]', b);
  await submit(pg, '[data-person-form]');
}
