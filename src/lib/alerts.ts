// Turn alerts: which message, if any, a customer's phone should get about their place in the
// queue right now. Pure logic, shared by the server (which sends the messages) and the tests.
//
// A customer who turns alerts on chooses how early they want the first message (`lead`: any
// number of minutes from 1 to 180, 20 if they did not choose). They are then told, once each:
//   about <lead> minutes to go, about 10 minutes to go (only when their first alert came well
//   before that), "you're next" (first in the shop, a few minutes away), and "it's your turn"
//   (called to a chair).
// If the wait grows a lot after an alert (a barber goes on break, say), they are told the new
// wait and the 20 and 10 minute alerts can come again. Someone still on their way who is past
// the time they gave is reminded once when their place lapses.
// A customer on their way who has asked for their travel time is also told, once, when to set off
// ('go'): early enough to arrive a few minutes before their turn, or by the time their place is
// held for if that is sooner. Each message carries the distance and the time by car and on foot, and
// a phone without the lock screen card gets one with all of that as soon as they ask ('trip').
// Only the distance and the minutes are known here, never where the customer is.
// The stage names 'm20' and 'm10' are kept from when the times were fixed: 'm20' is now "the
// first alert, at the customer's own time" and 'm10' is "the 10-minute reminder".
import { clockText, ord, placeOf, GRACE_MIN, type Board } from './board.ts';
import { byText, milesText, tripText, type By } from './travel.ts';

export type Stage = 'm20' | 'm10' | 'next' | 'called' | 'later' | 'late' | 'stopped' | 'trip' | 'go';
export type Alert = { stage: Stage; title: string; body: string };
export type Plan = { send: Alert | null; sent: Stage[] };

const MIN = 60_000;
// The alerts that follow one another as a turn comes closer, in order.
const STEPS: Stage[] = ['m20', 'm10', 'next', 'called'];
// How early the first alert comes, in minutes: the customer's choice, 20 if they made none.
export const LEAD_DEFAULT = 20;
export const LEAD_MAX = 180;
export const cleanLead = (x: unknown): number => { const n = Math.round(Number(x)); return Number.isFinite(n) && n >= 1 && n <= LEAD_MAX ? n : LEAD_DEFAULT; };
// The 10-minute reminder only comes when the first alert was more than 15 minutes out.
const secondAt = (lead: number) => (lead > 15 ? 10 : 0);
// How much longer than an alert promised the wait must become before the customer is told.
const GREW_MIN = 15;
const STAGES: Stage[] = [...STEPS, 'later', 'late', 'stopped', 'trip', 'go'];

export const cleanSent = (raw: unknown): Stage[] => (Array.isArray(raw) ? raw.filter((s): s is Stage => STAGES.includes(s as Stage)) : []);
const about = (mins: number) => (mins < 10 ? Math.max(1, Math.round(mins)) : Math.round(mins / 5) * 5);

// The customer's journey: how they are travelling and the minutes that takes, then the minutes by
// car and on foot and the distance in metres. Null when they have not asked for it.
export type Trip = { mins: number; by: By; car: number; foot: number; far: number };
export function tripOf(x: { by?: unknown; car?: unknown; foot?: unknown; far?: unknown }): Trip | null {
  const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.round(v) : 0);
  const car = int(x.car), foot = int(x.foot), far = int(x.far), mins = x.by === 'car' ? car : x.by === 'walk' ? foot : 0;
  return mins && mins <= LEAD_MAX && car && foot && far ? { mins, by: x.by as By, car, foot, far } : null;
}
export const tripLine = (t: Trip) => `${milesText(t.far)} · ${tripText(t.car)} ${byText('car')} · ${tripText(t.foot)} ${byText('walk')}`;
// How many minutes before the turn to arrive.
export const EARLY_MIN = 5;
// When someone on their way should be at the shop, and when to set off for that (ms).
export function setOff(b: Board, id: string, now: number, trip: Trip | null): { by: number; leave: number } | null {
  const k = b.t[id];
  if (!trip || k?.s !== 'way') return null;
  const place = placeOf(b, id, now);
  if (!place) return null;
  const due = k.at + k.eta * MIN;
  const by = place.mins >= 0 ? Math.min(place.at - EARLY_MIN * MIN, due) : due;
  return { by, leave: by - trip.mins * MIN };
}
const journey = (t: Trip) => `${milesText(t.far)} away: ${tripText(t.car)} by car or ${tripText(t.foot)} on foot`;

