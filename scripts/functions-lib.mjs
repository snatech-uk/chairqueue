// Copies the queue rules (src/lib/board.ts, travel.ts and alerts.ts), the takings sums (sales.ts) and the
// staff guide into the cloud functions as plain JavaScript, so turn alerts and Ask AI work with
// exactly the same code and words as the website.
// Run before deploying the functions (firebase.json does this) or after changing any of them:
//   node scripts/functions-lib.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { menu } from '../src/data/site.ts';

mkdirSync('functions/queue', { recursive: true });
for (const name of ['board', 'travel', 'alerts', 'sales']) {
  const ts = readFileSync(`src/lib/${name}.ts`, 'utf8');
  const js = stripTypeScriptTypes(ts, { mode: 'transform' }).replace(/from '\.\/(\w+)\.ts'/g, "from './$1.js'");
  writeFileSync(`functions/queue/${name}.js`, `// Made by scripts/functions-lib.mjs from src/lib/${name}.ts. Do not edit: change the .ts file.\n${js}`);
}
// The guide names the first shop in its examples; Ask AI serves every shop, so it says "your shop".
const guide = stripTypeScriptTypes(readFileSync('src/data/guides.ts', 'utf8'), { mode: 'transform' });
const alone = guide.replace(/^import \{ shops \} from '\.\/site';$/m, "const shops = [{ name: 'your shop' }];");
if (alone === guide) throw new Error('src/data/guides.ts no longer imports shops the way this script expects');
writeFileSync('functions/queue/guides.js', `// Made by scripts/functions-lib.mjs from src/data/guides.ts. Do not edit: change the .ts file.\n${alone}`);
// The price list a shop starts from until it publishes its own, so Ask AI splits a sale as Reports does.
writeFileSync('functions/queue/menu.js', `// Made by scripts/functions-lib.mjs from src/data/site.ts. Do not edit: change the .ts file.\nexport const menu = ${JSON.stringify(menu.map((c) => ({ name: c.name, items: c.items.map((i) => ({ name: i.name, price: i.price })) })))};\n`);
// A new shop owner's database gets its rules from the server (functions/owners.js).
mkdirSync('functions/rules', { recursive: true });
writeFileSync('functions/rules/owner.rules', readFileSync('rules/owner.rules', 'utf8'));
console.log('functions/queue: board.js, travel.js, alerts.js, sales.js, guides.js; functions/rules: owner.rules');
