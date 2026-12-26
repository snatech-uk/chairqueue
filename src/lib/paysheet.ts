// The step shown when a barber finishes a cut: what did the customer have, and did they pay
// in cash or online? It only writes the payment down. No money moves through this screen.
import { serving } from './board';
import { fetchShopMenu } from './menu';
import { dayLabel, discounted, money, penceOf, type PayMethod, type Sale, type SaleInput } from './sales';
import { loadShops, shopInfo } from './shops';
import { esc } from './store';
import type { Desk } from './desk';
import type { Visit } from './cloud';

export type Service = { name: string; price: number };
type Toast = (msg: string, action?: { label: string; run: () => void }) => void;

// The services a barber can tap: that shop's own price list (or, until it has published one,
// the default template). `fallback` is only used when the list cannot be read at all.
const lists = new Map<string, Promise<Service[]>>();
export function servicesFor(shop: string, fallback: Service[] = []): Promise<Service[]> {
  if (!lists.has(shop)) {
    lists.set(shop, fetchShopMenu(shop)
      .then((m) => m.menu.flatMap((c) => (c.items ?? []).map((i) => ({ name: String(i.name ?? '').trim(), price: penceOf(i.price) }))).filter((s) => s.name))
      .catch(() => []));
  }
  return lists.get(shop)!.then((list) => (list.length ? list : fallback));
}
// Kept for pages that warm the list up early; the payment step always asks for its own shop.
export const loadServices = async (builtIn: Service[], shop = ''): Promise<Service[]> => (shop ? servicesFor(shop, builtIn) : builtIn);

// The customer's loyalty card, for the step: stamps so far, stamps needed, and their last visit.
export type CardNote = { stamps: number; need: number; last?: Visit };
const visitLine = (v: Visit) => `${dayLabel(v.day)}: ${v.svc}${v.bn ? ` with ${v.bn}` : ''}${v.free ? ' (free)' : ''}`;

// The loyalty card part of the step: where the card stands, and the free haircut when it is full.
const cardHtml = (card: CardNote, name = '') => `${card.stamps >= card.need
  ? `<label class="pay__member pay__loyal"><input type="checkbox" data-loyal checked /><span><b>${name ? `${esc(name)}’s loyalty card is full` : 'Loyalty card full'}: this haircut is free</b><small>The dearest thing they had comes off the price. Untick to save it for next time.</small></span></label>`
  : `<p class="pay__card"><b>${name ? `${esc(name)}’s loyalty card` : 'Loyalty card'}: ${card.stamps} of ${card.need}</b><small>${card.stamps + 1 >= card.need ? 'This visit fills the card: their next haircut is free.' : 'This visit adds a stamp.'}</small></p>`}
  ${card.last ? `<p class="pay__card pay__last"><small>Last visit: ${esc(visitLine(card.last))}</small></p>` : ''}`;

// What the desk finds when it looks up a walk-in's loyalty card by mobile number.
export type FoundCard = { uid: string; name: string; card: CardNote };

