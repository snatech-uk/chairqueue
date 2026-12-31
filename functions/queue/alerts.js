// Made by scripts/functions-lib.mjs from src/lib/alerts.ts. Do not edit: change the .ts file.
import { clockText, ord, placeOf, GRACE_MIN } from './board.js';
import { byText, tripText } from './travel.js';
const MIN = 60_000;
const STEPS = [
    'm20',
    'm10',
    'next',
    'called'
];
export const LEAD_DEFAULT = 20;
export const LEAD_MAX = 180;
export const cleanLead = (x)=>{
    const n = Math.round(Number(x));
    return Number.isFinite(n) && n >= 1 && n <= LEAD_MAX ? n : LEAD_DEFAULT;
};
const secondAt = (lead)=>lead > 15 ? 10 : 0;
const GREW_MIN = 15;
const STAGES = [
    ...STEPS,
    'later',
    'late',
    'stopped',
    'go'
];
export const cleanSent = (raw)=>Array.isArray(raw) ? raw.filter((s)=>STAGES.includes(s)) : [];
const about = (mins)=>mins < 10 ? Math.max(1, Math.round(mins)) : Math.round(mins / 5) * 5;
export const tripOf = (go, by)=>{
    const n = Math.round(Number(go));
    return Number.isFinite(n) && n >= 1 && n <= LEAD_MAX && (by === 'car' || by === 'walk') ? {
        mins: n,
        by
    } : null;
};
export const EARLY_MIN = 5;
export function setOff(b, id, now, trip) {
    const k = b.t[id];
    if (!trip || k?.s !== 'way') return null;
    const place = placeOf(b, id, now);
    if (!place) return null;
    const due = k.at + k.eta * MIN;
    const by = place.mins >= 0 ? Math.min(place.at - EARLY_MIN * MIN, due) : due;
    return {
        by,
        leave: by - trip.mins * MIN
    };
}
const journey = (t)=>`about ${tripText(t.mins)} ${byText(t.by)}`;
export function planAlert(b, id, now, sentRaw, shopName, leadRaw, trip = null) {
    const sent = cleanSent(sentRaw);
    const lead = cleanLead(leadRaw), second = secondAt(lead);
    const LIMIT = {
        m20: lead,
        m10: second || lead
    };
    const k = b.t[id];
    if (!k) return {
        send: null,
        sent
    };
    const shop = shopName || 'the barber';
    if (k.s === 'chair') {
        if (sent.includes('called')) return {
            send: null,
            sent
        };
        const s = b.staff[k.b ?? ''];
        const chair = s ? `chair ${s.chair}${s.name ? ` with ${s.name}` : ''}` : 'a free chair';
        return {
            send: {
                stage: 'called',
                title: `It’s your turn at ${shop}`,
                body: `Number ${k.n}: come to ${chair}. Your barber is ready for you.`
            },
            sent: [
                ...new Set([
                    ...sent,
                    'm20',
                    'm10',
                    'next',
                    'called'
                ])
            ]
        };
    }
    let back = sent.includes('called') ? sent.filter((s)=>s !== 'called' && s !== 'next') : sent;
    if (!b.online && !back.includes('stopped')) {
        return {
            send: {
                stage: 'stopped',
                title: `${shopName || 'The barber'} has stopped the queue`,
                body: `Number ${k.n}: you keep your place. Nobody new can join, so ${k.s === 'way' ? 'come in as normal' : 'just stay close'}.`
            },
            sent: [
                ...back,
                'stopped'
            ]
        };
    }
    if (b.online) back = back.filter((s)=>s !== 'stopped');
    const place = placeOf(b, id, now);
    if (!place) return {
        send: null,
        sent: back
    };
    const { ahead, mins, at } = place;
    const onWay = k.s === 'way';
    const due = k.at + k.eta * MIN;
    if (onWay && now > due && !back.includes('late')) {
        return {
            send: {
                stage: 'late',
                title: `Are you nearly at ${shop}?`,
                body: `Number ${k.n}: your place is held until ${clockText(due + GRACE_MIN * MIN)}. Tap “I’m here” when you arrive${k.late ? '' : ', or “Running late” for a little more time'}.`
            },
            sent: [
                ...back,
                'late'
            ]
        };
    }
    const off = setOff(b, id, now, trip);
    if (trip && off && now >= off.leave && !back.includes('go')) {
        const passed = STEPS.filter((s)=>{
            const l = LIMIT[s];
            return l !== undefined && mins >= 0 && mins <= l;
        });
        return {
            send: {
                stage: 'go',
                title: `Time to set off for ${shop}`,
                body: `Number ${k.n}: it’s ${journey(trip)}. ${mins < 0 ? 'Your place is held' : `Your turn is around ${clockText(at)}, and your place is held`} until ${clockText(due + GRACE_MIN * MIN)}. Tap “I’m here” when you arrive.`
            },
            sent: [
                ...new Set([
                    ...back,
                    ...passed,
                    'go'
                ])
            ]
        };
    }
    const stage = ahead === 0 && !onWay && mins >= 0 && mins <= 5 ? 'next' : second && mins >= 0 && mins <= second ? 'm10' : mins >= 0 && mins <= lead ? 'm20' : null;
    const lastTop = Math.max(-1, ...back.map((s)=>STEPS.indexOf(s)));
    const promised = lastTop >= 0 ? LIMIT[STEPS[lastTop]] : undefined;
    if (promised !== undefined && mins > promised + GREW_MIN && (stage === null || STEPS.indexOf(stage) < lastTop)) {
        return {
            send: {
                stage: 'later',
                title: `Your wait at ${shop} has changed`,
                body: `Number ${k.n}: it’s now about ${about(mins)} minutes, around ${clockText(at)}. We’ll tell you again when it’s nearer.`
            },
            sent: back.filter((s)=>s === 'late' || s === 'stopped' || s === 'go' && !(off && off.leave > now + EARLY_MIN * MIN))
        };
    }
    if (!stage || STEPS.indexOf(stage) <= lastTop) return {
        send: null,
        sent: back
    };
    const line = ahead === 0 ? 'You’re first in line' : `You’re ${ord(ahead + 1)} in line`;
    const head = trip && off ? back.includes('go') ? 'Tap “I’m here” when you arrive.' : `Set off at about ${clockText(off.leave)}: it’s ${journey(trip)}.` : '';
    const text = {
        m20: {
            stage: 'm20',
            title: mins <= 3 ? `Nearly your turn at ${shop}` : `About ${about(mins)} minutes to go at ${shop}`,
            body: `Number ${k.n}: ${line}. ${head || (onWay ? mins <= 15 ? 'Time to head to the shop, and tap “I’m here” when you arrive.' : 'Start making your way soon.' : second ? 'We’ll tell you again when it’s nearer.' : 'Please stay close.')}`
        },
        m10: {
            stage: 'm10',
            title: mins <= 3 ? `Nearly your turn at ${shop}` : `About ${about(mins)} minutes to go at ${shop}`,
            body: `Number ${k.n}: ${line}. ${head || (onWay ? 'Time to head to the shop, and tap “I’m here” when you arrive.' : 'Please stay close.')}`
        },
        next: {
            stage: 'next',
            title: `You’re next at ${shop}`,
            body: `Number ${k.n}: a barber will call you in a moment.`
        }
    };
    const told = STEPS.slice(0, STEPS.indexOf(stage) + 1);
    return {
        send: text[stage],
        sent: [
            ...new Set([
                ...back,
                ...told
            ])
        ]
    };
}
export function liveState(b, id, now, trip = null) {
    const k = b.t[id];
    if (!k) return null;
    if (k.s === 'chair') {
        const s = b.staff[k.b ?? ''];
        return {
            headline: 'It’s your turn',
            detail: s ? `Chair ${s.chair}${s.name ? ` with ${s.name}` : ''}` : 'Come and take a seat',
            ahead: 0,
            turnAt: 0,
            leaveAt: 0,
            step: 3,
            stage: 'turn'
        };
    }
    const p = placeOf(b, id, now);
    if (!p) return null;
    const here = k.s === 'here';
    const off = setOff(b, id, now, trip);
    const go = Boolean(off && now >= off.leave);
    const line = p.ahead === 0 ? here ? 'You’re next' : 'First in line' : `${ord(p.ahead + 1)} in line`;
    const leaveAt = off && !go ? Math.floor(off.leave / MIN) * MIN : 0;
    return {
        headline: go ? 'Time to set off' : line,
        detail: !b.online ? 'Queue stopped, your place is safe' : here ? 'Checked in' : trip && go ? `${line} · ${tripText(trip.mins)} ${byText(trip.by)}` : trip && leaveAt ? `Set off ${clockText(leaveAt)} · ${tripText(trip.mins)} ${byText(trip.by)}` : 'Tap “I’m here” when you arrive',
        ahead: p.ahead,
        turnAt: p.mins >= 0 ? Math.round(p.at / MIN) * MIN : 0,
        leaveAt,
        step: here ? 3 : go ? 2 : 1,
        stage: p.ahead === 0 && here ? 'next' : go ? 'go' : 'waiting'
    };
}
export const liveMoved = (was, is)=>{
    if (!was || was.headline !== is.headline || was.stage !== is.stage || was.step !== is.step) return true;
    if (Math.abs(was.turnAt - is.turnAt) >= 3 * MIN || Math.abs((was.leaveAt || 0) - is.leaveAt) >= 3 * MIN) return true;
    const words = (s)=>s.leaveAt ? s.detail.replace(/^Set off [^·]*/, '') : s.detail;
    return words(was) !== words(is);
};
