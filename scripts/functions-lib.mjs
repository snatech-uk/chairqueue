// Copies the queue rules (src/lib/board.ts and alerts.ts) into the cloud functions as plain
// JavaScript, so the server works out turn alerts with exactly the same code as the website.
// Run before deploying the functions (firebase.json does this) or after changing either file:
//   node scripts/functions-lib.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

mkdirSync('functions/queue', { recursive: true });
for (const name of ['board', 'alerts']) {
  const ts = readFileSync(`src/lib/${name}.ts`, 'utf8');
  const js = stripTypeScriptTypes(ts, { mode: 'transform' }).replace(/from '\.\/(\w+)\.ts'/g, "from './$1.js'");
  writeFileSync(`functions/queue/${name}.js`, `// Made by scripts/functions-lib.mjs from src/lib/${name}.ts. Do not edit: change the .ts file.\n${js}`);
}
// A new shop owner's database gets its rules from the server (functions/owners.js).
mkdirSync('functions/rules', { recursive: true });
writeFileSync('functions/rules/owner.rules', readFileSync('rules/owner.rules', 'utf8'));
console.log('functions/queue: board.js, alerts.js; functions/rules: owner.rules');