export function planAlert(b: Board, id: string, now: number, sentRaw: unknown, shopName: string, leadRaw?: unknown, trip: Trip | null = null, hasCard = false): Plan {
  const sent = cleanSent(sentRaw);
  const lead = cleanLead(leadRaw), second = secondAt(lead);
  const LIMIT: Partial<Record<Stage, number>> = { m20: lead, m10: second || lead };
  const k = b.t[id];
  if (!k) return { send: null, sent };
  const shop = shopName || 'the barber';

  if (k.s === 'chair') {
    if (sent.includes('called')) return { send: null, sent };
    const s = b.staff[k.b ?? ''];
    const chair = s ? `chair ${s.chair}${s.name ? ` with ${s.name}` : ''}` : 'a free chair';
    return {
      send: { stage: 'called', title: `It’s your turn at ${shop}`, body: `Number ${k.n}: come to ${chair}. Your barber is ready for you.` },
      sent: [...new Set<Stage>([...sent, 'm20', 'm10', 'next', 'called'])],
    };
  }
  // A call that was undone puts the customer back in the line: they can be called again.
  let back = sent.includes('called') ? sent.filter((s) => s !== 'called' && s !== 'next') : sent;
  // The shop stopped the queue: say so once, and that this place is safe. If the shop opens it
  // again and stops it later, that is told again.
  if (!b.online && !back.includes('stopped')) {
    return {
      send: { stage: 'stopped', title: `${shopName || 'The barber'} has stopped the queue`, body: `Number ${k.n}: you keep your place. Nobody new can join, so ${k.s === 'way' ? 'come in as normal' : 'just stay close'}.` },
      sent: [...back, 'stopped'],
    };
  }
  if (b.online) back = back.filter((s) => s !== 'stopped');
  const place = placeOf(b, id, now);
  if (!place) return { send: null, sent: back };
  const { ahead, mins, at } = place;
  const onWay = k.s === 'way';

  // On the way and past the time they gave: say when the place lapses, once.
  const due = k.at + k.eta * MIN;
  if (onWay && now > due && !back.includes('late')) {
    return {
      send: { stage: 'late', title: `Are you nearly at ${shop}?`, body: `Number ${k.n}: your place is held until ${clockText(due + GRACE_MIN * MIN)}. Tap “I’m here” when you arrive${k.late ? '' : ', or “Running late” for a little more time'}.` },
      sent: [...back, 'late'],
    };
  }

  // Time to set off. The alerts this one overtakes count as told, so they do not follow on its heels.
  const off = setOff(b, id, now, trip);
  if (trip && off && now >= off.leave && !back.includes('go')) {
    const passed = STEPS.filter((s) => { const l = LIMIT[s]; return l !== undefined && mins >= 0 && mins <= l; });
    return {
      send: { stage: 'go', title: `Time to set off for ${shop}`, body: `Number ${k.n}: you’re ${journey(trip)}. ${mins < 0 ? 'Your place is held' : `About ${about(mins)} minutes to your turn, around ${clockText(at)}. Your place is held`} until ${clockText(due + GRACE_MIN * MIN)}. Tap “I’m here” when you arrive.` },
      sent: [...new Set<Stage>([...back, ...passed, 'go'])],
    };
  }

  // They have just asked how long it takes: the answer, on the phone, where the card does not show it.
  if (trip && off && !hasCard && !back.includes('trip') && !back.includes('go')) {
    return {
      send: { stage: 'trip', title: `Set off at about ${clockText(off.leave)} for ${shop}`, body: `Number ${k.n}: you’re ${journey(trip)}.${mins < 0 ? '' : ` About ${about(mins)} minutes to your turn, around ${clockText(at)}.`} We’ll tell you when it’s time to go.` },
      sent: [...back, 'trip'],
    };
  }

  const stage: Stage | null = ahead === 0 && !onWay && mins >= 0 && mins <= 5 ? 'next' : second && mins >= 0 && mins <= second ? 'm10' : mins >= 0 && mins <= lead ? 'm20' : null;
  const lastTop = Math.max(-1, ...back.map((s) => STEPS.indexOf(s)));

  // The wait grew well past what the last alert said: tell them, and let the alerts start over.
  const promised = lastTop >= 0 ? LIMIT[STEPS[lastTop]] : undefined;
  if (promised !== undefined && mins > promised + GREW_MIN && (stage === null || STEPS.indexOf(stage) < lastTop)) {
    return {
      send: { stage: 'later', title: `Your wait at ${shop} has changed`, body: `Number ${k.n}: it’s now about ${about(mins)} minutes, around ${clockText(at)}. We’ll tell you again when it’s nearer.` },
      sent: back.filter((s) => s === 'late' || s === 'stopped' || s === 'trip' || (s === 'go' && !(off && off.leave > now + EARLY_MIN * MIN))),
    };
  }
  if (!stage || STEPS.indexOf(stage) <= lastTop) return { send: null, sent: back };

  const line = ahead === 0 ? 'You’re first in line' : `You’re ${ord(ahead + 1)} in line`;
  const head = trip && off ? (back.includes('go') ? 'Tap “I’m here” when you arrive.' : `Set off at about ${clockText(off.leave)}. You’re ${journey(trip)}.`) : '';
  const text: Record<'m20' | 'm10' | 'next', Alert> = {
    m20: { stage: 'm20', title: mins <= 3 ? `Nearly your turn at ${shop}` : `About ${about(mins)} minutes to go at ${shop}`, body: `Number ${k.n}: ${line}. ${head || (onWay ? (mins <= 15 ? 'Time to head to the shop, and tap “I’m here” when you arrive.' : 'Start making your way soon.') : second ? 'We’ll tell you again when it’s nearer.' : 'Please stay close.')}` },
    m10: { stage: 'm10', title: mins <= 3 ? `Nearly your turn at ${shop}` : `About ${about(mins)} minutes to go at ${shop}`, body: `Number ${k.n}: ${line}. ${head || (onWay ? 'Time to head to the shop, and tap “I’m here” when you arrive.' : 'Please stay close.')}` },
    next: { stage: 'next', title: `You’re next at ${shop}`, body: `Number ${k.n}: a barber will call you in a moment.` },
  };
  // Reaching a later alert counts the earlier ones as told, so they never arrive out of order.
  const told = STEPS.slice(0, STEPS.indexOf(stage) + 1);
  return { send: text[stage], sent: [...new Set<Stage>([...back, ...told])] };
}

