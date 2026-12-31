// The "how it works" guide for staff. Once someone signs in to a staff page (the owner, a shop
// admin, a barber or the front desk), a card offers the walk-through film made for them: the
// whole film for the owner and shop admins, the barbers' sections for barbers and the desk.
// Closing the card shrinks it to a one-line link, so the guide is always one tap away.
// The invite message the owner sends to a new staff login uses the same links.
import { siteOrigin } from './app';
import * as cloud from './cloud';
import { esc } from './store';

const base = import.meta.env.BASE_URL.replace(/\/$/, '');
export type Who = 'owner' | 'admin' | 'barber' | 'desk';
const isTeam = (w: Who) => w === 'barber' || w === 'desk';
export const guideUrl = (w: Who, abs = false) => `${abs ? siteOrigin() : ''}${base}/how-it-works/shop/${isTeam(w) ? '?for=barber' : ''}`;
// The screen a login opens on: the first one its access allows, so an invite never leads to a page
// that refuses the person it was sent to.
export function homePath(l: { role: string; perms: string[] }): string {
  const may = (p: string) => l.role === 'admin' || l.role === 'coadmin' || l.perms.includes(p);
  return may('queue') ? 'admin/live/' : may('chair') ? 'barber/' : may('reports') ? 'admin/reports/' : may('team') || may('settings') ? 'admin/live/' : may('prices') ? 'admin/' : 'account/';
}
export type InviteKind = 'admin' | 'coadmin' | 'barber' | 'desk' | 'staff';
export const inviteKind = (l: { role: string }): InviteKind => (['admin', 'coadmin', 'barber', 'desk'].includes(l.role) ? l.role as InviteKind : 'staff');


// One quiet line on every staff screen (the big card made the screens look busy).
function card(w: Who): string {
  return `<a class="u-guide u-guide--slim" href="${guideUrl(w)}"><span aria-hidden="true">▶</span> ${isTeam(w) ? 'How your day works: short clips' : 'How ChairQueue works: a short film in sections'}<span class="u-guide__more">Watch</span></a>`;
}

// Puts the card after the page's status line, for staff accounts only. Customers never see it.
export function mountGuide(): void {
  const status = document.querySelector<HTMLElement>('.u-status');
  if (!status) return;
  const box = document.createElement('div');
  box.className = 'u-guide-box';
  status.after(box);
  let uid = '', who: Who | null = null;
  const draw = () => {
    if (!who) { box.innerHTML = ''; return; }
    box.innerHTML = notice + card(who);
  };
  // The partner agreement: a shop admin is asked to sign it; the owner is told when one is
  // waiting for their countersignature.
  let notice = '';
  const checkAgreement = async (w: Who, shop: string) => {
    notice = '';
    if (w !== 'owner' && w !== 'admin') return;
    try {
      const list = (await cloud.listAgreements(w === 'admin' ? shop : undefined)).filter((x) => x.status !== 'withdrawn');
      const href = `${base}/agreement/`;
      if (w === 'admin') {
        const waiting = list.find((x) => x.status === 'sent');
        const done = list.find((x) => x.status === 'signed' || x.status === 'active');
        notice = waiting ? `<a class="u-guide u-guide--slim u-guide--sign" href="${href}"><span aria-hidden="true">✍</span> Your partner agreement is ready to sign<span class="u-guide__more">Read and sign</span></a>`
          : done ? `<a class="u-guide u-guide--slim" href="${href}"><span aria-hidden="true">✓</span> Your partner agreement, signed ${esc(new Date(done.signed?.at ?? 0).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' }))}<span class="u-guide__more">View</span></a>` : '';
      } else {
        const n = list.filter((x) => x.status === 'signed').length;
        notice = n ? `<a class="u-guide u-guide--slim u-guide--sign" href="${href}"><span aria-hidden="true">✍</span> ${n} partner ${n === 1 ? 'agreement is' : 'agreements are'} signed and waiting for your countersignature<span class="u-guide__more">Open</span></a>` : '';
      }
    } catch { /* no agreements to show */ }
  };
  cloud.onAccount(async (a) => {
    if (!a) { uid = ''; who = null; notice = ''; draw(); return; }
    const me = await cloud.whoAmI().catch(() => null);
    if (a.uid !== cloud.currentUid()) return; // signed out or switched while we asked
    uid = a.uid;
    who = me?.role === 'owner' ? 'owner' : me?.role === 'staff' && me.staff ? (me.staff.role === 'admin' ? 'admin' : me.staff.role === 'coadmin' ? 'admin' : me.staff.perms.includes('queue') ? 'desk' : 'barber') : null;
    draw();
    if (who) { await checkAgreement(who, me?.staff?.shop ?? ''); if (a.uid === uid) draw(); }
  });
}

// The message the owner sends to someone they have just given a login.
// `setLink`: they have just been emailed a link to choose their password. Later it is not known
// whether they were emailed or told one, so the message covers both.
export function inviteText(o: { name: string; email: string; who: InviteKind; home: string; shop: string; setLink: boolean }): string {
  const what = { admin: `a shop owner login for ${o.shop}`, coadmin: `a co-admin login for ${o.shop}`, barber: `a barber login at ${o.shop}`, desk: `a front desk login at ${o.shop}`, staff: `a staff login at ${o.shop}` }[o.who];
  return [
    `Hi ${o.name},`,
    '',
    `You now have ${what} on ChairQueue, our walk-in queue.`,
    '',
    `1. Sign in here: ${siteOrigin()}${base}/${o.home}`,
    `   Your email: ${o.email}`,
    o.setLink
      ? '   Your password: ChairQueue has emailed you a link to choose your own. The email comes from an address ending firebaseapp.com (Google’s sign-in service, which ChairQueue uses) and is about your ChairQueue password. It is from us and safe to open. If you cannot find it, look in your junk folder or tap “Forgot password” on the sign-in page.'
      : '   Your password: the one you chose or were given. If you do not have one, or want to change it, tap “Forgot password” on the sign-in page and we will email you a link.',
    '',
    `2. See how it works, in short sections: ${guideUrl(o.who === 'admin' || o.who === 'coadmin' ? 'admin' : 'desk', true)}`,
    ...(o.who === 'admin' ? ['', `3. Read and sign your ChairQueue partner agreement: ${siteOrigin()}${base}/agreement/`] : []),
    '',
    'Any questions, just ask.',
  ].join('\n');
}
