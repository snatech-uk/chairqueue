// One sign-in block for every screen: "Continue with Google", email and password, and
// "Forgot password". Customers can also create an account; staff logins are made by the owner.
import { APP, siteOrigin } from './app';
import { clearMarks, mark } from './form';
import { esc, read, write } from './store';

// Apple's own button, first in the list as Apple asks: in the iPhone app always (its rules need it
// next to Google), and on the website once Apple sign-in is set up for it (PUBLIC_APPLE_SIGNIN=1),
// so someone who made their account on an iPhone can use it everywhere.
const APPLE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M16.4 12.700c0-2.500 2-3.700 2.100-3.800-1.100-1.700-2.900-1.900-3.600-1.900-1.500-.2-3 .9-3.700.9-.8 0-2-.9-3.200-.9-1.700 0-3.200 1-4.100 2.500-1.700 3-.4 7.500 1.300 9.900.8 1.200 1.800 2.500 3.100 2.500 1.200-.1 1.700-.8 3.200-.8s1.900.8 3.200.8c1.300 0 2.200-1.200 3-2.400.9-1.400 1.300-2.700 1.300-2.800-.1 0-2.600-1-2.600-4zM14 5.300c.7-.8 1.100-2 1-3.100-1 0-2.200.7-2.900 1.500-.6.7-1.200 1.900-1 3 1.100.1 2.200-.6 2.900-1.400z"/></svg>';
const withApple = () => (APP ? document.documentElement.dataset.phone === 'ios' || /iP(hone|ad|od)/.test(navigator.userAgent) : import.meta.env.PUBLIC_APPLE_SIGNIN === '1');
// `onMode` is told when the person moves between signing in and making an account, so the page's
// own heading can say the same thing as the form.
type Opts = { formId?: string; create?: boolean; lead?: string; onMode?: (mode: 'in' | 'new') => void };
const G = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.200l-6.200-5.200C29.200 35.100 26.700 36 24 36c-5.200 0-9.600-3.300-11.300-7.900l-6.500 5C9.500 39.600 16.200 44 24 44z"/><path fill="#1976D2" d="M43.600 20.100H42V20H24v8h11.300c-.8 2.200-2.200 4.200-4.100 5.600l6.200 5.200C37 39.200 44 34 44 24c0-1.300-.1-2.600-.4-3.900z"/></svg>';

export function signInHtml(o: Opts = {}, mode: 'in' | 'new' = 'in'): string {
  const making = mode === 'new';
  return `<div class="u-si" data-si-box data-si-mode="${mode}">
    ${o.lead ? `<p class="u-hint">${esc(o.lead)}</p>` : ''}
    ${withApple() ? `<button type="button" class="u-btn u-btn--lg u-btn--block u-si__g u-si__a" data-si="apple">${APPLE}Continue with Apple</button>` : ''}
    <button type="button" class="u-btn u-btn--lg u-btn--block u-si__g" data-si="google">${G}Continue with Google</button>
    <p class="u-si__or"><span>or with your email</span></p>
    <form class="u-si__form" data-si-form${o.formId ? ` id="${o.formId}"` : ''} novalidate>
      <input class="u-input" type="email" name="email" autocomplete="username" placeholder="Email" aria-label="Email" required />
      <input class="u-input" type="password" name="password" autocomplete="${making ? 'new-password' : 'current-password'}" placeholder="${making ? 'Choose a password' : 'Password'}" aria-label="Password"${making ? ' aria-describedby="si-pass-hint"' : ''} required />
      ${making ? '<p class="u-hint u-si__rule" id="si-pass-hint">At least 8 characters.</p>' : ''}
      <button type="submit" class="u-btn u-btn--primary">${making ? 'Create my account' : 'Sign in'}</button>
    </form>
    <p class="u-si__links">${making ? '<button type="button" class="u-link" data-si="mode">I already have an account</button>' : `<button type="button" class="u-link" data-si="forgot">Forgot password</button>${o.create ? '<button type="button" class="u-link" data-si="mode">New here? Create an account</button>' : ''}`}</p>
    <p class="u-msg" data-si-msg role="alert" hidden></p>
  </div>`;
}

