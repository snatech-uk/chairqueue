// "Download my details" as a page a person can read: what we hold, in plain words, in tables.
// Built from the same data as the data file (exportMine in cloud.ts), so the two never disagree.
import { dayLabel } from './sales';
import { esc } from './store';

type Bag = Record<string, unknown>;
const when = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', dateStyle: 'long', timeStyle: 'short' });
const date = (x: unknown) => { const d = new Date(x as string | number); return x && !Number.isNaN(d.getTime()) ? when.format(d) : 'Not known'; };
const bag = (x: unknown): Bag => (x && typeof x === 'object' ? x as Bag : {});
const WAYS: Record<string, string> = { password: 'Email and password', 'google.com': 'Google', 'apple.com': 'Apple' };
const STATES: Record<string, string> = { way: 'On the way', here: 'In the shop', chair: 'In the chair' };

const rows = (list: [string, unknown][]) => `<table>${list.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(String(v ?? '') || 'None')}</td></tr>`).join('')}</table>`;
const part = (title: string, body: string) => `<section><h2>${esc(title)}</h2>${body}</section>`;
const none = (t: string) => `<p>${esc(t)}</p>`;

export function detailsPage(all: Record<string, unknown>, shopName: (id: string) => string): string {
  const account = bag(all.account), details = all.details ? bag(all.details) : null;
  const tickets = Object.entries(bag(all.ticketsToday)), cards = Object.entries(bag(all.loyaltyCards)), alerts = Object.entries(bag(all.turnAlerts));
  const offers = (Array.isArray(all.memberDiscountsUsed) ? all.memberDiscountsUsed : []).map(String);
  const previews = Number(bag(bag(bag(all.haircutTryOnCounts).all).n).total ?? 0);
  const body = [
    part('Your details', details
      ? rows([['First name', details.name], ['Email', details.email], ['Mobile number', details.mobile], ['Added', date(details.at)], ['Shop owners with a copy, to run their queue or loyalty card', (Array.isArray(details.biz) ? details.biz : []).length]])
      : none('You have not added your first name and mobile number.')),
    part('Your sign-in', rows([['Email', account.email], ['How you sign in', (Array.isArray(account.signInMethods) ? account.signInMethods : []).map((w) => WAYS[String(w)] ?? String(w)).join(', ')], ['Account made', date(account.created)], ['Last signed in', date(account.lastSignIn)]])),
    part('Your place in a queue today', tickets.length
      ? tickets.map(([shop, t]) => { const x = bag(t); return `<h3>${esc(shopName(shop))}</h3>${rows([['Ticket number', x.n], ['Joined', date(x.at)], ['Now', STATES[String(x.s)] ?? x.s], ...(x.arr ? [['Arrived', date(x.arr)] as [string, unknown]] : [])])}`; }).join('')
      : none('You are not in a queue. Tickets are cleared at the end of each day.')),
    part('Turn alerts', alerts.length
      ? `${none('Alerts are on for your ticket. The address your phone gave us for them is in the data file. It is deleted when your ticket closes.')}<ul>${alerts.map(([shop]) => `<li>${esc(shopName(shop))}</li>`).join('')}</ul>`
      : none('No alert address is held for you.')),
    part('Your loyalty cards', cards.length
      ? cards.map(([shop, c]) => {
        const card = bag(bag(c).card), visits = (bag(c).visits ?? []) as Bag[];
        return `<h3>${esc(shopName(shop))}</h3>${rows([['Stamps now', card.stamps ?? 0], ['Visits', card.visits ?? 0], ['Free haircuts so far', card.free ?? 0], ['Joined', date(card.at)]])}`
          + (visits.length ? `<table><thead><tr><th>Date</th><th>What you had</th><th>Barber</th><th>Free</th></tr></thead><tbody>${visits.map((v) => `<tr><td>${esc(dayLabel(String(v.day)))} ${esc(String(v.day).slice(0, 4))}</td><td>${esc(String(v.svc ?? ''))}</td><td>${esc(String(v.bn ?? ''))}</td><td>${v.free ? 'Yes' : ''}</td></tr>`).join('')}</tbody></table>` : none('No visits yet.'));
      }).join('')
      : none('You have no loyalty cards.')),
    part('First-visit member discount', offers.length ? `<p>Used at:</p><ul>${offers.map((s) => `<li>${esc(shopName(s))}</li>`).join('')}</ul>` : none('You have not used one.')),
    part('Haircut previews', none(previews ? `You have used ${previews} free ${previews === 1 ? 'preview' : 'previews'}. We keep the count only: never your photo or the picture.` : 'You have not used any. We never keep your photo or the picture.')),
  ].join('');
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>My ChairQueue details</title><style>
body{font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1b1b1b;background:#f5f4f0;margin:0;padding:24px 16px 48px}
main{max-width:720px;margin:auto}h1{font-size:1.8rem;line-height:1.15;margin:0 0 4px}h2{font-size:1.15rem;margin:0 0 10px}h3{font-size:1rem;margin:16px 0 6px}
section{background:#fff;border:1px solid #dedbd3;border-radius:12px;padding:16px;margin-top:14px;overflow-x:auto}p,ul{margin:0}ul{padding-left:20px}
table{width:100%;border-collapse:collapse;margin-top:6px}th,td{text-align:left;vertical-align:top;padding:8px 10px 8px 0;border-top:1px solid #ece9e2;overflow-wrap:anywhere}tr:first-child>*{border-top:0}tbody tr:first-child>*{border-top:1px solid #ece9e2}th{font-weight:600}th[scope=row]{width:42%;color:#55524b}
.note{color:#55524b;margin-top:4px}@media print{body{background:#fff;padding:0}section{break-inside:avoid}}
</style></head><body><main><h1>My ChairQueue details</h1><p class="note">Made on ${esc(date(all.exportedAt))}. This is everything held about you on ChairQueue that you can open yourself.</p>${body}<p class="note" style="margin-top:18px">You can correct or delete your details at any time on My account at chairqueue.com/account/. If you once sent us a report about a preview, ask us for a copy of it.</p></main></body></html>`;
}
