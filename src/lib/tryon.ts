// "Try a haircut on your own photo": what a customer can choose, and getting a phone photo
// ready to send. The photo is held in this page's memory only. It is never saved on the
// device, and ChairQueue's server stores neither the photo nor the picture that comes back.
import { read, write } from './store';

// Three choices: the top, the sides and back (the fade), and the beard. The ids must match
// functions/styles.js, which holds the wording sent to the picture service.
type Option = { id: string; name: string };
export const TOPS: Option[] = [
  { id: 'textured-crop', name: 'Textured crop' },
  { id: 'side-part', name: 'Side part' },
  { id: 'quiff', name: 'Quiff' },
  { id: 'slick-back', name: 'Slick back' },
  { id: 'french-crop', name: 'French crop' },
  { id: 'crew', name: 'Crew cut' },
  { id: 'fringe', name: 'Textured fringe' },
  { id: 'curly', name: 'Curly top' },
  { id: 'buzz', name: 'Buzz cut' },
];
export const SIDES: Option[] = [
  { id: 'low-taper', name: 'Low taper' },
  { id: 'low-fade', name: 'Low fade' },
  { id: 'mid-fade', name: 'Mid fade' },
  { id: 'high-fade', name: 'High fade' },
  { id: 'skin-fade', name: 'Skin fade' },
  { id: 'undercut', name: 'Undercut' },
  { id: 'no-fade', name: 'No fade' },
];
// 'keep' leaves the beard alone. It is the choice unless the customer picks another.
export const BEARDS: Option[] = [
  { id: 'keep', name: 'Leave it as it is' },
  { id: 'line-up', name: 'Line-up' },
  { id: 'short-boxed', name: 'Short boxed' },
  { id: 'stubble', name: 'Stubble' },
  { id: 'goatee', name: 'Goatee' },
];
// Popular looks: one tap picks a top and sides together. Each has a small picture in public/tryon/.
export const LOOKS: { id: string; name: string; top: string; sides: string }[] = [
  { id: 'skin-fade-crop', name: 'Skin fade, textured crop', top: 'textured-crop', sides: 'skin-fade' },
  { id: 'low-taper-side-part', name: 'Low taper, side part', top: 'side-part', sides: 'low-taper' },
  { id: 'buzz-cut', name: 'Buzz cut', top: 'buzz', sides: 'no-fade' },
  { id: 'mid-fade-quiff', name: 'Mid fade, quiff', top: 'quiff', sides: 'mid-fade' },
  { id: 'slick-back-undercut', name: 'Slick back, undercut', top: 'slick-back', sides: 'undercut' },
  { id: 'french-crop', name: 'French crop', top: 'french-crop', sides: 'mid-fade' },
  { id: 'crew-cut', name: 'Crew cut', top: 'crew', sides: 'low-taper' },
  { id: 'textured-fringe', name: 'Textured fringe', top: 'fringe', sides: 'low-taper' },
  { id: 'curly-top-high-fade', name: 'Curly top, high fade', top: 'curly', sides: 'high-fade' },
];

export type Choice = { top: string; sides: string; beard: string };
const nameOf = (list: Option[], id: string) => list.find((o) => o.id === id)?.name ?? '';
// How a choice reads to the customer and to the barber, e.g. "Quiff, skin fade, beard: line-up".
export function choiceName(c: Choice): string {
  const top = nameOf(TOPS, c.top), sides = nameOf(SIDES, c.sides);
  if (!top || !sides) return '';
  const beard = c.beard && c.beard !== 'keep' ? nameOf(BEARDS, c.beard) : '';
  return `${top}, ${sides.toLowerCase()}${beard ? `, beard: ${beard.toLowerCase()}` : ''}`;
}

// A member's free taster: this many previews in total, across every shop. More will be a paid
// feature. Must match FREE_PREVIEWS in functions/index.js, which is what actually enforces it.
export const FREE_PREVIEWS = 3;

// What one try-on picture costs at the picture service's list price, in US dollars. Used only
// for the owner's "about $X this month" line.
export const PICTURE_USD = 0.08;

// A plain white, black or one-colour picture (a covered lens, a wall) has no face to work on, but
// the picture service would still draw one and use up a preview. Shrunk to 32 by 32 dots, a real
// photo of a person varies far more in brightness than that: about 78 for a normal one and 12 for
// one that is nearly black, against 0 to 7 for a blank. functions/photo.js checks it again.
export function isBlank(from: CanvasImageSource): boolean {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 32, 32);
  g.drawImage(from, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  let sum = 0, squares = 0;
  for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!; sum += y; squares += y * y; }
  const n = d.length / 4;
  return Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2)) < 10;
}

// A phone photo is several megabytes. This makes a copy at most 1024px on its long side, as a
// JPEG, small enough to send. Returns it as text (a data URL).
export async function photoToJpeg(file: Blob, max = 1024): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  if (isBlank(canvas)) throw new Error('blank');
  let out = canvas.toDataURL('image/jpeg', 0.86);
  for (const q of [0.76, 0.66, 0.5]) { if (out.length < 1_300_000) break; out = canvas.toDataURL('image/jpeg', q); }
  return out;
}

// The look a customer picked, kept on their device for the rest of the day so that joining
// the queue can pass it to the barber. Only the three choices are kept, never a photo.
const WANT_KEY = 'hb-want-v1';
const HALF_DAY = 12 * 3_600_000;
type Saved = Record<string, Choice & { at: number }>;
export function rememberWant(shop: string, choice: Choice | null) {
  const all = read<Saved>(WANT_KEY) ?? {};
  if (choice) all[shop] = { ...choice, at: Date.now() }; else delete all[shop];
  write(WANT_KEY, Object.keys(all).length ? all : null);
}
export function wantFor(shop: string): string {
  const w = read<Saved>(WANT_KEY)?.[shop];
  return w && Date.now() - w.at < HALF_DAY ? choiceName(w) : '';
}

// Whether this member has already agreed to how the photo is used, on this device.
const CONSENT_KEY = 'hb-tryon-ok-v1';
export const agreed = (uid: string) => read<Record<string, number>>(CONSENT_KEY)?.[uid] !== undefined;
export const agree = (uid: string) => write(CONSENT_KEY, { ...(read<Record<string, number>>(CONSENT_KEY) ?? {}), [uid]: Date.now() });
