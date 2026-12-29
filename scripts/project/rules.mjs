// Puts this repo's database rules live: rules/platform.rules on ChairQueue's main database and
// rules/owner.rules on every shop owner's. Without --write it only says which differ.
//   node scripts/project/rules.mjs --account <google account> [--write]
import { readFileSync } from 'node:fs';
import { databases, has, liveRules, PROJECT, putRules, rulesFile, signIn } from './google.mjs';
await signIn();
let left = 0;
for (const { id } of await databases()) {
  const same = async () => (await liveRules(id)) === readFileSync(rulesFile(id), 'utf8');
  if (await same()) { console.log(`✓ ${id}: up to date`); continue; }
  if (!has('--write')) { console.log(`• ${id}: would get ${rulesFile(id)}`); continue; }
  await putRules(id);
  const good = await same();
  if (!good) left++;
  console.log(`${good ? '✓' : '✗'} ${id}: ${good ? `now has ${rulesFile(id)}` : 'not changed'}`);
}
console.log(has('--write') ? `\n${PROJECT}: done.` : `\n${PROJECT}: looked only. Add --write to put them live.`);
process.exit(left ? 1 : 0);
