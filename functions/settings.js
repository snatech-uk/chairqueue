// Reads the functions' settings files (functions/.env.hampton-barbers and .env; on the emulator
// .env.local too). Firebase gives them to a running function, but not while it is working out
// which functions there are to deploy, and that is when WALLET_APPLE=1, ASK_AI=1 and
// REVIEWS_GOOGLE=1 decide whether a function exists. index.js imports this before anything else.
// A setting that is already there wins, so the most particular file is read first.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

for (const name of [...(process.env.FUNCTIONS_EMULATOR === 'true' ? ['.env.local'] : []), '.env.hampton-barbers', '.env']) {
  const file = fileURLToPath(new URL(name, import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
}
