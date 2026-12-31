// Chapter 2: a customer joins online, and the shop sees it happen.
//   firebase emulators:exec --config firebase.alt-ports.json --only auth,firestore --project hampton-barbers \
//     "HB_AUTH=9391 HB_FS=8391 node --import ./scripts/ports.mjs scripts/video/ch02-online.mjs"
import { confirmEmail, launch, open, sleep, waitText, errs } from '../harness.mjs';
import { PHONE, rec, timeline, composePart, composeChapter, closeDrawing, prepareVoices, press, typeIn, submitForm, scrollTo, point } from './kit.mjs';
import { shops, openDesk } from './setup.mjs';

const K = 'A customer joins online';
console.log('voice lines', prepareVoices(import.meta.url));
await shops();
const browser = await launch();
const parts = [];
try {
  const D = await openDesk(browser, { walkIns: ['Tom', 'Ravi', 'Jake'], seat: 3 });
  const P = await open(await browser.createBrowserContext(), '/queue/hampton-vale/?emulator', PHONE, 'phone');
  await P.waitForSelector('[data-join]:not([disabled])', { timeout: 20000 });
  await sleep(1500);

  // ---------- part A: on the phone ----------
  {
    const T = timeline();
    const r = await rec(P, 'ch02a-phone', PHONE);
    await sleep(400);
    T.start();
    await T.beat('A customer opens the shop’s queue page, and sees the wait right now: how many people are waiting, and roughly how long it will take.',
      { kicker: K, title: 'See the wait *before leaving home*.', sub: 'Live from the shop’s own screen. No app to install.' }, async () => {
        await sleep(3500); await scrollTo(P, '[data-line]', 'center'); await sleep(2500); await P.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
      });
    await T.beat('To take a ticket, they make a free account. They only do this once.',
      { kicker: K, title: 'A free account, *made once*.' }, async () => {
        await press(P, '[data-join]');
        await P.waitForSelector('#join-dialog [data-step="signin"]:not([hidden])', { timeout: 15000 });
        await sleep(900); await press(P, '#join-dialog [data-si="mode"]');
      });
    await T.beat('An email and a password, or their Google account.', null, async () => {
      await typeIn(P, '#join-dialog [data-si-form] input[name=email]', 'sam@test.local');
      await typeIn(P, '#join-dialog [data-si-form] input[name=password]', 'test-pass-1', 40);
      await sleep(400); await point(P, '#join-dialog [data-si-form] button[type=submit]'); await submitForm(P, '#join-dialog [data-si-form]');
      await confirmEmail(P, 'sam@test.local', '#join-dialog');
      await P.waitForSelector('#join-dialog [data-step="profile"]:not([hidden])', { timeout: 15000 });
    });
    await T.beat('Then a first name and a mobile number, so the shop can reach them. Nothing else: no date of birth, no address, and no card.',
      { kicker: K, title: 'Only a *first name, email and mobile*.', sub: 'No date of birth, no address, no card details.' }, async () => {
        await typeIn(P, '[data-profile-form] input[name=name]', 'Sam');
        await typeIn(P, '[data-profile-form] input[name=mobile]', '07700 900123');
        await sleep(500); await submitForm(P, '[data-profile-form]');
        await P.waitForSelector('#join-dialog [data-step="join"]:not([hidden])', { timeout: 15000 });
      });
    await T.beat('They say how far away they are: five, ten, twenty or thirty minutes.',
      { kicker: K, title: 'How far away are you?', sub: 'The shop plans around the time the customer gives.' }, async () => {
        await sleep(800); await press(P, '#join-dialog label:has(input[name=eta][value="20"])');
      });
    await T.beat('And they get a ticket number, their place in the line, and a rough time for their turn.',
      { kicker: K, title: 'A ticket number, *a place, a time*.' }, async () => {
        await press(P, '#join-dialog [data-join-submit]');
        await P.waitForSelector('[data-ticket]:not([hidden])', { timeout: 15000 });
      });
    await T.beat('The ticket updates live, by itself. Only people in the shop are called, in number order, so it is fair to everyone.',
      { kicker: K, title: 'It updates *live*, by itself.', sub: 'Only people in the shop are called, in number order.' }, async () => {
        await sleep(2500); await scrollTo(P, '[data-line]', 'center'); await sleep(1500);
      });
    await T.wait(0.5);
    const end = T.at();
    const s = await r.stop();
    parts.push(await composePart({ id: 'ch02a', layout: 'phone', t0: T.t0, end, streams: [{ slot: 'phone', ...s }], beats: T.beats }));
  }

  // ---------- part B: the phone and the shop's desk side by side ----------
  {
    await P.evaluate(() => window.scrollTo(0, 0));
    await D.bringToFront();
    const T = timeline();
    const rd = await rec(D, 'ch02b-desk', { width: 1366, height: 800, deviceScaleFactor: 1.5 });
    const rp = await rec(P, 'ch02b-phone', PHONE);
    await sleep(400);
    T.start();
    await T.beat('The shop sees Sam straight away on its queue desk, marked as on the way, with the time they are due.',
      { kicker: K, title: 'The shop sees them *at once*.' }, async () => { await sleep(1500); await point(D, '[data-queue] .is-way'); });
    await T.beat('If Sam is held up, one tap tells the shop they are running late, and the shop gives them ten more minutes.',
      { kicker: K, title: 'Running late? *One tap.*' }, async () => { await press(P, '[data-late]'); await sleep(1200); await point(D, '[data-queue] .is-way'); });
    await T.beat('When Sam reaches the shop, they tap I’m here, and move into the line with everyone who is in the shop.',
      { kicker: K, title: 'At the shop: *I’m here*.' }, async () => {
        // The phone is at the shop's door: it shares its location, which the page checks against the shop's own.
        await P.evaluate(() => { Geolocation.prototype.getCurrentPosition = function (ok) { setTimeout(() => ok({ coords: { latitude: 52.53258, longitude: -0.27699, accuracy: 12 }, timestamp: Date.now() }), 300); }; });
        await press(P, '[data-here]'); await sleep(1500);
      });
    await T.beat('And if Sam changes their mind, they can leave the queue at any time, and everyone behind moves up.', null, async () => { await point(P, '[data-leave]', 1200); });
    await T.beat('When a barber finishes a cut, their chair is free, and the desk calls the next number in the shop.',
      { kicker: K, title: 'A chair is free: *call the next number*.' }, async () => {
        await press(D, '[data-finish="b1"]');
        await D.waitForSelector('dialog.pay[open]', { timeout: 6000 }); await sleep(500);
        await press(D, '.pay [data-svc="0"]'); await press(D, '.pay [data-pay="cash"]'); await press(D, '.pay [data-save]');
        await sleep(1500); await press(D, '[data-call="b1"]');
      });
    await T.beat('And Sam’s phone says so: it’s your turn. Come and take a seat.',
      { kicker: K, title: '“It’s your turn.”', sub: 'The ticket closes by itself when the cut is finished.' }, async () => { await waitText(P, 'body', /your turn/i, 8000); await sleep(1500); });
    await T.wait(0.6);
    const end = T.at();
    const [sd, sp] = [await rd.stop(), await rp.stop()];
    console.log('frames desk', sd.frames, 'phone', sp.frames);
    parts.push(await composePart({ id: 'ch02b', layout: 'laptop+phone', t0: T.t0, end, streams: [{ slot: 'laptop', ...sd }, { slot: 'phone', ...sp }], beats: T.beats }));
  }
  console.log(await composeChapter('ch02', 2, 'A customer *joins online*', 'Take a number from the phone. Walk in when it’s nearly your turn.', parts));
} finally {
  await browser.close();
  await closeDrawing();
}
console.log(errs.length ? `script errors:\n${errs.join('\n')}` : 'no script errors');
