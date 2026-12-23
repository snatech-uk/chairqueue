// Made by scripts/functions-lib.mjs from src/lib/alerts.ts. Do not edit: change the .ts file.
import { clockText, ord, placeOf, GRACE_MIN } from './board.js';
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
    'stopped'
];
export const cleanSent = (raw)=>Array.isArray(raw) ? raw.filter((s)=>STAGES.includes(s)) : [];
const about = (mins)=>mins < 10 ? Math.max(1, Math.round(mins)) : Math.round(mins / 5) * 5;
export function planAlert(b, id, now, sentRaw, shopName, leadRaw) {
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
            sent: back.filter((s)=>s === 'late' || s === 'stopped')
        };
    }
    if (!stage || STEPS.indexOf(stage) <= lastTop) return {
        send: null,
        sent: back
    };
    const line = ahead === 0 ? 'You’re first in line' : `You’re ${ord(ahead + 1)} in line`;
    const text = {
        m20: {
            stage: 'm20',
            title: mins <= 3 ? `Nearly your turn at ${shop}` : `About ${about(mins)} minutes to go at ${shop}`,
            body: `Number ${k.n}: ${line}. ${onWay ? mins <= 15 ? 'Time to head to the shop, and tap “I’m here” when you arrive.' : 'Start making your way soon.' : second ? 'We’ll tell you again when it’s nearer.' : 'Please stay close.'}`
        },
        m10: {
            stage: 'm10',
            title: mins <= 3 ? `Nearly your turn at ${shop}` : `About ${about(mins)} minutes to go at ${shop}`,
            body: `Number ${k.n}: ${line}. ${onWay ? 'Time to head to the shop, and tap “I’m here” when you arrive.' : 'Please stay close.'}`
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
export function liveState(b, id, now) {
    const k = b.t[id];
    if (!k) return null;
    if (k.s === 'chair') {
        const s = b.staff[k.b ?? ''];
        return {
            headline: 'It’s your turn',
            detail: s ? `Chair ${s.chair}${s.name ? ` with ${s.name}` : ''}` : 'Come and take a seat',
            ahead: 0,
            turnAt: 0,
            stage: 'turn'
        };
    }
    const p = placeOf(b, id, now);
    if (!p) return null;
    const here = k.s === 'here';
    return {
        headline: p.ahead === 0 ? here ? 'You’re next' : 'First in line' : `${ord(p.ahead + 1)} in line`,
        detail: !b.online ? 'Queue stopped, your place is safe' : here ? 'Checked in' : 'Tap “I’m here” when you arrive',
        ahead: p.ahead,
        turnAt: p.mins >= 0 ? Math.round(p.at / MIN) * MIN : 0,
        stage: p.ahead === 0 && here ? 'next' : 'waiting'
    };
}
export const liveMoved = (was, is)=>!was || was.headline !== is.headline || was.detail !== is.detail || was.stage !== is.stage || Math.abs(was.turnAt - is.turnAt) >= 3 * MIN;
