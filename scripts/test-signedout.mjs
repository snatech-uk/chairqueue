// What a signed-out visitor can see and press, on every page the site publishes.
// Staff pages must show a sign-in and nothing of the system behind it. Run with the emulators:
//   firebase emulators:exec --only auth,firestore --project hampton-barbers "node scripts/test-signedout.mjs"
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { launch, open, ok, report, sleep, newAccount, signIn, DIST, PHONE, LAPTOP } from './harness.mjs';

// Every page in the built site.
const pages = [];
const walk = async (dir, at = '/') => {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.isDirectory()) await walk(path.join(dir, e.name), `${at}${e.name}/`);
    else if (e.name === 'index.html') pages.push(at);
  }
};
await walk(DIST);
// Pages that only forward elsewhere (Hampton Barbers moved to its own site, hamptonbarbers.uk).
const FORWARDS = { '/hampton-barbers/': 'https://hamptonbarbers.uk/' };
const forwards = pages.filter((p) => p in FORWARDS);
pages.splice(0, pages.length, ...pages.filter((p) => !(p in FORWARDS)));
pages.sort();

// Staff pages, and the only controls a signed-out visitor may see on them.
const STAFF = ['/admin/', '/admin/live/', '/admin/reports/', '/barber/', '/super/'];
const ALLOWED = /^(Skip to content|SNA Tech|Continue with Google|Sign in|Forgot password|Queue desk|Reports|Prices|Open the queue desk|(CQ ?)?ChairQueue.*|Barber shops|For customers|Email|Password|New here\? Create an account|Queue|Team|Settings|Takings and reports|Partner agreements)$/;
// Words that belong to the system behind the login.
const INSIDE = /Publish|Delete|Add walk-in|Finish|Call \d|\bSeat\b|£\d|Gents Cut|Skin Fade|draft|demo|example|Barber \d|Chair \d|Download|percentage|Customers \d|Cash £|Online £|Add a login/i;

const seen = (pg) => pg.evaluate(() => {
  const shown = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.closest('[hidden]') && !el.closest('dialog:not([open])') && !el.closest('[inert]'); };
  const controls = [...document.querySelectorAll('main button, main input, main select, main textarea, main a[href]')].filter(shown)
    .map((el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.getAttribute('name') || el.tagName).replace(/\s+/g, ' ').trim());
  return { controls, text: document.querySelector('main')?.innerText ?? document.body.innerText };
});

const browser = await launch();
try {
  // The site's owner, as on the real project.
  const made = await (await newAccount('owner@test.local')).json();
  await fetch('http://127.0.0.1:8080/v1/projects/hampton-barbers/databases/(default)/documents/site?documentId=owner', { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { uid: { stringValue: made.localId } } }) });
  ok(pages.length >= 13, `found every published page (${pages.length})`, pages.join(' '));
  for (const f of forwards) {
    const html = await (await import('node:fs/promises')).readFile(path.join(DIST, f, 'index.html'), 'utf8');
    ok(html.includes(`url=${FORWARDS[f]}`) && html.includes(`location.replace(`), `${f} forwards to ${FORWARDS[f]}`);
  }
  ok(!pages.some((p) => p.includes('preview')), 'the design sample pages are not published', pages.filter((p) => p.includes('preview')).join(' '));
  for (const vp of [PHONE, LAPTOP]) {
    const size = vp === PHONE ? 'phone' : 'laptop';
    const ctx = await browser.createBrowserContext();
    for (const p of pages) {
      const pg = await open(ctx, `${p}?emulator`, vp, `${p} ${size}`);
      await sleep(900);
      const { controls, text } = await seen(pg);
      if (STAFF.includes(p)) {
        const extra = controls.filter((c) => !ALLOWED.test(c));
        ok(extra.length === 0, `${size} ${p}: signed out, the only controls are the sign-in`, extra.slice(0, 8).join(' | '));
        const leak = text.match(INSIDE);
        ok(!leak, `${size} ${p}: signed out, nothing of the system behind the login is shown`, `"${leak?.[0]}" in: ${text.replace(/\s+/g, ' ').slice(0, 200)}`);
        ok(/Continue with Google/.test(text) && /Forgot password/.test(text), `${size} ${p}: the sign-in offers Google and a forgotten-password link`);
      } else {
        ok(!/\bdemo\b|example status|example figures/i.test(text), `${size} ${p}: no demo or example wording`, (text.match(/.{0,40}(demo|example).{0,40}/i) ?? [''])[0]);
      }
      await pg.close();
    }
    // Signing in and out again must put the wall back, with no reload.
    for (const [p, form, inside] of [['/admin/', '#signin', '#editor'], ['/admin/live/', '#qd-signin', '[data-add]'], ['/admin/reports/', '#rp-signin', '[data-tiles]'], ['/barber/', '#bp-signin', '[data-setup]'], ['/super/', '#su-signin', '[data-body]']]) {
      const pg = await open(ctx, `${p}?emulator`, vp, `${p} in-out ${size}`);
      await pg.waitForSelector(form, { timeout: 15000 });
      await signIn(pg, form);
      const got = await pg.waitForFunction((sel) => { const el = document.querySelector(sel); return el && el.getBoundingClientRect().height > 0; }, { timeout: 20000 }, inside).then(() => true, () => false);
      ok(got, `${size} ${p}: the owner signs in and the screen opens`);
      await pg.evaluate(() => { const go = [...document.querySelectorAll('[data-hd-burger], [data-hd-me]')].find((b) => b.getBoundingClientRect().height > 0); go?.click(); });
      await sleep(400);
      await pg.evaluate(() => document.querySelector('[data-hd-out]')?.click());
      // Signing out goes to the one sign-in page; the staff page opened again shows only its sign-in.
      await pg.waitForFunction(() => location.pathname.endsWith('/signin/'), { timeout: 15000 }).catch(() => {});
      await pg.close();
      const again = await open(ctx, `${p}?emulator`, vp, `${p} after ${size}`);
      const back = await again.waitForSelector(form, { visible: true, timeout: 15000 }).then(() => true, () => false);
      await sleep(600);
      const after = await seen(again);
      const extra = after.controls.filter((c) => !ALLOWED.test(c));
      ok(back && extra.length === 0 && !INSIDE.test(after.text), `${size} ${p}: after signing out, only the sign-in is left`, `${extra.slice(0, 6).join(' | ')} ${(after.text.match(INSIDE) ?? [''])[0]}`);
      await again.close();
    }
    await ctx.close();
  }
} catch (e) {
  ok(false, 'the check ran to the end', String(e.stack ?? e).slice(0, 400));
}
const failed = report();
await browser.close();
process.exit(failed);
