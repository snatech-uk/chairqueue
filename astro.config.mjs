// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { loadEnv } from 'vite';
import { cp, readdir, rm, writeFile } from 'node:fs/promises';

// The shops the super admin has added from the Super admin screen live in the database
// (/shops), not in src/data/site.ts. Read them now, so each gets its pages in this build.
// Shop details are public (every page reads them), so no login is needed. Without a connection
// or a project the build carries on with the shops in site.ts alone.
const env = loadEnv(process.env.NODE_ENV ?? 'production', process.cwd(), '');
async function addedShops() {
  const project = process.env.PUBLIC_FB_PROJECT_ID ?? env.PUBLIC_FB_PROJECT_ID;
  if (!project || process.env.CQ_NO_SHOP_FETCH) return [];
  try {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/shops?pageSize=300`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    /** @type {(f: any, k: string, max: number) => string} */
    const str = (f, k, max) => String(f?.[k]?.stringValue ?? '').slice(0, max);
    return ((await r.json()).documents ?? []).map((/** @type {any} */ d) => {
      const f = d.fields ?? {};
      return { id: d.name.split('/').pop(), biz: str(f, 'biz', 40), name: str(f, 'name', 40), area: str(f, 'area', 40), place: str(f, 'place', 160), phone: str(f, 'phone', 24), hours: str(f, 'hours', 200), directionsUrl: str(f, 'directionsUrl', 300), website: str(f, 'website', 200), status: str(f, 'status', 10) || 'live' };
    }).filter((/** @type {{ id: string, name: string }} */ s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id) && s.name);
  } catch (e) {
    console.warn(`[shops] Could not read the added shops (${e instanceof Error ? e.message : e}); building with the shops in site.ts only.`);
    return [];
  }
}
const added = await addedShops();
if (added.length) console.log(`[shops] ${added.length} shop record(s) read from the database.`);
// Notes which shops (and their status) this build was made with, as /cq-shops.txt, so the
// "Publish new shops" job (.github/workflows) only publishes again when that list changes.
/** @type {import('astro').AstroIntegration} */
const shopList = {
  name: 'cq-shop-list',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      if (!added.length) return;
      const lines = [...added].sort((x, y) => (x.id < y.id ? -1 : 1)).map((s) => `${s.id} ${s.status}\n`).join('');
      await writeFile(new URL('cq-shops.txt', dir), lines);
    },
  },
};

// The phone app (npm run app:build): the same pages, plus the app's own screens in src/app-pages,
// built into dist-app/ for Capacitor to put inside the app. Its first screen is the app's own
// home, and what an app does not need (the films, the website widget) is left out.
const APP = process.env.CQ_APP === '1';
/** @type {import('astro').AstroIntegration} */
const phoneApp = {
  name: 'cq-phone-app',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      if (!APP) return;
      for (const p of ['home', 'ticket', 'loyalty', 'more', 'guides']) injectRoute({ pattern: `/app/${p}`, entrypoint: `./src/app-pages/${p}.astro` });
    },
    'astro:build:done': async ({ dir }) => {
      if (!APP) return;
      await cp(new URL('app/home/index.html', dir), new URL('index.html', dir));
      for (const x of ['app/home', 'embed', 'demo', 'CNAME', 'sw.js', 'how-it-works', 'find-a-barber', 'barber-queue-system', 'book-a-demo', 'advice', 'og', 'board', 'poster', 'hampton-barbers', '.well-known', 'cq-shops.txt', 'sitemap-index.xml', 'sitemap-0.xml', 'robots.txt']) await rm(new URL(x, dir), { recursive: true, force: true });
      for (const f of await readdir(dir, { recursive: true })) if (/\.(mp4|webm|mov|vtt)$/.test(f)) await rm(new URL(f, dir));
    },
  },
};

// ChairQueue on GitHub Pages, at its own address: https://chairqueue.com/
// (public/CNAME tells GitHub Pages the address; chairqueue.co.uk and the old
// chairqueue.snatech.co.uk forward there.)
export default defineConfig({
  site: process.env.SITE_URL ?? 'https://chairqueue.com',
  base: process.env.BASE_PATH ?? '/',
  trailingSlash: 'always',
  outDir: APP ? './dist-app' : './dist',
  vite: { define: { __CQ_ADDED_SHOPS__: JSON.stringify(added), __CQ_APP__: JSON.stringify(APP) } },
  // The sitemap lists only pages that search engines may list: the same pages that do not carry
  // `noindex` (scripts/check-seo.mjs checks that the two agree).
  integrations: [shopList, phoneApp, sitemap({ filter: (page) => {
    const p = new URL(page).pathname, shop = /\/queue\/([^/]+)\/$/.exec(p)?.[1];
    if (shop) return shop !== 'app-review' && (added.find((/** @type {any} */ s) => s.id === shop)?.status ?? 'live') === 'live';
    return !/\/(admin|barber|board|poster|try|hampton-barbers|account|agreement|signin|super)\/|\/how-it-works\/shop\/|\/app\//.test(p);
  } })],
});
