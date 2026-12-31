// How long it takes a customer to reach the shop, by car and on foot. Pure logic, shared by the
// website, the app and the server (functions/travel.js, which asks Google for the real routes).
//
// Where the customer is: read from the phone only when they ask, rounded to about 100 metres
// before it leaves the phone, used for one answer and never stored. What ChairQueue keeps, until
// the ticket closes, is only the distance, the minutes by car and on foot, and which they chose.
export type By = 'car' | 'walk';
export type Leg = { mins: number; m: number };
// `about`: worked out from the straight-line distance, because the map service gave no answer.
export type Travel = { car: Leg; walk: Leg; about: boolean };

const EARTH = 6_371_000;
export const roundPlace = (x: number) => Math.round(x * 1000) / 1000;
export const isPlace = (a: unknown): a is [number, number] => Array.isArray(a) && a.length === 2 && a.every((n) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(a[0]) <= 90 && Math.abs(a[1]) <= 180;
export function straight(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180, x = Math.sin(((b[0] - a[0]) * r) / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(((b[1] - a[1]) * r) / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.sqrt(x));
}
const mins = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));
// Roads are longer than a straight line (about a third more). Driving: 25 km/h for the first 5 km,
// then 55 km/h, and 2 minutes to get going. Walking: 4.8 km/h.
export function roughly(a: [number, number], b: [number, number]): Travel {
  const m = Math.round(straight(a, b) * 1.35);
  const near = Math.min(m, 5000), far = m - near;
  return { car: { m, mins: mins(120 + near / (25 / 3.6) + far / (55 / 3.6)) }, walk: { m, mins: mins(m / (4.8 / 3.6)) }, about: true };
}

export const milesText = (m: number) => (m < 300 ? `${Math.max(50, Math.round(m / 50) * 50)} metres` : `${(m / 1609.34).toFixed(m < 16_093 ? 1 : 0)} miles`);
export const tripText = (n: number) => { const h = Math.floor(n / 60), r = n % 60; return h ? `${h} hr${r ? ` ${r} min` : ''}` : `${n} min`; };
export const byText = (by: By) => (by === 'car' ? 'by car' : 'on foot');
// Someone a short walk away most likely walks; the customer can change it.
export const usualBy = (t: Travel): By => (t.walk.mins <= 15 ? 'walk' : 'car');
// How many minutes from now to be at the shop: a little before the turn, but never sooner than
// the journey allows. Up to the 3 hours a place can be held for.
export const beThereIn = (travel: number, wait: number, early: number) => Math.min(180, Math.max(1, travel + 2, Math.round(wait) - early));
