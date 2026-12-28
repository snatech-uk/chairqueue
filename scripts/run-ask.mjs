// Runs scripts/test-ask.mjs against the Firebase emulators with Ask AI and Google reviews switched
// on. They are switched on by settings files next to the functions, so this uses a throwaway copy
// of the functions: a developer's own functions/.env.local and .secret.local are never touched.
import { cpSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = process.cwd(), dir = mkdtempSync(path.join(tmpdir(), 'cq-ask-'));
try {
  cpSync('functions', path.join(dir, 'functions'), { recursive: true, filter: (f) => !/node_modules|\.local$|\.env/.test(path.relative(here, f)) });
  symlinkSync(path.join(here, 'functions/node_modules'), path.join(dir, 'functions/node_modules'));
  cpSync('firestore.rules', path.join(dir, 'firestore.rules'));
  writeFileSync(path.join(dir, 'functions/.env.local'), 'ASK_AI=1\nCLAUDE_URL=http://127.0.0.1:5898\nREVIEWS_GOOGLE=1\nGOOGLE_URL=http://127.0.0.1:5897\n');
  writeFileSync(path.join(dir, 'functions/.secret.local'), 'ANTHROPIC_API_KEY=test-key\nGOOGLE_REVIEWS={"client_id":"cid","client_secret":"test-secret"}\nFAL_KEY=x\nVAPID_PRIVATE=x\n');
  const at = (port) => ({ host: '127.0.0.1', port });
  writeFileSync(path.join(dir, 'firebase.json'), JSON.stringify({ firestore: { rules: 'firestore.rules' }, functions: [{ source: 'functions', codebase: 'default' }], emulators: { auth: at(9099), firestore: at(8080), functions: at(5001), ui: { enabled: false } } }));
  const test = `cd "${here}" && node scripts/test-ask.mjs`;
  const r = spawnSync('firebase', ['emulators:exec', '--only', 'auth,firestore,functions', '--project', 'hampton-barbers', test], {
    cwd: dir, stdio: 'inherit', env: { HB_DIST: 'dist-test', HB_ORIGIN: 'http://127.0.0.1:4599', ...process.env },
  });
  process.exitCode = r.status ?? 1;
} finally { rmSync(dir, { recursive: true, force: true }); }