// Makes every sign-in block inside `root` work, now and after the screen redraws it.
export function wireSignIn(root: HTMLElement, o: Opts = {}) {
  const box = (el: Element) => el.closest<HTMLElement>('[data-si-box]');
  const say = (b: HTMLElement | null, t: string) => { const m = b?.querySelector<HTMLElement>('[data-si-msg]'); if (m) { m.textContent = t; m.hidden = !t; } };
  const busy = (b: HTMLElement, on: boolean) => b.querySelectorAll<HTMLButtonElement>('button').forEach((x) => { x.disabled = on; });
  const run = async (b: HTMLElement, job: (api: typeof import('./cloud')) => Promise<string | void>) => {
    busy(b, true);
    say(b, '');
    const api = await import('./cloud');
    try { const done = await job(api); if (b.isConnected) say(b, done ?? ''); }
    catch (e) { if (b.isConnected) say(b, api.authMessage(e)); }
    if (b.isConnected) busy(b, false);
  };
  const email = (b: HTMLElement) => b.querySelector<HTMLInputElement>('input[name=email]')!.value.trim();
  root.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-si]');
    const b = t && box(t);
    if (!t || !b) return;
    if (t.dataset.si === 'apple') run(b, (api) => api.appleSignIn());
    else if (t.dataset.si === 'google') run(b, (api) => api.googleSignIn());
    else if (t.dataset.si === 'mode') {
      const typed = email(b), mode = b.dataset.siMode === 'new' ? 'in' : 'new';
      b.outerHTML = signInHtml(o, mode);
      const i = root.querySelector<HTMLInputElement>('[data-si-box] input[name=email]');
      if (i) i.value = typed;
      o.onMode?.(mode);
    }
    else if (t.dataset.si === 'forgot') {
      if (!email(b)) { mark(b.querySelector<HTMLInputElement>('input[name=email]')!); return say(b, 'Type your email first, then press Forgot password.'); }
      // The same answer whether or not the email has an account, so nobody can use this to find out who is a customer.
      run(b, async (api) => {
        try { await api.resetPassword(email(b)); } catch (e) { if (!String((e as { code?: string }).code).includes('user-not-found')) throw e; }
        return 'If that email has an account, a link to set a new password is on its way. Check your junk folder too.';
      });
    }
  });
  root.addEventListener('submit', (e) => {
    const f = e.target as HTMLFormElement;
    if (!f.matches('[data-si-form]')) return;
    e.preventDefault();
    const b = box(f)!;
    const pass = f.querySelector<HTMLInputElement>('input[name=password]')!, password = pass.value;
    clearMarks(f);
    if (!email(b) || !password) { mark(email(b) ? pass : f.querySelector<HTMLInputElement>('input[name=email]')!); return say(b, 'Enter your email and password.'); }
    if (b.dataset.siMode === 'new' && password.length < 8) { mark(pass); return say(b, 'Choose a password with at least 8 characters.'); }
    run(b, (api) => (b.dataset.siMode === 'new' ? api.emailSignUp(email(b), password) : api.emailSignIn(email(b), password)).then(() => undefined));
  });
}

// ---------- confirming an email address ----------
// An account made with an email and password cannot be used until the person has pressed the link
// we email them, so nobody can fill a queue with made-up addresses. (Google and Apple have already
// checked theirs.) The database and the try-on server insist on it too: this block explains it,
// sends the link, and carries on by itself once the link has been pressed.
const SENT_KEY = 'cq-confirm-sent-v1';
const AGAIN_AFTER = 30 * 60_000; // coming back to the page within this does not send another email
const WATCH_FOR = 20 * 60_000;

export function askToConfirm(box: HTMLElement, o: { uid: string; email: string; back?: string; done: () => void }) {
  if (box.dataset.confirmFor === o.uid) return; // already asking this person
  box.dataset.confirmFor = o.uid;
  box.innerHTML = `<div class="u-si u-confirm" data-confirm-box>
    <p>We have emailed a link to <b>${esc(o.email)}</b>. Open the email, press the link, then come back here. This page carries on by itself.</p>
    <button type="button" class="u-btn u-btn--primary u-btn--lg u-btn--block" data-confirm="check">I have pressed the link</button>
    <p class="u-msg" data-confirm-msg role="status" hidden></p>
    <p class="u-hint">No email after a minute? Check your junk folder first.</p>
    <p class="u-si__links"><button type="button" class="u-link" data-confirm="again">Send it again</button><button type="button" class="u-link" data-confirm="out">Use a different email</button></p>
  </div>`;
  const inner = box.firstElementChild as HTMLElement;
  const here = () => inner.isConnected && box.dataset.confirmFor === o.uid;
  const say = (t: string) => { const m = inner.querySelector<HTMLElement>('[data-confirm-msg]')!; m.textContent = t; m.hidden = !t; };
  const back = o.back ?? `${location.pathname}${location.search}`;
  const send = async (asked: boolean) => {
    const last = read<{ uid: string; at: number }>(SENT_KEY);
    if (!asked && last?.uid === o.uid && Date.now() - last.at < AGAIN_AFTER) return;
    const api = await import('./cloud');
    try {
      await api.sendVerifyEmail(`${siteOrigin()}${back}`);
      write(SENT_KEY, { uid: o.uid, at: Date.now() });
      if (asked) say('Sent again. Use the link in the newest email.');
    } catch (e) { say(String((e as { code?: string }).code).includes('too-many') ? api.authMessage(e) : 'We could not send the email just now. Press “Send it again” in a minute.'); }
  };
  let checking = false, finished = false;
  const check = async (asked: boolean) => {
    if (checking || finished || !here()) return;
    checking = true;
    if (asked) say('Checking…');
    const ok = await import('./cloud').then((api) => api.recheckEmail()).catch(() => null);
    checking = false;
    if (finished || !here()) return;
    if (ok) { finished = true; stop(); o.done(); }
    else if (asked) say(ok === null ? 'We could not check just now. Check your internet connection and try again.' : 'Not confirmed yet. Press the link in the email first, then try again.');
  };
  const onShow = () => { if (document.visibilityState === 'visible' && inner.offsetParent) check(false); };
  const began = Date.now();
  const timer = setInterval(() => {
    if (!here() || Date.now() - began > WATCH_FOR) return stop();
    if (document.visibilityState === 'visible' && inner.offsetParent) check(false);
  }, 4000);
  const stop = () => { clearInterval(timer); if (!here() || finished) document.removeEventListener('visibilitychange', onShow); };
  document.addEventListener('visibilitychange', onShow);
  inner.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-confirm]');
    if (!b) return;
    if (b.dataset.confirm === 'check') check(true);
    else if (b.dataset.confirm === 'again') { b.disabled = true; await send(true); setTimeout(() => { b.disabled = false; }, 20_000); }
    else (await import('./cloud')).accountSignOut();
  });
  send(false);
}
// Signed out, or confirmed: the next person on this page starts afresh.
export const stopConfirm = (box: HTMLElement) => { delete box.dataset.confirmFor; box.innerHTML = ''; };
