// What the Ask AI and Google reviews screens share: signing in, which shops this person may use
// the screen for, and the shop picker. The site header works out who is signed in (and "View as")
// and tells the page with a 'cq-access' event.
import { shopsWith, type Access, type Extra } from './access';
import { knownShopIds, loadShops, shopName } from './shops';
import { signInHtml, wireSignIn } from './signin';
import { CONNECTED, esc } from './store';

export type Place = { x: Access; shop: string }; // shop '' = every shop (the super admin only)

// `allShops`: the super admin may use it at every shop, switched on or not, and for all at once.
export function openTool(root: HTMLElement, feature: Extra, o: { allShops: boolean; off: string; signIn: string }, start: (p: Place) => void) {
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const account = $('[data-account]'), body = $('[data-body]'), pick = $<HTMLSelectElement>('[data-shop-pick]');
  const only = (html: string) => { body.hidden = true; account.hidden = false; account.innerHTML = html; };
  if (!CONNECTED) { only('<p><strong>Not connected.</strong> This screen needs ChairQueue’s online service.</p>'); return; }
  wireSignIn(account, { formId: 'tool-signin' });
  let x: Access | null = null, begun = '';
  const go = (shop: string) => { if (x) start({ x, shop }); };
  pick.addEventListener('change', () => go(pick.value));

  document.addEventListener('cq-access', async (e) => {
    x = (e as CustomEvent<Access>).detail;
    const key = `${x.kind}|${x.uid}|${x.shop}`;
    if (key === begun) return;
    begun = key;
    if (x.kind !== 'owner' && x.kind !== 'super') { only(''); account.hidden = true; return; } // the header says who the page is for
    await loadShops(); // the switches as they are now, not as this device last saw them
    if (begun !== key) return;
    const every = x.kind === 'super' && o.allShops;
    const shops = every ? knownShopIds() : shopsWith(x, feature);
    if (!shops.length) { only(`<p><strong>${esc(x.kind === 'super' ? 'No shop has this switched on yet.' : 'This is not switched on for your shop.')}</strong> ${esc(x.kind === 'super' ? 'Switch it on under Shops, “Features, offers and details”.' : o.off)}</p>`); return; }
    const asked = new URLSearchParams(location.search).get('shop') ?? '';
    // A shop that does not exist is said to be missing; another shop is never opened in its place.
    if (asked && every && !shops.includes(asked)) { only('<p><strong>Shop not found.</strong> ChairQueue could not find the shop this link is for. Check the link and try again.</p>'); return; }
    pick.innerHTML = `${every ? '<option value="">All shops</option>' : ''}${shops.map((id) => `<option value="${esc(id)}">${esc(shopName(id))}</option>`).join('')}`;
    // The super admin's Ask AI starts on every shop; otherwise the shop in the address, or their own.
    pick.value = shops.includes(asked) ? asked : every ? '' : shops.includes(x.shop) ? x.shop : shops[0];
    $('[data-shop-row]').hidden = pick.options.length < 2;
    account.hidden = true;
    body.hidden = false;
    go(pick.value);
  });
  import('./cloud').then((cloud) => cloud.onAccount((a) => {
    if (a) { if (!begun) only('<p>Checking this login…</p>'); return; }
    begun = '';
    only(`<b class="ai__title">${esc(o.signIn)}</b>${signInHtml({ formId: 'tool-signin' })}`);
  }));
}
export const setShop = (root: HTMLElement, shop: string) => { root.querySelector<HTMLSelectElement>('[data-shop-pick]')!.value = shop; };
