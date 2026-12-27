// The one part of node:crypto that src/engine.js uses, for browsers: a synchronous SHA-256.
const K = [], H = [];
for (let n = 2; K.length < 64; n++) {
  let prime = true;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
  if (!prime) continue;
  const bits = x => Math.floor((x % 1) * 2 ** 32);
  if (H.length < 8) H.push(bits(Math.sqrt(n)));
  K.push(bits(Math.cbrt(n)));
}
const turn = (x, n) => (x >>> n) | (x << (32 - n));

export function sha256(text) {
  const data = new TextEncoder().encode(text), size = Math.ceil((data.length + 9) / 64) * 64;
  const bytes = new Uint8Array(size), view = new DataView(bytes.buffer), h = H.slice(), w = new Int32Array(64);
  bytes.set(data); bytes[data.length] = 0x80;
  view.setUint32(size - 8, Math.floor(data.length / 2 ** 29)); view.setUint32(size - 4, data.length << 3);
  for (let at = 0; at < size; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(at + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      w[i] = w[i - 16] + w[i - 7] + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10));
    }
    let [a, b, c, d, e, f, g, z] = h;
    for (let i = 0; i < 64; i++) {
      const one = (z + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const two = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      z = g; g = f; f = e; e = (d + one) | 0; d = c; c = b; b = a; a = (one + two) | 0;
    }
    [a, b, c, d, e, f, g, z].forEach((x, i) => { h[i] = (h[i] + x) | 0; });
  }
  const out = new DataView(new ArrayBuffer(32));
  h.forEach((x, i) => out.setInt32(i * 4, x));
  return out;
}
export const createHash = () => {
  let text = '';
  const hash = { update(part) { text += part; return hash; }, digest() { const d = sha256(text); return { readUInt16LE: at => d.getUint16(at, true) }; } };
  return hash;
};
