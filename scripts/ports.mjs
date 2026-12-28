// Lets the tests run on other emulator ports when another project is using the usual ones.
// Used as:  HB_AUTH=9391 HB_FS=8391 node --import ./scripts/ports.mjs scripts/test-queue.mjs
// It rewrites the tests' own requests to the emulators, and adds the ports to every page the
// tests open, so the test files themselves do not change.
import { Page } from 'puppeteer-core';

const AUTH = process.env.HB_AUTH, FS = process.env.HB_FS, FN = process.env.HB_FN;
if (AUTH && FS) {
  const swap = (u) => String(u).replace('127.0.0.1:9099', `127.0.0.1:${AUTH}`).replace('127.0.0.1:8080', `127.0.0.1:${FS}`).replace('127.0.0.1:5001', `127.0.0.1:${FN ?? 5001}`);
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => realFetch(typeof input === 'string' ? swap(input) : input, init);
  const realGoto = Page.prototype.goto;
  Page.prototype.goto = function goto(url, options) {
    return realGoto.call(this, String(url).replace('emulator=8080', `emulator=${FS}`).replace(/([?&])emulator(?=&|#|$)/, `$1emulator=${AUTH}-${FS}${FN ? `-${FN}` : ''}`), options);
  };
}