// `member` is the percentage off for a member's first visit, when this customer is due one.
// `card` is their loyalty card here, when they have one. For a walk-in, `find` looks a card up
// by mobile number; the card found is left in `found.card` for the caller to stamp.
export function askPayment(opts: { title: string; services: Service[]; preset?: SaleInput; member?: number; card?: CardNote; find?: (mobile: string) => Promise<FoundCard | null>; found?: { card?: FoundCard } }): Promise<SaleInput | null> {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'pay';
    dlg.setAttribute('aria-labelledby', 'pay-title');
    dlg.innerHTML = `<form class="pay__form" novalidate>
      <h2 id="pay-title">${esc(opts.title)}</h2>
      <fieldset class="pay__set"><legend>What did they have?</legend>
        <div class="pay__svcs">${opts.services.map((s, i) => `<button type="button" data-svc="${i}" aria-pressed="false"><b>${esc(s.name)}</b><small>${money(s.price)}</small></button>`).join('')}</div>
      </fieldset>
      <div class="pay__cardbox" data-cardbox>${opts.card ? cardHtml(opts.card) : ''}${opts.find ? `<div class="pay__find" data-find-box>
        <label for="pay-find">Loyalty card? Their mobile number</label>
        <span><input id="pay-find" data-find-mobile type="tel" inputmode="tel" autocomplete="off" maxlength="20" placeholder="e.g. 07700 900123" /><button type="button" data-find>Find card</button></span>
        <small data-find-msg aria-live="polite"></small>
      </div>` : ''}</div>
      ${opts.member ? `<label class="pay__member"><input type="checkbox" data-member checked /><span><b>Member’s first visit: ${opts.member}% off</b><small>Taken off the price below. Untick if the shop is not giving it.</small></span></label>` : ''}
      <label class="pay__price">Price<span><i>£</i><input name="price" inputmode="decimal" autocomplete="off" placeholder="0" /></span></label>
      <fieldset class="pay__set"><legend>How did they pay?</legend>
        <div class="pay__how">
          <button type="button" data-pay="cash" aria-pressed="false"><b>Cash</b></button>
          <button type="button" data-pay="online" aria-pressed="false"><b>Online</b><small>card or transfer</small></button>
        </div>
      </fieldset>
      <p class="pay__err" role="alert" hidden></p>
      <div class="pay__btns">
        <button type="button" data-cancel>Cancel</button>
        <button type="button" data-free>No charge</button>
        <button type="submit" class="primary" data-save>${opts.preset ? 'Save the correction' : 'Save and finish'}</button>
      </div>
      <p class="pay__note">This only records how the customer paid. No money is taken through this screen.</p>
    </form>`;
    document.body.append(dlg);
    const priceEl = dlg.querySelector<HTMLInputElement>('input[name="price"]')!;
    const errEl = dlg.querySelector<HTMLElement>('.pay__err')!;
    const memberEl = dlg.querySelector<HTMLInputElement>('[data-member]');
    const off = () => (memberEl?.checked ? opts.member ?? 0 : 0);
    const freeCut = () => Boolean(dlg.querySelector<HTMLInputElement>('[data-loyal]')?.checked);
    // With a free haircut, the dearest thing they had is not charged.
    const total = () => {
      const prices = [...chosen].map((i) => opts.services[i].price).sort((a, b) => b - a);
      return (freeCut() ? prices.slice(1) : prices).reduce((a, x) => a + x, 0);
    };
    const chosen = new Set<number>();
    let pay: PayMethod | '' = '';
    let typed = false; // once a price is typed by hand, tapping services no longer changes it
    let done = false;
    const end = (value: SaleInput | null) => { if (done) return; done = true; resolve(value); dlg.close(); dlg.remove(); };
    const names = () => [...chosen].sort((a, b) => a - b).map((i) => opts.services[i].name).join(' + ').slice(0, 80) || 'Haircut';
    const paint = () => {
      dlg.querySelectorAll<HTMLElement>('[data-svc]').forEach((b) => b.setAttribute('aria-pressed', String(chosen.has(Number(b.dataset.svc)))));
      dlg.querySelectorAll<HTMLElement>('[data-pay]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pay === pay)));
      if (!typed) { const sum = discounted(total(), off()); priceEl.value = sum ? money(sum).slice(1).replace(/,/g, '') : ''; }
    };
    if (opts.preset) {
      const had = opts.preset.svc.split(' + ');
      opts.services.forEach((s, i) => { if (had.includes(s.name)) chosen.add(i); });
      pay = opts.preset.pay === 'none' ? '' : opts.preset.pay;
      if (opts.preset.price) { typed = true; priceEl.value = money(opts.preset.price).slice(1).replace(/,/g, ''); }
    }
    paint();
    dlg.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (e.target === dlg || t?.dataset.cancel !== undefined) return end(null);
      if (!t) return;
      errEl.hidden = true;
      if (t.dataset.svc) { const i = Number(t.dataset.svc); if (chosen.has(i)) chosen.delete(i); else chosen.add(i); paint(); }
      else if (t.dataset.pay) { pay = t.dataset.pay as PayMethod; paint(); }
      else if (t.dataset.free !== undefined) end({ svc: names(), price: 0, pay: 'none' });
      else if (t.dataset.find !== undefined) findIt();
    });
    priceEl.addEventListener('input', () => { typed = priceEl.value.trim() !== ''; errEl.hidden = true; });
    memberEl?.addEventListener('change', paint);
    dlg.addEventListener('change', (e) => { if ((e.target as HTMLElement).matches('[data-loyal]')) { typed = false; paint(); } });
    // A walk-in: look up their loyalty card by the mobile number they give.
    const findIt = async () => {
      const box = dlg.querySelector<HTMLElement>('[data-find-box]');
      const input = dlg.querySelector<HTMLInputElement>('[data-find-mobile]');
      const msg = dlg.querySelector<HTMLElement>('[data-find-msg]');
      if (!box || !input || !msg || !opts.find) return;
      msg.textContent = 'Looking…';
      const got = await opts.find(input.value).catch(() => null);
      if (done) return;
      if (!got) { msg.textContent = 'No loyalty card here under that number. Check the number, or ask them to join on their ChairQueue account.'; return; }
      if (opts.found) opts.found.card = got;
      box.outerHTML = cardHtml(got.card, got.name || 'Customer');
      typed = false;
      paint();
    };
    dlg.querySelector('[data-find-mobile]')?.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); findIt(); } });
    dlg.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      // A plain amount only: up to £999.99, with a dot or a comma before the pence.
      const typedText = priceEl.value.trim();
      const plain = /^£?\s*\d{1,3}([.,]\d{1,2})?$/.test(typedText);
      const price = plain ? penceOf(typedText.replace(',', '.')) : 0;
      // The free haircut was all they had: nothing to pay.
      if (freeCut() && chosen.size && !price && (!typedText || plain)) return end({ svc: names(), price: 0, pay: 'none', free: true });
      const problem = typedText && !plain ? 'Type the price as a number, like 17 or 17.50.'
        : !price ? 'Tap what they had or type the price. For a free cut, tap “No charge”.' : !pay ? 'Tap Cash or Online.' : '';
      if (problem) { errEl.textContent = problem; errEl.hidden = false; return; }
      end({ svc: names(), price, pay: pay as PayMethod, ...(off() ? { disc: off() } : {}), ...(freeCut() ? { free: true as const } : {}) });
    });
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); end(null); });
    dlg.tabIndex = -1; // focus lands on the step itself, not on the first service
    dlg.showModal();
    dlg.focus();
  });
}

