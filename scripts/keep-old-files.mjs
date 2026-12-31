// Keeps the scripts and styles of recent versions of the site online after a publish. Their names
// change with every version, and a phone can hold on to an older copy of a page for a while: without
// its files that page shows, but its buttons do nothing.
// Run between the build and the upload (npm run deploy and publish-new-shops.yml do):
//   node scripts/keep-old-files.mjs [folder, default dist]
// A file is kept for a week after the last version that used it. cq-files.json, published with the
// site, says when that was.
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';

const DAYS = 7;
const out = process.argv[2] ?? 'dist', now = Date.now();
const git = (...args) => execFileSync('git', args, { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const LIVE = 'refs/cq/live-site';

let live = [];
try {
  if (!process.env.CQ_LIVE_REF) git('fetch', '--depth', '1', 'origin', `+gh-pages:${LIVE}`);
  live = git('ls-tree', '-r', '--name-only', process.env.CQ_LIVE_REF ?? LIVE, '_astro/').toString().split('\n').filter((f) => /^_astro\/[\w.@-]+\.(js|css)$/.test(f));
} catch (e) {
  // Publishing still works without them: such a page reloads itself (src/layouts/Base.astro).
  console.warn(`Older files were not kept: ${String(e.stderr || e.message).trim().slice(0, 200)}`);
}
const ref = process.env.CQ_LIVE_REF ?? LIVE;
let since = {};
try { since = JSON.parse(git('show', `${ref}:cq-files.json`).toString()); } catch { /* the first publish that keeps them */ }

const kept = {};
for (const f of live) {
  if (existsSync(`${out}/${f}`)) continue;             // still in use
  const last = Number(since[f]) || now;                // in use until this publish
  if (now - last > DAYS * 86_400_000) continue;
  writeFileSync(`${out}/${f}`, git('show', `${ref}:${f}`));
  kept[f] = last;
}
writeFileSync(`${out}/cq-files.json`, JSON.stringify(kept));
console.log(`Kept ${Object.keys(kept).length} files of earlier versions.`);
