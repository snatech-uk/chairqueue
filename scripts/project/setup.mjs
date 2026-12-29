// Sets up ChairQueue's own Firebase project. Every step is skipped when it is done already, so it
// can be run again at any time. Without --write it only looks and says what it would do.
//   node scripts/project/setup.mjs --account <google account> [--write]
// Not done here: billing (Saeed's decision), pressing "Get started" once under Authentication in the
// Firebase console, the picture service's key (scripts/project/copy-key.mjs), and the server
// functions (npm run deploy:functions).
import { generateKeyPairSync } from 'node:crypto';
import { call, databases, done, FS, has, LONDON, liveRules, must, opt, PROJECT, putRules, signIn, sleep } from './google.mjs';

const write = has('--write');
const OWNERS = (opt('--owners', 'hampton-barbers')).split(',').filter(Boolean); // the shop owners' databases to make
const APIS = ['firestore', 'identitytoolkit', 'firebaserules', 'cloudfunctions', 'run', 'cloudbuild', 'artifactregistry', 'eventarc', 'cloudscheduler', 'secretmanager', 'iam', 'cloudresourcemanager', 'fcm', 'fcmregistrations'].map((a) => `${a}.googleapis.com`);
const SIGN_IN_FROM = ['localhost', `${PROJECT}.firebaseapp.com`, `${PROJECT}.web.app`, 'chairqueue.com', 'www.chairqueue.com', 'chairqueue.snatech.co.uk'];
const APPS = [['webApps', 'WEB', {}], ['androidApps', 'ANDROID', { packageName: 'com.chairqueue.app' }], ['iosApps', 'IOS', { bundleId: 'com.chairqueue.app' }]];
const FB = 'https://firebase.googleapis.com/v1beta1';
let bad = 0;
const say = (s, what) => { console.log(`${{ ok: '✓', todo: '•', bad: '✗' }[s]} ${what}`); if (s === 'bad') bad++; };
const step = async (what, fn) => { try { await fn(); } catch (e) { say('bad', `${what}: ${e.message}`); } };

await signIn();
console.log(`${PROJECT}${write ? '' : '  (LOOKING ONLY: nothing is changed)'}\n`);

const billing = await call('GET', `https://cloudbilling.googleapis.com/v1/projects/${PROJECT}/billingInfo`, undefined, null); // asked without naming the project: its own billing service is not needed for this
if (!billing.ok) throw new Error(`could not read billing: ${billing.why}`);
const paid = billing.body.billingEnabled === true;
say(paid ? 'ok' : 'bad', paid ? 'billing is on' : 'billing is off: the databases per shop owner and the server functions need it');

await step('services', async () => {
  const on = new Set();
  for (let t = ''; ;) { const p = await must('GET', `https://serviceusage.googleapis.com/v1/projects/${PROJECT}/services?filter=state:ENABLED&pageSize=200${t && `&pageToken=${t}`}`); (p.services ?? []).forEach((s) => on.add(s.config.name)); t = p.nextPageToken ?? ''; if (!t) break; }
  const off = APIS.filter((a) => !on.has(a));
  if (!off.length) return say('ok', `${APIS.length} Google services on`);
  if (!write) return say('todo', `would switch on ${off.join(', ')}`);
  const FREE = ['firestore', 'identitytoolkit', 'firebaserules', 'iam', 'cloudresourcemanager', 'fcm', 'fcmregistrations'].map((a) => `${a}.googleapis.com`);
  const now = paid ? off : off.filter((a) => FREE.includes(a));
  if (now.length) await done(await must('POST', `https://serviceusage.googleapis.com/v1/projects/${PROJECT}/services:batchEnable`, { serviceIds: now }), 'https://serviceusage.googleapis.com/v1');
  say(now.length === off.length ? 'ok' : 'bad', `${now.length} Google services switched on${now.length === off.length ? '' : `; ${off.length - now.length} wait for billing`}`);
});

for (const [kind, label, id] of APPS) await step(`${label} app`, async () => {
  const find = async () => ((await must('GET', `${FB}/projects/${PROJECT}/${kind}`)).apps ?? []).find((a) => a.state !== 'DELETED' && Object.entries(id).every(([k, v]) => a[k] === v));
  let app = await find();
  if (!app && !write) return say('todo', `${label} app: would be registered`);
  if (!app) { await done(await must('POST', `${FB}/projects/${PROJECT}/${kind}`, { displayName: 'ChairQueue', ...id }), FB); app = await find(); }
  say('ok', `${label} app registered (${app.appId})`);
});

