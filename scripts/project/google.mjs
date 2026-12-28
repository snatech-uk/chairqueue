// Talks to Google as the account signed in to the Firebase CLI on this computer. No key or
// password is kept in this repo or printed.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
export const opt = (name, or) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : or; };
export const has = (name) => args.includes(name);
export const PROJECT = opt('--project', 'chairqueue');
export const LONDON = 'europe-west2';
export const FS = 'https://firestore.googleapis.com/v1', RULES = 'https://firebaserules.googleapis.com/v1';

let token = '';
export async function signIn(account = opt('--account')) {
  if (!account) throw new Error('Say which Google account: --account <address signed in to the Firebase CLI>');
  const cli = createRequire(import.meta.url)(join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'firebase-tools/lib/auth.js'));
  const who = cli.findAccountByEmail(account);
  if (!who) throw new Error('That Google account is not signed in to the Firebase CLI on this computer.');
  token = (await cli.getAccessToken(who.tokens.refresh_token, ['email', 'openid', 'https://www.googleapis.com/auth/cloud-platform', 'https://www.googleapis.com/auth/firebase'])).access_token;
}
export async function call(method, url, body, project = PROJECT) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(project ? { 'x-goog-user-project': project } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await r.text();
  let j; try { j = text ? JSON.parse(text) : {}; } catch { j = { raw: text.slice(0, 200) }; }
  return { ok: r.ok, status: r.status, body: j, why: r.ok ? '' : String(j.error?.message ?? text).slice(0, 300) };
}
export async function must(method, url, body, project) {
  const r = await call(method, url, body, project);
  if (!r.ok) throw new Error(`${method} ${url.split('?')[0]}: ${r.status} ${r.why}`);
  return r.body;
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Waits for a long job at Google; `base` is the service it runs on.
export async function done(op, base, project) {
  for (let i = 0; i < 100 && op?.name && !op.done; i++) { await sleep(2000); op = await must('GET', `${base}/${op.name}`, null, project); }
  if (op?.error) throw new Error(op.error.message);
  return op?.response ?? op;
}
export const rulesFile = (db) => (db === '(default)' ? 'rules/platform.rules' : 'rules/owner.rules');
// Puts the rules in this repo on one database.
export async function putRules(db, project = PROJECT) {
  const number = (await must('GET', `https://firebase.googleapis.com/v1beta1/projects/${project}`)).projectNumber;
  const content = readFileSync(rulesFile(db), 'utf8');
  const set = await must('POST', `${RULES}/projects/${project}/rulesets`, { source: { files: [{ name: rulesFile(db), content }] }, attachment_point: `firestore.googleapis.com/projects/${number}/databases/${db}` });
  const name = `projects/${project}/releases/cloud.firestore${db === '(default)' ? '' : `/${db}`}`;
  const had = await call('PATCH', `${RULES}/${name}`, { release: { name, rulesetName: set.name } });
  if (had.status === 404) await must('POST', `${RULES}/projects/${project}/releases`, { name, rulesetName: set.name });
  else if (!had.ok) throw new Error(`rules on ${db}: ${had.why}`);
}
// The rules a database is using now, or null.
export async function liveRules(db, project = PROJECT) {
  const r = await call('GET', `${RULES}/projects/${project}/releases/cloud.firestore${db === '(default)' ? '' : `/${db}`}`);
  if (!r.ok) return null;
  return (await must('GET', `${RULES}/${r.body.rulesetName}`)).source.files.map((f) => f.content).join('\n');
}
export const databases = async (project = PROJECT) => ((await must('GET', `${FS}/projects/${project}/databases`)).databases ?? []).map((d) => ({ ...d, id: d.name.split('/').pop() }));
