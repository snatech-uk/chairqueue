// Runs scripts/ask-questions.mjs against the Firebase emulators with Ask AI switched on, using a
// throwaway copy of the functions (as scripts/run-ask.mjs does), so nothing real is touched and a
// developer's own functions/.env.local and .secret.local are left alone.
//   ANTHROPIC_API_KEY=… node scripts/run-questions.mjs     asks the real AI service (about 30 questions)
//   ASK_AI_LISTS=1 …                                      also tries the cards with several changes
//   node scripts/run-questions.mjs                         a stand-in answers: checks the set-up only
// The key is read from the environment and is never written into this folder.
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = process.cwd(), dir = mkdtempSync(path.join(tmpdir(), 'cq-questions-'));
try {
  cpSync('functions', path.join(dir, 'functions'), { recursive: true, filter: (f) => !/node_modules|\.local$|\.env/.test(path.relative(here, f)) });
  symlinkSync(path.join(here, 'functions/node_modules'), path.join(dir, 'functions/node_modules'));
  mkdirSync(path.join(dir, 'rules'));
  cpSync('rules/test.rules', path.join(dir, 'rules/test.rules'));
  // The functions talk to the relay in ask-questions.mjs, which holds the real key; they get a dummy.
  writeFileSync(path.join(dir, 'functions/.env.local'), `ASK_AI=1\n${process.env.ASK_AI_LISTS === '1' ? 'ASK_AI_LISTS=1\n' : ''}CLAUDE_URL=http://127.0.0.1:5896\n`);
  writeFileSync(path.join(dir, 'functions/.secret.local'), 'ANTHROPIC_API_KEY=held-by-the-relay\nFAL_KEY=x\nVAPID_PRIVATE=x\n');
  cpSync('firebase.test.json', path.join(dir, 'firebase.json'));
  const r = spawnSync('firebase', ['emulators:exec', '--only', 'auth,firestore,functions', '--project', 'demo-chairqueue', `cd "${here}" && node scripts/ask-questions.mjs`], { cwd: dir, stdio: 'inherit', env: process.env });
  process.exitCode = r.status ?? 1;
} finally { rmSync(dir, { recursive: true, force: true }); }
