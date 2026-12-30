// Checks the built website the way a search engine meets it: node scripts/check-seo.mjs [dist folder]
// - the sitemap and the pages' own `noindex` agree
// - every listed page has one h1, its own title and description, its own address and a sharing picture
// - structured data parses, and every link and picture inside the site exists
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
const dir = process.argv[2] ?? 'dist';
const site = 'https://chairqueue.com';
const exists = (p) => stat(p).then(() => true, () => false);
const bad = [];
const fail = (page, what) => bad.push(`${page}: ${what}`);
const listed = new Set([...(await readFile(join(dir, 'sitemap-0.xml'), 'utf8')).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(site, '')));
const seen = { title: new Map(), description: new Map() };
// Not pages of the site: files copied in as they are, and the page that only forwards.
const skip = /^(embed|demo|app|hampton-barbers)\//;
for (const f of (await readdir(dir, { recursive: true })).filter((f) => f.endsWith('.html') && !skip.test(f))) {
  const html = await readFile(join(dir, f), 'utf8');
  const page = '/' + f.replace(/index\.html$/, '');
  const hidden = /<meta name="robots" content="[^"]*noindex/.test(html);
  if (hidden === listed.has(page)) fail(page, hidden ? 'in the sitemap but noindex' : 'can be listed but is not in the sitemap');
  for (const [, u] of html.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
    if (u.startsWith('//') || u.includes('__shop__')) continue; // __shop__ is filled in by the page
    if (!(await exists(join(dir, decodeURIComponent(u), u.endsWith('/') ? 'index.html' : '')))) fail(page, `broken link ${u}`);
  }
  for (const [, j] of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) try { JSON.parse(j); } catch { fail(page, 'structured data does not parse'); }
  if (hidden) continue;
  const one = (re) => html.match(re)?.[1] ?? '';
  const title = one(/<title>(.*?)<\/title>/), description = one(/<meta name="description" content="([^"]*)"/);
  for (const [k, v] of Object.entries({ title, description })) {
    if (!v) fail(page, `no ${k}`);
    else if (seen[k].has(v)) fail(page, `same ${k} as ${seen[k].get(v)}`);
    seen[k].set(v, page);
  }
  if (description.length > 165 && !page.startsWith('/queue/')) fail(page, `description is ${description.length} letters`);
  const h1 = (html.match(/<h1[\s>]/g) ?? []).length;
  if (h1 !== 1) fail(page, `${h1} h1 headings`);
  if (one(/<link rel="canonical" href="([^"]*)"/) !== site + page) fail(page, 'canonical address is not its own');
  if (!/property="og:image"/.test(html)) fail(page, 'no sharing picture');
  if (/<img(?![^>]*\balt=)/.test(html)) fail(page, 'a picture has no alt text');
  console.log(`listed  ${page}  ${title} [${title.length}/${description.length}]`);
}
for (const p of listed) if (!(await exists(join(dir, p, 'index.html')))) fail(p, 'in the sitemap but not built');
if (!(await readFile(join(dir, 'robots.txt'), 'utf8')).includes(`${site}/sitemap-index.xml`)) fail('/robots.txt', 'does not name the sitemap');
console.log(bad.length ? `\n${bad.length} problems\n${bad.join('\n')}` : '\nAll good');
process.exit(bad.length ? 1 : 0);
