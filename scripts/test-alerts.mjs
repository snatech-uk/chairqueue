// Checks the turn-alert rules on their own (no browser, no Firebase). Run: node scripts/test-alerts.mjs
import * as Q from '../src/lib/board.ts';
import { liveMoved, liveState, planAlert, setOff, tripOf } from '../src/lib/alerts.ts';

const res = [];
const ok = (c, label, detail = '') => res.push(`${c ? 'PASS' : 'FAIL'}  ${label}${!c && detail ? ': ' + detail : ''}`);
const M = 60_000;
const t0 = Date.UTC(2026, 10, 28, 11, 0); // 28 Nov 2026, 11am in London
const at = (m) => t0 + m * M;

// Three barbers, twenty-minute cuts. Six walk-ins, three of them in the chairs. Sam joins online.
const setup = () => {
  let b = Q.openToday(null, t0);
  for (const id of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6']) b = Q.addWalkIn(b, id, t0);
  for (const id of ['b1', 'b2', 'b3']) b = Q.callNext(b, id, t0);
  return Q.join(b, 'sam', t0, 20, 'web');
};
// Runs the rules as the server would: keeps what was sent, returns the alerts in order.
const run = (b, now, sent) => { const p = planAlert(b, 'sam', now, sent.list, 'Hampton Barbers'); sent.list = p.sent; return p.send; };

{
  let b = setup();
  const sent = { list: [] };
  ok(run(b, at(1), sent) === null, 'no alert while the turn is still far off');
  b = Q.arrive(b, 'sam', at(15));
  ok(run(b, at(15), sent) === null, 'arriving early sends nothing yet');
  for (const id of ['b1', 'b2', 'b3']) { b = Q.finish(b, id, at(21)); b = Q.callNext(b, id, at(21)); }
  const a20 = run(b, at(22), sent);
  ok(a20?.stage === 'm20' && /About 20 minutes to go at Hampton Barbers/.test(a20.title), 'about 20 minutes to go', JSON.stringify(a20));
  ok(/Number 7: You’re first in line/.test(a20?.body ?? ''), 'the 20-minute alert gives the number and the place', a20?.body);
  ok(run(b, at(23), sent) === null, 'the same alert is never sent twice');
  const a10 = run(b, at(32), sent);
  ok(a10?.stage === 'm10' && /About 10 minutes/.test(a10.title) && /Please stay close/.test(a10.body), 'about 10 minutes to go (in the shop)', JSON.stringify(a10));
  const nx = run(b, at(37), sent);
  ok(nx?.stage === 'next' && /You’re next at Hampton Barbers/.test(nx.title), 'you’re next, a few minutes before the turn', JSON.stringify(nx));
  b = Q.finish(b, 'b2', at(41));
  b = Q.callNext(b, 'b2', at(41));
  const call = run(b, at(41), sent);
  ok(call?.stage === 'called' && /It’s your turn/.test(call.title) && /chair 2/.test(call.body), 'it’s your turn, with the chair', JSON.stringify(call));
  ok(run(b, at(42), sent) === null, 'nothing more once in the chair');
  b = Q.uncall(b, 'sam', at(42));
  ok(!sent.list.includes('called') || run(b, at(42), sent)?.stage !== 'called', 'an undone call does not send “your turn” again');
  b = Q.callNext(b, 'b2', at(43));
  ok(run(b, at(43), sent)?.stage === 'called', 'called again after an undo: told again');
}

{
  // The wait grows after the 10-minute alert (cuts are running long today): Sam is told the
  // new wait, and the 20 and 10 minute alerts come again as the turn gets nearer.
  let b = setup();
  const sent = { list: [] };
  b = Q.arrive(b, 'sam', at(15));
  for (const id of ['b1', 'b2', 'b3']) { b = Q.finish(b, id, at(21)); b = Q.callNext(b, id, at(21)); }
  run(b, at(22), sent);
  ok(run(b, at(32), sent)?.stage === 'm10', 'the 10-minute alert first');
  b = Q.setOptions(b, { avg: 60 }, at(33));
  const later = run(b, at(33), sent);
  ok(later?.stage === 'later' && /Your wait at Hampton Barbers has changed/.test(later.title) && /now about \d+ minutes, around/.test(later.body), 'a much longer wait is told as a change', JSON.stringify(later));
  ok(!sent.list.includes('m20') && !sent.list.includes('m10'), 'after a change the 20 and 10 minute alerts can come again', sent.list.join());
  ok(run(b, at(34), sent) === null, 'the change is told once');
  let again = null;
  for (let m = 35; m < 80 && !again; m++) again = run(b, at(m), sent);
  ok(again?.stage === 'm20', 'later, about 20 minutes to go comes again', JSON.stringify(again));
}

{
  // On the way and past the time given: one reminder of when the place lapses.
  let b = Q.openToday(null, t0);
  b = Q.addWalkIn(b, 'w1', t0);
  b = Q.callNext(b, 'b1', t0);
  for (const id of ['w2', 'w3', 'w4', 'w5', 'w6']) b = Q.addWalkIn(b, id, t0);
  b = Q.join(b, 'sam', t0, 10, 'web');
  const sent = { list: ['m20', 'm10'] };
  const late = run(b, at(12), sent);
  ok(late?.stage === 'late' && /Are you nearly at Hampton Barbers/.test(late.title) && /held until 11:20 am/.test(late.body), 'late: says when the place lapses', JSON.stringify(late));
  ok(run(b, at(13), sent)?.stage !== 'late', 'the lapse reminder is sent once');
  ok(planAlert(b, 'sam', at(25), sent.list, 'X').send === null, 'a lapsed place gets no alerts');
  ok(planAlert(b, 'nobody', at(5), [], 'X').send === null, 'no ticket, no alert');
  ok(planAlert(b, 'sam', at(5), ['bogus', 3, null], 'X').sent.every((s) => typeof s === 'string' && s !== 'bogus'), 'stored values that are not alerts are ignored');
}

{
  // The customer chooses their own time for the first alert: 45 minutes (they live further away).
  // Six walk-ins ahead with three barbers and 20-minute cuts: Sam's turn is about 40 minutes off.
  const b = Q.arrive(setup(), 'sam', at(1));
  const far = planAlert(b, 'sam', at(1), [], 'Hampton Barbers', 45);
  ok(far.send?.stage === 'm20' && /About 40 minutes to go/.test(far.send.title), 'a 45-minute choice: the first alert comes about 40 minutes out', JSON.stringify(far.send));
  ok(planAlert(b, 'sam', at(1), [], 'Hampton Barbers', 20).send === null, 'the usual 20 minutes: nothing yet at about 40 minutes out');
  ok(planAlert(b, 'sam', at(1), [], 'Hampton Barbers', 90).send?.stage === 'm20', 'any time up to 3 hours can be chosen (90 minutes)');
  ok(planAlert(b, 'sam', at(1), [], 'Hampton Barbers', 999).send === null, 'an impossible choice falls back to 20 minutes');
}

{
  // A 5-minute choice: no 20 or 10 minute alerts, just one about 5 minutes out.
  let b = setup();
  b = Q.arrive(b, 'sam', at(1));
  for (const id of ['b1', 'b2', 'b3']) { b = Q.finish(b, id, at(21)); b = Q.callNext(b, id, at(21)); }
  ok(planAlert(b, 'sam', at(22), [], 'Hampton Barbers', 5).send === null, 'a 5-minute choice: nothing at about 20 minutes out');
  ok(planAlert(b, 'sam', at(32), [], 'Hampton Barbers', 5).send === null, 'a 5-minute choice: nothing at about 10 minutes out');
  const close = planAlert(b, 'sam', at(37), [], 'Hampton Barbers', 5).send;
  ok(close !== null, 'a 5-minute choice: one alert near the turn', JSON.stringify(close));
}

{
  // Travel time. Sam is 20 minutes away by car, said 60 minutes, and the turn is about 40 minutes off.
  let b = Q.openToday(null, t0);
  for (const id of ['w1', 'w2', 'w3', 'w4', 'w5', 'w6']) b = Q.addWalkIn(b, id, t0);
  for (const id of ['b1', 'b2', 'b3']) b = Q.callNext(b, id, t0);
  b = Q.join(b, 'sam', t0, 35, 'web');
  const trip = (n, by) => tripOf({ by, car: by === 'car' ? n : 5, foot: by === 'walk' ? n : 90, far: 3219 });
  const car = trip(20, 'car');
  const plan = (m, sent = [], trip = car, board = b) => planAlert(board, 'sam', at(m), sent, 'Hampton Barbers', 20, trip, true);
  const off = setOff(b, 'sam', at(1), car);
  ok(off.by <= at(35) && off.by === Math.min(Q.placeOf(b, 'sam', at(1)).at - 5 * M, at(35)) && off.by - off.leave === 20 * M, 'set off 20 minutes before being due there', JSON.stringify(off));
  const leave = Math.ceil((off.leave - t0) / M);
  ok(plan(leave - 2).send?.stage !== 'go', 'not told to set off early');
  const go = plan(leave);
  ok(go.send?.stage === 'go' && /^Time to set off for Hampton Barbers$/.test(go.send.title) && /2\.0 miles away: 20 min by car or 1 hr 30 min on foot\. About \d+ minutes to your turn, around/.test(go.send.body) && /held until 11:45 am/.test(go.send.body), 'told to set off, with the journey and how long the place is held', JSON.stringify(go));
  ok(plan(leave + 1, go.sent).send?.stage !== 'go', 'told once');
  ok(plan(leave, [], null).send?.stage !== 'go', 'no travel time, no such alert');
  ok(plan(leave, [], car, Q.arrive(b, 'sam', at(leave))).send?.stage !== 'go', 'already in the shop: not told to set off');
  ok(plan(1, [], trip(35, 'walk')).send?.stage === 'go' && /on foot/.test(plan(1, [], trip(35, 'walk')).send.body), 'too far to wait: told straight away');
  const m20 = planAlert(b, 'sam', at(12), [], 'Hampton Barbers', 30, trip(8, 'car'), true);
  ok(m20.send?.stage === 'm20' && /Set off at about 11:\d\d am\. You’re 2\.0 miles away: 8 min by car or/.test(m20.send.body), 'the first alert says when to set off', JSON.stringify(m20.send));
  ok(trip(0, 'car') === null && trip(181, 'car') === null && trip(10, 'bus') === null && tripOf({}) === null, 'stored values that are not a journey are ignored');

  const early = liveState(b, 'sam', at(1), car), now = liveState(b, 'sam', at(leave), car);
  ok(early.stage === 'waiting' && early.step === 1 && early.leaveAt > 0 && /^Set off at about 11:\d\d am$/.test(early.detail) && early.trip === '2.0 miles · 20 min by car · 1 hr 30 min on foot', 'the card says when to set off', JSON.stringify(early));
  ok(now.stage === 'go' && now.step === 2 && now.headline === 'Time to set off' && now.leaveAt === 0, 'then that it is time', JSON.stringify(now));
  ok(liveState(Q.arrive(b, 'sam', at(5)), 'sam', at(5), car).step === 3, 'then that they are in the shop');
  ok(!liveMoved(early, { ...early, leaveAt: early.leaveAt + M, detail: early.detail.replace(/\d\d am/, '59 am') }) && liveMoved(early, { ...early, leaveAt: early.leaveAt + 3 * M }), 'the card is only redrawn when the time moves by 3 minutes');
  ok(liveMoved({ headline: early.headline, detail: 'x', ahead: 1, turnAt: early.turnAt, stage: 'waiting' }, early), 'a card noted by the last version is redrawn');
  const first = planAlert(b, 'sam', at(1), [], 'Hampton Barbers', 20, car);
  ok(first.send?.stage === 'trip' && /^Set off at about 11:\d\d am for/.test(first.send.title) && /2\.0 miles away: 20 min by car or 1 hr 30 min on foot\. About \d+ minutes to your turn/.test(first.send.body), 'no card on this phone: a message with the distance, both times and the time left', JSON.stringify(first.send));
  ok(planAlert(b, 'sam', at(2), first.sent, 'Hampton Barbers', 20, car).send === null, 'sent once');
  // If the queue moves on slowly after they were told, they are not told to set off again and again.
  let sent = [], told = 0;
  for (let m = 0; m < 45; m++) { const p = plan(m, sent); sent = p.sent; if (p.send?.stage === 'go') told++; }
  ok(told === 1, 'over the whole wait, told to set off exactly once', String(told));
}

{
  const { roughly, roundPlace, milesText, tripText, usualBy, beThereIn, isPlace } = await import('../src/lib/travel.ts');
  const shop = [52.5325525, -0.2769699];
  const near = roughly([52.537, -0.277], shop), far = roughly([52.75, -0.4], shop);
  ok(near.walk.mins >= 6 && near.walk.mins <= 12 && usualBy(near) === 'walk', 'half a kilometre: a few minutes on foot', JSON.stringify(near));
  ok(far.car.mins > 25 && far.car.mins < 60 && usualBy(far) === 'car' && far.about, 'the next town: by car, marked as rough', JSON.stringify(far));
  ok(roundPlace(52.5325525) === 52.533, 'a place is rounded to about 100 metres');
  ok(tripText(75) === '1 hr 15 min' && tripText(60) === '1 hr' && tripText(8) === '8 min' && milesText(120) === '100 metres' && milesText(3219) === '2.0 miles', 'times and distances read well');
  ok(beThereIn(10, 50, 5) === 45 && beThereIn(30, 10, 5) === 32 && beThereIn(170, 500, 5) === 180, 'arrive a little before the turn, but never sooner than the journey allows');
  ok(!isPlace([91, 0]) && !isPlace(['1', 2]) && !isPlace(null) && isPlace(shop), 'only a real place is accepted');
}

console.log(res.join('\n'));
console.log(`\n${res.filter((r) => r.startsWith('PASS')).length} of ${res.length} passed`);
process.exit(res.some((r) => !r.startsWith('PASS')) ? 1 : 0);
