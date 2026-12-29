// Talking to Claude, the AI service made by Anthropic, for Ask AI and for drafting replies to
// reviews. Off until SNA Tech has an Anthropic account (docs/ask-ai.md says how): ASK_AI=1 in
// functions/.env.chairqueue and the secret ANTHROPIC_API_KEY. Without them the other
// functions still deploy. Nothing sent or answered is stored or logged here.
import Anthropic from '@anthropic-ai/sdk';
import { defineSecret } from 'firebase-functions/params';
import { stop, whole } from './callers.js';
import { main, ownerDb } from './databases.js';

export const AI_ON = process.env.ASK_AI === '1';
export const AI_KEY = AI_ON ? defineSecret('ANTHROPIC_API_KEY') : null;
const MODEL = 'claude-opus-5-6';
// Dollars per million tokens, which is also millionths of a dollar per token.
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 };
const DEFAULT_CAP = 200;  // questions a shop can ask in a month unless the super admin sets another limit
const SUPER_CAP = 1000;   // and the super admin's own
const SUPER = '_super';   // where the super admin's own questions are counted (never a shop's id)

// A shop's count is in its owner's database; the super admin's own is in the main one.
const countRef = (biz, key, month) => (key === SUPER ? main() : ownerDb(biz)).doc(`aiShops/${key}/months/${month}`);
const monthKey = (now) => new Date(now).toISOString().slice(0, 7);
const monthEnd = (now) => { const d = new Date(now); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };

// Counts one question before it is asked, or refuses at the monthly limit. The super admin's
// questions never use up a shop's.
export async function reserve(who, shop, now) {
  const key = who.kind === 'super' ? SUPER : shop;
  const cap = who.kind === 'super' ? SUPER_CAP : whole(who.shops[shop]?.askCap, 1, 5000, DEFAULT_CAP);
  const ref = countRef(who.shops[shop]?.biz, key, monthKey(now));
  const used = await ref.firestore.runTransaction(async (tx) => {
    const n = whole((await tx.get(ref)).get('n'), 0, 1e9, 0);
    if (n >= cap) throw stop('resource-exhausted', 'cap', 'The monthly limit is reached.');
    tx.set(ref, { n: n + 1, until: monthEnd(now) }, { merge: true });
    return n + 1;
  });
  return { ref, used, cap };
}
// Afterwards: what it cost, and the question given back when no answer came.
export const settle = (slot, cost, answered) => slot.ref.firestore.runTransaction(async (tx) => {
  const d = await tx.get(slot.ref);
  tx.set(slot.ref, { cost: whole(d.get('cost'), 0, 1e15, 0) + Math.round(cost), ...(answered ? {} : { n: Math.max(0, whole(d.get('n'), 0, 1e9, 0) - 1) }) }, { merge: true });
});
// `reach` is { id: shop data }.
export async function usageOf(reach, month) {
  return Promise.all([...Object.keys(reach), SUPER].map(async (key) => {
    const d = await countRef(reach[key]?.biz, key, month).get();
    return { shop: key === SUPER ? 'the super admin' : key, questions: whole(d.get('n'), 0, 1e9, 0), dollars: (whole(d.get('cost'), 0, 1e15, 0) / 1e6).toFixed(2) };
  }));
}

const spent = (u) => (u?.input_tokens ?? 0) * PRICE.input + (u?.output_tokens ?? 0) * PRICE.output + (u?.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite + (u?.cache_read_input_tokens ?? 0) * PRICE.cacheRead;

// Asks Claude, running the look-ups it wants (`tools`: definitions, `run`: name, input → result
// text) until it answers. `bill.cost` grows as it goes, so a failure half way is still counted.
export async function askClaude({ system, messages, tools = [], run, bill, rounds = 6, maxTokens = 8000 }) {
  // Local testing only: the emulator may point this at a stand-in for the AI service.
  const baseURL = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.CLAUDE_URL ? process.env.CLAUDE_URL : undefined;
  const client = new Anthropic({ apiKey: AI_KEY.value(), baseURL, maxRetries: 1, timeout: 70_000 });
  const talk = [...messages];
  const end = Date.now() + 90_000; // leaves time for one last answer before the function is stopped
  for (let i = 0; ; i++) {
    const last = i >= rounds || Date.now() > end;
    const r = await client.beta.messages.create({
      model: MODEL, max_tokens: maxTokens, system, messages: talk, output_config: { effort: 'medium' }, cache_control: { type: 'ephemeral' },
      ...(tools.length ? { tools, ...(last ? { tool_choice: { type: 'none' } } : {}) } : {}),
      // If the model's safety checks decline an ordinary question, another Claude model answers it.
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    });
    bill.cost += spent(r.usage);
    if (r.stop_reason === 'refusal') return { refused: true, text: '' };
    if (r.stop_reason !== 'tool_use' || last) {
      const text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      if (!text) throw new Error(`no answer (${r.stop_reason})`);
      return { refused: false, text, cut: r.stop_reason === 'max_tokens' };
    }
    const results = await Promise.all(r.content.filter((b) => b.type === 'tool_use').map(async (b) => {
      try { return { type: 'tool_result', tool_use_id: b.id, content: await run(b.name, b.input ?? {}) }; }
      catch (e) { return { type: 'tool_result', tool_use_id: b.id, is_error: true, content: e?.plain ?? 'That look-up did not work.' }; }
    }));
    talk.push({ role: 'assistant', content: r.content }, { role: 'user', content: results });
  }
}
