// Made by scripts/functions-lib.mjs from src/lib/sales.ts. Do not edit: change the .ts file.
import { barberLabel, serving, QueueError } from './board.js';
const MIN = 60_000;
const int = (v, lo, hi, d)=>{
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
export const penceOf = (text)=>Math.max(0, Math.round(parseFloat(String(text ?? '').replace(/[^0-9.]/g, '')) * 100) || 0);
export const money = (pence)=>`£${(pence / 100).toLocaleString('en-GB', {
        minimumFractionDigits: pence % 100 ? 2 : 0,
        maximumFractionDigits: 2
    })}`;
const toDate = (day)=>new Date(`${day}T12:00:00Z`);
const toDay = (d)=>d.toISOString().slice(0, 10);
export const addDays = (day, n)=>{
    const d = toDate(day);
    d.setUTCDate(d.getUTCDate() + n);
    return toDay(d);
};
const fmt = (o)=>{
    const f = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        ...o
    });
    return {
        format: (d)=>f.format(d).replace(/,/g, '')
    };
};
const LONG = fmt({
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
});
const SHORT = fmt({
    weekday: 'short',
    day: 'numeric',
    month: 'short'
});
const MONTH = fmt({
    month: 'long',
    year: 'numeric'
});
export const dayLabel = (day)=>SHORT.format(toDate(day));
export function period(kind, day) {
    if (kind === 'day') return {
        from: day,
        to: day,
        label: LONG.format(toDate(day))
    };
    if (kind === 'week') {
        const from = addDays(day, -((toDate(day).getUTCDay() + 6) % 7));
        return {
            from,
            to: addDays(from, 6),
            label: `${SHORT.format(toDate(from))} to ${SHORT.format(toDate(addDays(from, 6)))}`
        };
    }
    const from = `${day.slice(0, 8)}01`;
    const end = toDate(from);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    return {
        from,
        to: toDay(end),
        label: MONTH.format(toDate(from))
    };
}
export function shiftPeriod(kind, day, dir) {
    if (kind !== 'month') return addDays(day, (kind === 'week' ? 7 : 1) * dir);
    const d = toDate(`${day.slice(0, 8)}15`);
    d.setUTCMonth(d.getUTCMonth() + dir);
    return `${toDay(d).slice(0, 8)}01`;
}
export function saleFor(b, shop, barberId, now, input) {
    const cur = serving(b, barberId);
    const s = b.staff[barberId];
    if (!cur || !s) throw new QueueError('none');
    const k = cur[1];
    const called = k.ct ?? now;
    return {
        shop,
        day: b.day,
        at: now,
        b: barberId,
        bn: barberLabel(s),
        chair: s.chair,
        n: k.n,
        src: k.src,
        ...cleanInput(input),
        wait: int((called - (k.arr ?? k.at)) / MIN, 0, 600, 0),
        mins: int((now - called) / MIN, 0, 600, 0)
    };
}
export function cleanInput(input) {
    const pay = input.pay === 'cash' || input.pay === 'online' ? input.pay : 'none';
    const disc = pay === 'none' ? 0 : int(input.disc, 0, 50, 0);
    return {
        svc: String(input.svc || 'Haircut').trim().slice(0, 80),
        price: pay === 'none' ? 0 : int(input.price, 0, 100_000, 0),
        pay,
        ...disc ? {
            disc
        } : {},
        ...input.free === true ? {
            free: true
        } : {}
    };
}
export function cleanSale(raw, id) {
    const r = raw && typeof raw === 'object' ? raw : null;
    if (!r || typeof r.day !== 'string' || typeof r.b !== 'string') return null;
    const sale = {
        id,
        shop: String(r.shop ?? ''),
        day: r.day.slice(0, 10),
        at: int(r.at, 0, 9e15, 0),
        b: r.b,
        bn: String(r.bn ?? '').slice(0, 30),
        chair: int(r.chair, 1, 30, 1),
        n: int(r.n, 1, 9999, 1),
        src: r.src === 'web' || r.src === 'qr' ? r.src : 'desk',
        ...cleanInput({
            svc: String(r.svc ?? ''),
            price: Number(r.price),
            pay: r.pay,
            disc: Number(r.disc),
            ...r.free === true ? {
                free: true
            } : {}
        }),
        wait: int(r.wait, 0, 600, 0),
        mins: int(r.mins, 0, 600, 0)
    };
    if (typeof r.by === 'string') sale.by = r.by;
    const was = r.was;
    if (was && typeof was === 'object') sale.was = cleanInput({
        svc: String(was.svc ?? ''),
        price: Number(was.price),
        pay: was.pay
    });
    const v = r.void;
    if (v && typeof v === 'object') sale.void = {
        at: int(v.at, 0, 9e15, 0),
        why: String(v.why ?? '').slice(0, 120)
    };
    return sale;
}
export function cleanRules(raw) {
    const out = {};
    for (const [id, list] of Object.entries(raw && typeof raw === 'object' ? raw : {})){
        if (!Array.isArray(list)) continue;
        out[id] = list.filter((x)=>x && typeof x.from === 'string').map((x)=>({
                from: String(x.from).slice(0, 10),
                pct: int(x.pct, 0, 100, 0)
            })).sort((x, y)=>x.from.localeCompare(y.from)).slice(-40);
    }
    return out;
}
export function pctFor(rules, barberId, day) {
    let pct = null;
    for (const r of rules?.[barberId] ?? [])if (r.from <= day) pct = r.pct;
    return pct;
}
export function setPct(rules, barberId, from, pct) {
    const list = (rules[barberId] ?? []).filter((r)=>r.from !== from);
    return cleanRules({
        ...rules,
        [barberId]: [
            ...list,
            {
                from,
                pct
            }
        ]
    });
}
export const shareOf = (price, pct)=>pct === null ? 0 : Math.round(price * pct / 100);
const row = (key, label)=>({
        key,
        label,
        count: 0,
        total: 0,
        cash: 0,
        online: 0,
        barber: 0,
        shop: 0,
        wait: 0,
        mins: 0,
        pct: null
    });