// ---------- the queue place on the phone's lock screen (iPhone Live Activity, Android ongoing card) ----------
// What it shows: the big line, the line under it, how many are ahead, the expected time (ms, 0
// when there is none), when to set off (ms, 0 when not known or no longer needed), how many of the
// three parts of the bar are reached (in the queue, setting off, in the shop), the distance with the
// time by car and on foot ('' when not asked for) and the stage, which picks its colour. The app draws the first one; the server sends the changes.
// ios/App/Shared/QueuePlace.swift and android's LiveCard.java hold the same fields.
export type LiveState = { headline: string; detail: string; ahead: number; turnAt: number; leaveAt: number; step: number; trip: string; stage: 'waiting' | 'go' | 'next' | 'turn' };
export function liveState(b: Board, id: string, now: number, trip: Trip | null = null): LiveState | null {
  const k = b.t[id];
  if (!k) return null;
  if (k.s === 'chair') {
    const s = b.staff[k.b ?? ''];
    return { headline: 'It’s your turn', detail: s ? `Chair ${s.chair}${s.name ? ` with ${s.name}` : ''}` : 'Come and take a seat', ahead: 0, turnAt: 0, leaveAt: 0, step: 3, trip: '', stage: 'turn' };
  }
  const p = placeOf(b, id, now);
  if (!p) return null;
  const here = k.s === 'here';
  const off = setOff(b, id, now, trip);
  const go = Boolean(off && now >= off.leave);
  const line = p.ahead === 0 ? (here ? 'You’re next' : 'First in line') : `${ord(p.ahead + 1)} in line`;
  const leaveAt = off && !go ? Math.floor(off.leave / MIN) * MIN : 0;
  return {
    headline: go ? 'Time to set off' : line,
    detail: !b.online ? 'Queue stopped, your place is safe' : here ? 'Checked in' : go ? line : leaveAt ? `Set off at about ${clockText(leaveAt)}` : 'Tap “I’m here” when you arrive',
    ahead: p.ahead, turnAt: p.mins >= 0 ? Math.round(p.at / MIN) * MIN : 0, leaveAt, step: here ? 3 : go ? 2 : 1, trip: trip && !here ? tripLine(trip) : '', stage: p.ahead === 0 && here ? 'next' : go ? 'go' : 'waiting',
  };
}
// Whether a change is worth sending: the place or stage moved, or a time by 3 minutes or more.
// While the card shows when to set off, its words hold that time, so they are compared by the time.
export const liveMoved = (was: LiveState | null, is: LiveState): boolean => {
  if (!was || was.headline !== is.headline || was.stage !== is.stage || was.step !== is.step) return true;
  if (Math.abs(was.turnAt - is.turnAt) >= 3 * MIN || Math.abs((was.leaveAt || 0) - is.leaveAt) >= 3 * MIN) return true;
  const words = (s: LiveState) => `${s.leaveAt && s.detail.startsWith('Set off ') ? '' : s.detail}|${s.trip ?? ''}`;
  return words(was) !== words(is);
};