const paid = (x: Sale) => (x.pay === 'none' ? (x.free ? 'free haircut from the loyalty card' : 'no charge') : `${money(x.price)} ${x.pay}${x.disc ? `, ${x.disc}% member discount` : ''}${x.free ? ', free haircut from the loyalty card' : ''}`);

// Used by the queue desk and the barber panel: ask what was sold and how it was paid, finish
// the cut, then offer a "Change" button for a few seconds in case of a wrong tap.
export async function finishAndPay(desk: Desk, shop: string, barberId: string, fallback: Service[], toast: Toast): Promise<void> {
  const services = await servicesFor(shop, fallback);
  const b = desk.board(shop);
  const cur = serving(b, barberId);
  const s = b.staff[barberId];
  if (!cur || !s) return;
  // A customer who joined with their account gets the shop's member discount on their first visit.
  // The desk may have been open since before the owner changed the discount: read it afresh.
  if (cur[1].src !== 'desk') await loadShops();
  const offer = shopInfo(shop).offer;
  const member = offer && cur[1].src !== 'desk' && !(await desk.memberUsed(shop, cur[0])) ? offer : 0;
  // A customer with an account may hold the shop's loyalty card: show it, and stamp it. A walk-in
  // the desk added by hand can still have one: the step offers to find it by mobile number.
  const need = shopInfo(shop).loyalty;
  const walkIn = cur[1].src === 'desk';
  const held = need && !walkIn ? await desk.loyalty(shop, cur[0]) : null;
  const card: CardNote | undefined = held ? { stamps: held.card.stamps, need, last: held.visits[0] } : undefined;
  const found: { card?: FoundCard } = {};
  const find = need && walkIn && desk.email() ? async (mobile: string): Promise<FoundCard | null> => {
    const r = await desk.findCard(shop, mobile);
    return r ? { uid: r.uid, name: r.name, card: { stamps: r.card.stamps, need, last: r.visits[0] } } : null;
  } : undefined;
  const input = await askPayment({ title: `Number ${cur[1].n} · Chair ${s.chair}${s.name ? ` · ${s.name}` : ''}`, services, member, card, find, found });
  if (!input) return;
  const holder = held ? cur[0] : found.card?.uid ?? '';
  const sale = await desk.finishSale(shop, barberId, input, input.disc ? { uid: cur[0], pct: input.disc } : undefined, holder ? { uid: holder, need } : undefined);
  if (!sale) return;
  const now = holder ? desk.lastCard() : null;
  const stamped = now ? `. Loyalty card: ${now.stamps >= need ? 'full, next haircut free' : `${now.stamps} of ${need}`}` : '';
  const tell = (x: Sale, note = '') => toast(`Number ${x.n} finished: ${paid(x)}${note}`, {
    label: 'Change',
    run: async () => {
      const again = await askPayment({ title: `Correct number ${x.n}`, services, preset: { svc: x.svc, price: x.price, pay: x.pay } });
      const fixed = again && await desk.fixSale(x, again);
      if (fixed) { if (now && fixed.svc !== x.svc) desk.fixVisit(shop, holder, x.id, fixed.svc); tell(fixed, note); }
    },
  });
  tell(sale, stamped);
}