await step('sign-in', async () => {
  const at = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config`;
  const c = await call('GET', at);
  // Starting sign-in through the API would switch the project to Identity Platform (other terms).
  if (/CONFIGURATION_NOT_FOUND/.test(c.why)) return say('bad', 'sign-in is not started: Firebase console, Authentication, "Get started", then Email/Password and Google on');
  if (!c.ok) throw new Error(c.why);
  const domains = new Set(c.body.authorizedDomains ?? []), missing = SIGN_IN_FROM.filter((d) => !domains.has(d)), email = c.body.signIn?.email?.enabled === true;
  if (email && !missing.length) say('ok', 'sign-in with email on, for ChairQueue’s addresses');
  else if (!write) say('todo', `sign-in: would ${email ? '' : 'switch on email and password, and '}allow ${missing.join(', ')}`);
  else { await must('PATCH', `${at}?updateMask=signIn.email.enabled,signIn.email.passwordRequired,authorizedDomains`, { signIn: { email: { enabled: true, passwordRequired: true } }, authorizedDomains: [...domains, ...missing] }); say('ok', 'sign-in with email on, addresses added'); }
  const g = await call('GET', `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/defaultSupportedIdpConfigs/google.com`);
  say(g.body.enabled ? 'ok' : 'bad', g.body.enabled ? 'sign-in with Google on' : 'sign-in with Google is off: Firebase console, Authentication, Sign-in method, Google, Enable, Save');
});

// Each database: in London, locked against deletion, with its rules, and backed up every Sunday (kept 14 weeks).
for (const db of ['(default)', ...OWNERS]) await step(`database ${db}`, async () => {
  const base = `${FS}/projects/${PROJECT}/databases`;
  let had = (await call('GET', `${base}/${db}`));
  if (!had.ok) {
    if (!write) return say('todo', `database ${db}: would be made in London, with rules and a weekly backup`);
    if (!paid && db !== '(default)') return say('bad', `database ${db}: waits for billing`);
    await done(await must('POST', `${base}?databaseId=${db}`, { type: 'FIRESTORE_NATIVE', locationId: LONDON, deleteProtectionState: 'DELETE_PROTECTION_ENABLED' }), FS);
    had = await call('GET', `${base}/${db}`);
  }
  if (had.body.locationId !== LONDON) return say('bad', `database ${db} is in ${had.body.locationId}, not London`);
  if (!(await liveRules(db))?.includes('rules_version')) { if (write) await putRules(db); else say('todo', `database ${db}: would get its rules`); }
  let kept = '';
  if (paid) {
    const b = await must('GET', `${base}/${db}/backupSchedules`);
    if (!b.backupSchedules?.length && write) await must('POST', `${base}/${db}/backupSchedules`, { retention: `${14 * 7 * 86_400}s`, weeklyRecurrence: { day: 'SUNDAY' } });
    kept = b.backupSchedules?.length || write ? ', weekly backup' : ', NO backup yet';
  } else kept = ', backup waits for billing';
  say('ok', `database ${db}: London${had.body.deleteProtectionState === 'DELETE_PROTECTION_ENABLED' ? ', locked against deletion' : ', NOT locked'}, rules on${kept}`);
});

// The one server function that makes databases runs as its own identity, so nothing else can.
await step('owner-maker', async () => {
  const email = `owner-maker@${PROJECT}.iam.gserviceaccount.com`, ROLES = ['roles/datastore.owner', 'roles/firebaserules.admin', 'roles/browser'];
  const had = await call('GET', `https://iam.googleapis.com/v1/projects/${PROJECT}/serviceAccounts/${email}`);
  if (!had.ok && had.status !== 404) throw new Error(had.why);
  if (!had.ok && !write) return say('todo', 'server identity owner-maker: would be made');
  if (!had.ok) { await must('POST', `https://iam.googleapis.com/v1/projects/${PROJECT}/serviceAccounts`, { accountId: 'owner-maker', serviceAccount: { displayName: 'ChairQueue: makes a database for a new shop owner' } }); await sleep(8000); }
  const crm = `https://cloudresourcemanager.googleapis.com/v1/projects/${PROJECT}`, member = `serviceAccount:${email}`;
  const policy = await must('POST', `${crm}:getIamPolicy`, { options: { requestedPolicyVersion: 3 } });
  const lacks = ROLES.filter((r) => !(policy.bindings ?? []).some((b) => b.role === r && !b.condition && b.members.includes(member)));
  if (lacks.length && !write) return say('todo', `owner-maker: would get ${lacks.join(', ')}`);
  if (lacks.length) {
    for (const role of lacks) { const b = (policy.bindings ??= []).find((x) => x.role === role && !x.condition); if (b) b.members.push(member); else policy.bindings.push({ role, members: [member] }); }
    await must('POST', `${crm}:setIamPolicy`, { policy });
  }
  say('ok', 'server identity owner-maker ready');
});

await step('secrets', async () => {
  if (!paid) return say('bad', 'keys: wait for billing');
  const SM = `https://secretmanager.googleapis.com/v1/projects/${PROJECT}/secrets`;
  const vapid = await call('GET', `${SM}/VAPID_PRIVATE/versions/latest`);
  if (vapid.ok) say('ok', 'turn-alert key is set');
  else if (!write) say('todo', 'turn-alert key: a new pair would be made');
  else {
    // A new pair for web alerts: the private half goes straight to Google's safe, the public half is printed for the code.
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), k = privateKey.export({ format: 'jwk' });
    await call('POST', `${SM}?secretId=VAPID_PRIVATE`, { replication: { userManaged: { replicas: [{ location: LONDON }] } } });
    await must('POST', `${SM}/VAPID_PRIVATE:addVersion`, { payload: { data: Buffer.from(k.d).toString('base64') } });
    say('ok', `turn-alert key made; put this public half in functions/turn-alerts.js and src/lib/push.ts: ${Buffer.concat([Buffer.from([4]), Buffer.from(k.x, 'base64url'), Buffer.from(k.y, 'base64url')]).toString('base64url')}`);
  }
  const fal = await call('GET', `${SM}/FAL_KEY/versions/latest`);
  say(fal.ok ? 'ok' : 'bad', fal.ok ? 'picture service key is set' : 'picture service key (haircut try-on) is not set yet: scripts/project/copy-key.mjs');
});
console.log(bad ? `\n${bad} thing(s) still to do.` : write ? '\nAll set.' : '\nLooked only.');
process.exit(bad ? 1 : 0);
