// Whether a photo sent for "Try a haircut" has anything in it. A blank picture (all white, all
// black, a covered lens) would still come back with an invented person and cost the member a
// preview, so it is refused first. A JPEG of a plain colour is tiny for its size: under 0.008
// bytes a dot, against 0.12 for an ordinary photo and 0.035 for one that is nearly black.
// Nothing is kept: the photo is only measured.
const LEAST = 0.01;      // bytes a dot
const HEADER = 900;      // a JPEG's own tables, whatever is in the picture

// The width and height written in a JPEG, or null when it is not one.
export function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) return null;
    const kind = buf[i + 1];
    if (kind === 0xff) { i += 1; continue; }
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
    if (kind === 0xda || kind === 0xd9) return null; // the picture itself began with no size given
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}
export function isBlankPhoto(dataUrl) {
  const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  const size = jpegSize(buf);
  return !size || !size.w || !size.h || buf.length < HEADER + size.w * size.h * LEAST;
}
