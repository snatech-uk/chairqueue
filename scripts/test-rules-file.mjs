// The Firestore emulator uses one rules file for every database, while the real project has two:
// rules/platform.rules for the main database and rules/owner.rules for each shop owner's. This
// joins them into rules/test.rules (not kept in the repository), with every rule tied to its own
// kind of database, so the tests check exactly what is published. Run by the test commands.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const part = (file, which) => {
  const body = readFileSync(file, 'utf8').replace(/(^|\s)\/\/.*$/gm, '$1');
  const from = body.indexOf('match /databases/{database}/documents'), to = body.lastIndexOf('}');
  let n = 0;
  const tied = body.slice(from, to).replace(/allow ([a-z, ]+): if\s+([^;]+);/g, (_, what, when) => { n++; return `allow ${what}: if database ${which} '(default)' && (${when});`; });
  const all = (body.match(/\ballow\b/g) ?? []).length;
  if (n !== all) throw new Error(`${file}: ${n} of ${all} rules were read`);
  return tied;
};
const joined = `rules_version = '2';\nservice cloud.firestore {\n${part('rules/platform.rules', '==')}\n${part('rules/owner.rules', '!=')}\n}\n`;
// Left alone when nothing changed: a rewrite makes another test that is just starting reload its rules and fail.
if (!existsSync('rules/test.rules') || readFileSync('rules/test.rules', 'utf8') !== joined) writeFileSync('rules/test.rules', joined);
