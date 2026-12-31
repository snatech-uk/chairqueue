// Made by scripts/functions-lib.mjs from src/lib/travel.ts. Do not edit: change the .ts file.
const EARTH = 6_371_000;
export const roundPlace = (x)=>Math.round(x * 1000) / 1000;
export const isPlace = (a)=>Array.isArray(a) && a.length === 2 && a.every((n)=>typeof n === 'number' && Number.isFinite(n)) && Math.abs(a[0]) <= 90 && Math.abs(a[1]) <= 180;
export function straight(a, b) {
    const r = Math.PI / 180, x = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
    return 2 * EARTH * Math.asin(Math.sqrt(x));
}
const mins = (seconds)=>Math.max(1, Math.ceil(seconds / 60));
export function roughly(a, b) {
    const m = Math.round(straight(a, b) * 1.35);
    const near = Math.min(m, 5000), far = m - near;
    return {
        car: {
            m,
            mins: mins(120 + near / (25 / 3.6) + far / (55 / 3.6))
        },
        walk: {
            m,
            mins: mins(m / (4.8 / 3.6))
        },
        about: true
    };
}
export const milesText = (m)=>m < 300 ? `${Math.max(50, Math.round(m / 50) * 50)} metres` : `${(m / 1609.34).toFixed(m < 16_093 ? 1 : 0)} miles`;
export const tripText = (n)=>{
    const h = Math.floor(n / 60), r = n % 60;
    return h ? `${h} hr${r ? ` ${r} min` : ''}` : `${n} min`;
};
export const byText = (by)=>by === 'car' ? 'by car' : 'on foot';
export const usualBy = (t)=>t.walk.mins <= 15 ? 'walk' : 'car';
export const beThereIn = (travel, wait, early)=>Math.min(180, Math.max(1, travel + 2, Math.round(wait) - early));
