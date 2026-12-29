// Keeps people's details out of what is sent to the AI service. Barbers go as "Barber A",
// "Barber B" and get their names back in the answer; emails, phone numbers, card and account
// numbers and postcodes are taken out of anything typed or pasted.

// First names that are also everyday words: at the start of a sentence they are left alone
// ("Will Saturday be busy?"), or the question would stop making sense.
const WORDS = new Set(['will', 'mark', 'rob', 'art', 'bill', 'grant', 'chase', 'frank', 'guy', 'hope', 'may', 'max', 'rich', 'rose', 'sue', 'don', 'grace', 'joy', 'summer', 'sunny', 'april', 'june', 'august', 'king', 'prince', 'cash', 'miles', 'chance', 'an', 'so', 'my', 'the', 'can', 'no', 'in', 'do', 'to']);
const letters = (i) => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));
const quote = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function redact(text) {
  return String(text ?? '')
    .replace(/[^\s@<>()"']+@[^\s@<>()"']+\.[a-z]{2,}/gi, '[email removed]')
    .replace(/(?<![\d-])(?:\d{4}[ -]?){3}\d{1,7}(?!\d)|(?<![\d-])3[47]\d{2}[ -]?\d{6}[ -]?\d{5}(?!\d)/g, '[card number removed]')
    .replace(/(?<![\d-])(?:\+\d{1,3}[\s-]?(?:\(0\)[\s-]?)?|\(?0)\d(?:[\s()-]{0,2}\d){7,10}(?![\d-])/g, '[phone number removed]')
    .replace(/(?<![\d-])\d{2}-\d{2}-\d{2}(?![\d-])/g, '[bank details removed]')
    .replace(/\b(?:GIR ?0AA|[A-Z]{1,2}\d[A-Z\d]? ?\d(?![ap]m\b)[A-Z]{2})\b/gi, '[postcode removed]');
}

// The barbers known for one question. The same name always gets the same letter.
export class Names {
  #label = new Map(); // name in lower case → "Barber A"
  #name = new Map();  // "Barber A" → name
  constructor(names = []) { for (const n of names) this.label(n); }
  // What a barber is called when talking to the AI service. "Barber 3" (a chair with no name) stays.
  label(raw) {
    const name = String(raw ?? '').trim().slice(0, 30);
    if (!name || /^barber \d+$/i.test(name)) return name || 'Barber';
    const key = name.toLowerCase();
    if (!this.#label.has(key)) {
      const l = `Barber ${letters(this.#label.size)}`;
      this.#label.set(key, l);
      this.#name.set(l, name);
    }
    return this.#label.get(key);
  }
  get all() { return [...this.#name.values()]; }
  hide(text) {
    const names = [...this.#label.keys()].sort((a, b) => b.length - a.length);
    if (!names.length) return text;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map(quote).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
    return text.replace(re, (hit, at) => {
      if (WORDS.has(hit.toLowerCase())) {
        const owns = /^['’]s\b/.test(text.slice(at + hit.length));
        const starts = /(?:^|[.!?\n:]\s*)$/.test(text.slice(0, at));
        if (hit[0] === hit[0].toLowerCase() || (starts && !owns)) return hit;
      }
      return this.#label.get(hit.toLowerCase()) ?? hit;
    });
  }
  restore(text) { return text.replace(/\bBarber ([A-Z]{1,2})\b/g, (l) => this.#name.get(l) ?? l); }
}