export const pricesOf = (list)=>Object.fromEntries(list.map((x)=>[
            x.name,
            x.price
        ]));
export const menuPrices = (cats)=>pricesOf(cats.flatMap((c)=>(c?.items ?? []).map((i)=>({
                name: String(i?.name ?? '').trim(),
                price: penceOf(i?.price)
            }))).filter((x)=>x.name));
export function splitSale(s, list = {}) {
    const names = s.svc.split(' + ');
    const known = names.map((n)=>Object.hasOwn(list, n) ? list[n] : null);
    const off = 1 - (s.disc ?? 0) / 100;
    const sum = known.reduce((a, x)=>a + (x ?? 0) * off, 0), missing = known.filter((x)=>x === null).length;
    let weights = names.map(()=>1);
    if (!missing && sum > 0) {
        weights = known.map((x)=>x);
        if (s.free && names.length > 1) weights[weights.indexOf(Math.max(...weights))] = 0;
    } else if (missing && missing < names.length && sum < s.price) weights = known.map((x)=>x === null ? (s.price - sum) / missing : x * off);
    const all = weights.reduce((a, x)=>a + x, 0) || 1;
    let given = 0, soFar = 0;
    return names.map((name, i)=>{
        soFar += weights[i];
        const upTo = i === names.length - 1 ? s.price : Math.round(s.price * soFar / all);
        const price = upTo - given;
        given = upTo;
        return {
            name,
            price
        };
    });
}
export function summarize(sales, rules, prices = {}) {
    const all = row('all', 'All');
    const barbers = new Map(), days = new Map(), services = new Map();
    const seen = new Map();
    let voided = 0, free = 0;
    for (const s of [
        ...sales
    ].sort((x, y)=>x.at - y.at)){
        if (s.void) {
            voided++;
            continue;
        }
        if (s.pay === 'none') free++;
        const pct = pctFor(rules[s.shop], s.b, s.day);
        const share = shareOf(s.price, pct);
        const bKey = `${s.shop}/${s.b}`;
        if (!barbers.has(bKey)) barbers.set(bKey, row(bKey, s.bn));
        if (!days.has(s.day)) days.set(s.day, row(s.day, dayLabel(s.day)));
        barbers.get(bKey).label = s.bn;
        (seen.get(bKey) ?? seen.set(bKey, new Set()).get(bKey)).add(pct);
        for (const r of [
            all,
            barbers.get(bKey),
            days.get(s.day)
        ]){
            r.count++;
            r.total += s.price;
            r.barber += share;
            r.shop += s.price - share;
            r.wait += s.wait;
            r.mins += s.mins;
            if (s.pay === 'cash') r.cash += s.price;
            else if (s.pay === 'online') r.online += s.price;
        }
        for (const { name, price } of splitSale(s, prices[s.shop])){
            const x = services.get(name) ?? {
                name,
                count: 0,
                total: 0
            };
            x.count++;
            x.total += price;
            services.set(name, x);
        }
    }
    for (const [key, r] of barbers){
        const set = seen.get(key);
        r.pct = set.size === 1 ? [
            ...set
        ][0] : 'mixed';
    }
    return {
        all,
        voided,
        free,
        byBarber: [
            ...barbers.values()
        ].sort((x, y)=>y.total - x.total),
        byDay: [
            ...days.values()
        ].sort((x, y)=>x.key.localeCompare(y.key)),
        byService: [
            ...services.values()
        ].sort((x, y)=>y.count - x.count)
    };
}
const csvCell = (v)=>{
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(sales, rules, shopName) {
    const head = [
        'Date',
        'Time',
        'Shop',
        'Ticket',
        'Barber',
        'Chair',
        'Service',
        'Price',
        'Paid by',
        'Barber %',
        'Barber share',
        'Shop share',
        'Waited (min)',
        'In chair (min)',
        'Joined',
        'Cancelled',
        'Reason',
        'Member discount %',
        'Loyalty free cut'
    ];
    const time = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/London',
        hour: '2-digit',
        minute: '2-digit'
    });
    const lines = [
        ...sales
    ].sort((x, y)=>x.at - y.at).map((s)=>{
        const pct = pctFor(rules[s.shop], s.b, s.day), share = shareOf(s.price, pct);
        return [
            s.day,
            time.format(s.at),
            shopName(s.shop),
            s.n,
            s.bn,
            s.chair,
            s.svc,
            (s.price / 100).toFixed(2),
            s.pay === 'none' ? 'no charge' : s.pay,
            pct ?? '',
            (share / 100).toFixed(2),
            ((s.price - share) / 100).toFixed(2),
            s.wait,
            s.mins,
            s.src === 'desk' ? 'walk-in' : s.src === 'qr' ? 'door code' : 'online',
            s.void ? 'yes' : '',
            s.void?.why ?? '',
            s.disc ?? '',
            s.free ? 'yes' : ''
        ].map(csvCell).join(',');
    });
    return [
        head.join(','),
        ...lines
    ].join('\r\n');
}
export function exampleSales(shop, staff, services, now, today, days = 35) {
    const out = [];
    if (!staff.length || !services.length) return out;
    const weights = services.map((_, i)=>Math.max(1, 6 - i));
    const weightSum = weights.reduce((a, c)=>a + c, 0);
    for(let d = days - 1; d >= 0; d--){
        const day = addDays(today, -d);
        let seed = [
            ...`${shop}${day}`
        ].reduce((a, c)=>a * 31 + c.charCodeAt(0) >>> 0, 7);
        const rnd = ()=>{
            seed = seed + 0x6d2b79f5 >>> 0;
            let t = seed;
            t = Math.imul(t ^ t >>> 15, t | 1);
            t ^= t + Math.imul(t ^ t >>> 7, t | 61);
            return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
        const dow = toDate(day).getUTCDay();
        const busy = dow === 6 ? 1.35 : dow === 0 ? 0.6 : dow === 5 ? 1.15 : 1;
        const open = Date.parse(`${day}T09:00:00Z`);
        let n = 0;
        const cuts = staff.flatMap((s)=>Array.from({
                length: Math.round((9 + rnd() * 6) * busy)
            }, ()=>({
                    s,
                    at: open + Math.floor(rnd() * 600) * MIN
                }))).sort((x, y)=>x.at - y.at);
        for (const c of cuts){
            n++;
            if (c.at > now) continue;
            let pick = rnd() * weightSum, i = 0;
            while(pick > weights[i] && i < services.length - 1){
                pick -= weights[i];
                i++;
            }
            const online = rnd() < 0.62;
            out.push({
                id: `ex-${shop}-${day}-${n}`,
                shop,
                day,
                at: c.at,
                b: c.s.id,
                bn: c.s.label,
                chair: c.s.chair,
                n,
                src: rnd() < 0.3 ? 'web' : 'desk',
                svc: services[i].name,
                price: services[i].price,
                pay: online ? 'online' : 'cash',
                wait: Math.floor(rnd() * 28),
                mins: 12 + Math.floor(rnd() * 16)
            });
        }
    }
    return out;
}
export const discounted = (pence, pct)=>Math.round(pence * (100 - pct) / 100);
