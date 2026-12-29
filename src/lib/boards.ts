// Every shop's published queue, read without loading Firebase (so ordinary pages stay light).
// Each shop owner's queues are in that owner's own database, so there is one read per owner.
import { cleanBoard, type Board } from './board';
import { APP } from './app';
import { docsUrl, read, write, fields } from './store';
import { bizOf, knownShopIds, shopReady } from './shops';

// The phone app keeps the last queues it saw, to show without internet (with a notice saying so).
const LAST_BOARDS = 'cq-app-boards';
function lastBoards(): Record<string, Board> | null {
  const kept = APP ? read<Record<string, unknown>>(LAST_BOARDS) : null;
  return kept ? Object.fromEntries(Object.entries(kept).map(([id, b]) => [id, cleanBoard(b)])) : null;
}
async function ofOwner(biz: string): Promise<Record<string, Board> | null> {
  try {
    const r = await fetch(`${docsUrl(biz)}/boards?pageSize=300`, { cache: 'no-store' });
    if (!r.ok) return null;
    const out: Record<string, Board> = {};
    for (const d of ((await r.json()).documents ?? []) as { name: string; fields?: Record<string, unknown> }[]) {
      const id = d.name.split('/').pop()!;
      if (bizOf(id) === biz) out[id] = cleanBoard(fields(d.fields)); // an owner's database only speaks for their own shops
    }
    return out;
  } catch { return null; }
}
// The queues of the shops named, or of every shop. Null when none could be read.
export async function fetchBoards(shops?: string[]): Promise<Record<string, Board> | null> {
  if (!docsUrl()) return null;
  if (shops) await Promise.all(shops.map(shopReady));
  const got = await Promise.all([...new Set((shops ?? knownShopIds()).map(bizOf))].map(ofOwner));
  if (got.length && got.every((x) => x === null)) return lastBoards();
  const out = Object.assign({}, ...got) as Record<string, Board>;
  if (APP) write(LAST_BOARDS, { ...(lastBoards() ?? {}), ...out });
  return out;
}
