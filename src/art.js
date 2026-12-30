// Every texture and sprite is generated here, pixel by pixel. No image files.
(function (root) {
'use strict';
const S = 64, rgba = (r, g, b) => (255 << 24 | (b & 255) << 16 | (g & 255) << 8 | (r & 255)) >>> 0;
const cl = v => v < 0 ? 0 : v > 255 ? 255 : v | 0;
let sd = 1; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, cell, s) { // tiling value noise
  const n = S / cell, fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0, h = (a, b) => hash((a + n) % n, (b + n) % n, s);
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (h(x0, y0) * (1 - su) + h(x0 + 1, y0) * su) * (1 - sv) + (h(x0, y0 + 1) * (1 - su) + h(x0 + 1, y0 + 1) * su) * sv;
}
const fbm = (x, y, s) => noise(x, y, 16, s) * 0.5 + noise(x, y, 8, s + 1) * 0.3 + noise(x, y, 4, s + 2) * 0.2;
function tex(fn) { const t = new Uint32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const [r, g, b] = fn(x, y); t[y * S + x] = rgba(cl(r), cl(g), cl(b)); } return t; }
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k], mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function bricks(base, mortar, bw, bh, seed, opt = {}) {
  return tex((x, y) => {
    const row = (y / bh) | 0, off = row % 2 ? bw / 2 : 0, bx = (x + off) % S, col = (bx / bw) | 0, ix = bx % bw, iy = y % bh;
    const n = fbm(x, y, seed), tone = 0.8 + hash(col, row, seed) * 0.35;
    if (ix < 1 || iy < 1) return mul(mortar, 0.7 + n * 0.5);
    let k = tone * (0.72 + n * 0.55); if (ix === 1 || iy === 1) k *= 1.25; if (ix === bw - 1 || iy === bh - 1) k *= 0.68;
    let c = mul(base, k);
    if (opt.moss) { const m = fbm(x, y, seed + 9) + (y / S) * 0.35 - 0.62; if (m > 0) c = mix(c, mul(opt.moss, 0.6 + n), Math.min(1, m * 7)); }
    return c;
  });
}
function crack(t, seed) { const o = t.slice(); sd = seed; let x = 26 + rnd() * 12;
  for (let y = 6; y < 58; y++) { x += rnd() * 3 - 1.5; for (let d = 0; d < 2; d++) { const i = y * S + ((x + d) | 0); o[i] = rgba(18, 14, 14); } o[y * S + ((x + 2) | 0)] = mulPx(t[y * S + ((x + 2) | 0)], 1.5);
    if (rnd() < 0.14) { let bx = x; const s = rnd() < 0.5 ? -1 : 1; for (let k = 0; k < 7; k++) { bx += s; const by = y + ((k / 2) | 0); if (by < 60 && bx > 2 && bx < 62) o[by * S + (bx | 0)] = rgba(24, 18, 18); } } }
  return o; }
const mulPx = (p, k) => rgba(cl((p & 255) * k), cl((p >> 8 & 255) * k), cl((p >> 16 & 255) * k));

const walls = [null];
walls[1] = bricks([134, 112, 92], [48, 42, 40], 16, 16, 11);
walls[2] = bricks([92, 118, 122], [30, 40, 44], 32, 16, 22, { moss: [70, 120, 62] });
walls[3] = tex((x, y) => { // riveted iron plates
  const px = x % 32, py = y % 32, n = fbm(x, y, 33); let k = 0.75 + n * 0.45, c = [112, 116, 128];
  if (px === 0 || py === 0) return [26, 27, 32]; if (px === 1 || py === 1) k *= 1.3; if (px === 31 || py === 31) k *= 0.6;
  const rx = Math.min(px, 32 - px) - 4, ry = Math.min(py, 32 - py) - 4, d = rx * rx + ry * ry; if (d < 3) k *= rx + ry < 0 ? 1.6 : 1.05; else if (d < 7) k *= 0.6;
  const rust = fbm(x, y, 37) - 0.55; if (rust > 0) c = mix(c, [140, 78, 40], Math.min(0.9, rust * 7)); return mul(c, k); });
walls[4] = tex((x, y) => { // stacked skulls
  const row = (y / 16) | 0, bx = (x + (row % 2) * 8) % S, ix = bx % 16 - 8, iy = y % 16 - 7, n = fbm(x, y, 44), c = [186, 170, 136];
  const d = (ix * ix) / 46 + (iy * iy) / 44; if (d > 1) return mul([44, 34, 30], 0.6 + n * 0.6);
  if (((ix + 3) ** 2 + iy * iy < 4.5) || ((ix - 3) ** 2 + iy * iy < 4.5)) return [22, 14, 14];
  if (Math.abs(ix) < 1 && iy > 1 && iy < 4) return [40, 28, 24]; if (iy === 5 && ix % 2 === 0 && Math.abs(ix) < 5) return [60, 46, 38];
  return mul(c, (1.15 - d * 0.5 - (ix + iy) * 0.02) * (0.75 + n * 0.4)); });
walls[5] = tex((x, y) => { // hell stone with glowing veins
  const n = fbm(x, y, 55), v = Math.abs(fbm(x, y, 58) - 0.5), k = 0.5 + n * 0.8; if (v < 0.018) return [255, 150 + n * 80, 40]; if (v < 0.045) return [190, 58, 18];
  const e = (x % 32 === 0 || y % 32 === 0) ? 0.45 : 1; return mul([112, 52, 50], k * e); });
walls[6] = tex((x, y) => { // carved pillar
  const n = fbm(x, y, 66), f = Math.sin(x / S * Math.PI * 12), cap = y < 8 || y > 55; let k = cap ? (y === 7 || y === 56 ? 0.45 : 1.1) : 0.85 + f * 0.28; return mul([128, 122, 124], k * (0.7 + n * 0.5)); });
const door = (body, trim, lamp) => tex((x, y) => {
  const n = fbm(x, y, 71), ex = Math.min(x, 63 - x), ey = Math.min(y, 63 - y);
  if (ex < 4 || ey < 4) return mul(trim, (ex === 0 || ey === 0 ? 0.5 : ex === 3 || ey === 3 ? 0.65 : 1) * (0.8 + n * 0.4));
  if (lamp && Math.abs(x - 32) < 9 && Math.abs(y - 26) < 9) { const d = Math.hypot(x - 32, y - 24); if (d < 3.5 || (Math.abs(x - 32) < 2 && y > 24 && y < 32)) return [20, 12, 12]; return mul(lamp, 0.8 + n * 0.5); }
  if (Math.abs(y - 14) < 3 || Math.abs(y - 48) < 3) { const riv = (x % 10 === 5 && (y === 14 || y === 48)); return mul(trim, riv ? 1.6 : Math.abs(y - 14) === 2 || Math.abs(y - 48) === 2 ? 0.6 : 0.95); }
  if (!lamp && Math.hypot(x - 52, y - 32) < 3.5) return Math.hypot(x - 52, y - 32) < 2 ? [60, 45, 20] : [200, 160, 70];
  const p = x % 10; return mul(body, (p === 0 ? 0.4 : p === 1 ? 1.2 : 0.9) * (0.7 + fbm(x * 2 % 64, y / 4, 73) * 0.6)); });
const doors = { normal: door([122, 78, 42], [96, 94, 100]), red: door([92, 60, 52], [150, 42, 34], [230, 50, 36]), blue: door([60, 66, 92], [44, 74, 160], [60, 120, 250]) };
const cracked = walls.map((w, i) => w && crack(w, 90 + i));
const floorOf = (c, seed, sz) => tex((x, y) => { const n = fbm(x, y, seed), ix = x % sz, iy = y % sz, t = 0.8 + hash((x / sz) | 0, (y / sz) | 0, seed) * 0.3; return mul(c, (ix === 0 || iy === 0 ? 0.45 : ix === 1 || iy === 1 ? 1.12 : 1) * t * (0.65 + n * 0.6)); });
const floors = [null, floorOf([98, 84, 72], 81, 32), floorOf([60, 84, 88], 82, 16), floorOf([82, 82, 92], 83, 32), floorOf([104, 92, 74], 84, 16), floorOf([92, 46, 42], 85, 32)];
const ceils = [null, floorOf([66, 56, 50], 86, 64), floorOf([44, 58, 64], 87, 32), floorOf([58, 60, 70], 88, 16), floorOf([64, 54, 46], 89, 32), floorOf([58, 26, 28], 90, 64)];

// ---- sprites: shaded balls, limbs and boxes, then a dark outline
class Spr {
  constructor(w = S, h = S) { this.w = w; this.h = h; this.d = new Uint32Array(w * h); }
  set(x, y, c, k) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; k = Math.round(k * 7) / 7; this.d[y * this.w + x] = rgba(cl(c[0] * k), cl(c[1] * k), cl(c[2] * k)); }
  ball(cx, cy, rx, ry, c, flat) { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) { const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, q = nx * nx + ny * ny; if (q > 1) continue;
      const nz = Math.sqrt(1 - q); this.set(x, y, c, flat ? 1 : 0.32 + Math.max(0, -nx * 0.45 - ny * 0.6 + nz * 0.62) * 0.85 + ((x + y) & 1 ? 0.03 : 0)); } return this; }
  limb(x0, y0, x1, y1, r0, r1, c) { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5) + 1; for (let i = 0; i <= n; i++) { const t = i / n; this.ball(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r0 + (r1 - r0) * t, r0 + (r1 - r0) * t, c); } return this; }
  box(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, i === 0 || j === 0 ? 1.3 : i === w - 1 || j === h - 1 ? 0.55 : 0.95 - j / h * 0.25); return this; }
  tri(ax, ay, bx, by, cx, cy, c, k = 1) { const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy), e = (px, py, qx, qy, x, y) => (qx - px) * (y - py) - (qy - py) * (x - px);
    for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) { const a = e(ax, ay, bx, by, x + .5, y + .5), b = e(bx, by, cx, cy, x + .5, y + .5), d = e(cx, cy, ax, ay, x + .5, y + .5); if ((a >= 0 && b >= 0 && d >= 0) || (a <= 0 && b <= 0 && d <= 0)) this.set(x, y, c, k * (1.1 - (y - y0) / (y1 - y0 + 1) * 0.45)); } return this; }
  dot(x, y, c) { this.set(x, y, c, 1); return this; }
  outline() { const o = this.d.slice(), { w, h } = this; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!o[y * w + x]) if ((x && o[y * w + x - 1]) || (x < w - 1 && o[y * w + x + 1]) || (y && o[y * w + x - w]) || (y < h - 1 && o[y * w + x + w])) this.d[y * w + x] = rgba(14, 8, 12); return this; }
}
const BLOOD = [150, 16, 16], BONE = [222, 208, 172];
function eyes(s, x, y, gap, c, r = 1.6) { s.ball(x - gap, y, r + 0.8, r + 0.6, [20, 6, 8], true).ball(x + gap, y, r + 0.8, r + 0.6, [20, 6, 8], true).ball(x - gap, y, r, r, c, true).ball(x + gap, y, r, r, c, true); }
function fangs(s, x, y, w, open) { s.ball(x, y + open / 2, w, 1.5 + open, [50, 6, 10], true); for (let i = -w + 1; i <= w - 1; i += 2) { s.dot(x + i, y - open / 2, BONE).dot(x + i, y - open / 2 + 1, BONE); if (open > 1) s.dot(x + i + 1, y + open + 1, BONE); } }
function corpse(c, c2, big) { const s = new Spr(), k = big ? 1.25 : 1; s.ball(32, 60, 25 * k, 4, BLOOD, true).limb(20, 57, 42, 57, 5 * k, 6 * k, c).limb(42, 56, 52, 60, 3, 2, c).limb(26, 57, 14, 60, 3, 2, c).ball(17, 54, 5 * k, 4.5 * k, c2 || c).ball(34, 54, 4, 2, BLOOD).ball(28, 56, 2, 1.5, [200, 30, 30]); return s.outline(); }
// pose: 0/1 walking, 2 attack, 3 hurt; dying frames come from the renderer squashing the sprite
const paint = {
  ghoul(p) { const s = new Spr(), c = [124, 148, 86], d = [96, 116, 70], st = p === 0 ? 4 : p === 1 ? -4 : 0, up = p === 2;
    s.limb(27, 42, 25 - st, 60, 4, 2.6, d).limb(37, 42, 39 + st, 60, 4, 2.6, d).ball(25 - st - 1, 61, 4, 2, d).ball(39 + st + 1, 61, 4, 2, d);
    s.ball(32, 34, 10, 12, c).ball(32, 45, 8, 4, [92, 66, 48]); for (let i = 0; i < 3; i++) s.limb(27, 32 + i * 4, 37, 32 + i * 4, 0.7, 0.7, d);
    if (up) { s.limb(23, 28, 12, 18, 3.4, 2.6, c).limb(12, 18, 15, 8, 2.6, 2, c).limb(41, 28, 52, 18, 3.4, 2.6, c).limb(52, 18, 49, 8, 2.6, 2, c); for (const x of [12, 15, 18, 46, 49, 52]) s.limb(x, 8, x, 3, 0.9, 0.5, BONE); }
    else { s.limb(23, 28, 15, 38 + st / 2, 3.4, 2.6, c).limb(15, 38 + st / 2, 19, 47 + st / 2, 2.6, 2, c).limb(41, 28, 49, 38 - st / 2, 3.4, 2.6, c).limb(49, 38 - st / 2, 45, 47 - st / 2, 2.6, 2, c); for (const o of [-2, 0, 2]) { s.limb(19 + o, 48 + st / 2, 19 + o, 52 + st / 2, 0.9, 0.5, BONE); s.limb(45 + o, 48 - st / 2, 45 + o, 52 - st / 2, 0.9, 0.5, BONE); } }
    const hx = p === 3 ? 35 : 32; s.ball(hx, 18, 8.5, 9, c).limb(hx - 8, 16, hx - 13, 11, 2, 0.8, c).limb(hx + 8, 16, hx + 13, 11, 2, 0.8, c); eyes(s, hx, 16, 3.5, [255, 230, 60]); fangs(s, hx, 22, 4, up ? 3 : 1); if (p === 3) s.ball(30, 32, 4, 3, BLOOD); return s.outline(); },
  imp(p) { const s = new Spr(), c = [168, 74, 48], d = [128, 50, 38], st = p === 0 ? 3 : p === 1 ? -3 : 0, w = st;
    s.tri(26, 28, 4, 12 + w, 10, 36 + w, [96, 30, 36]).tri(38, 28, 60, 12 + w, 54, 36 + w, [96, 30, 36]).limb(26, 28, 4, 12 + w, 1.4, 0.8, d).limb(38, 28, 60, 12 + w, 1.4, 0.8, d);
    s.limb(27, 44, 25 - st, 54, 4, 3, d).limb(25 - st, 54, 28 - st, 61, 2.6, 2, d).limb(37, 44, 39 + st, 54, 4, 3, d).limb(39 + st, 54, 36 + st, 61, 2.6, 2, d);
    s.limb(36, 46, 48, 52, 1.8, 1.2, d).limb(48, 52, 54, 46, 1.2, 0.8, d).tri(51, 46, 57, 46, 55, 40, [230, 120, 50]).ball(32, 36, 9, 11, c).ball(32, 39, 5, 7, [206, 128, 84]);
    if (p === 2) { s.limb(24, 30, 18, 20, 3, 2.4, c).limb(18, 20, 24, 10, 2.4, 2, c).limb(40, 30, 46, 20, 3, 2.4, c).limb(46, 20, 40, 10, 2.4, 2, c); }
    else s.limb(24, 30, 17, 38, 3, 2.4, c).limb(17, 38, 21, 45, 2.4, 2, c).limb(40, 30, 47, 38, 3, 2.4, c).limb(47, 38, 43, 45, 2.4, 2, c);
    s.ball(32, 21, 8, 8, c).limb(26, 16, 20, 8, 2, 1, BONE).limb(38, 16, 44, 8, 2, 1, BONE); eyes(s, 32, 20, 3.4, [255, 180, 30]); fangs(s, 32, 25, 3, p === 2 ? 2 : 0); s.outline();
    if (p === 2) s.ball(32, 7, 6, 6, [255, 110, 20], true).ball(32, 7, 4, 4, [255, 200, 60], true).ball(32, 7, 2, 2, [255, 255, 210], true); if (p === 3) s.ball(34, 34, 4, 4, BLOOD); return s; },
  wraith(p) { const s = new Spr(), c = [112, 126, 176], d = [70, 78, 128], st = p === 0 ? 2 : p === 1 ? -2 : 0;
    for (let i = -2; i <= 2; i++) s.limb(32 + i * 5, 40, 32 + i * 6 + st * (i % 2 ? 1 : -1), 54 + (i * i * 3 + 5) % 7, 4, 1, i % 2 ? c : d);
    s.ball(32, 32, 12, 14, c).limb(32, 18, 32, 34, 9, 12, c);
    if (p === 2) s.limb(22, 30, 8, 24, 3.5, 2, c).limb(42, 30, 56, 24, 3.5, 2, c); else s.limb(22, 30, 14, 40 + st, 3.5, 2, c).limb(42, 30, 50, 40 - st, 3.5, 2, c);
    for (const [x, y] of p === 2 ? [[7, 24], [57, 24]] : [[14, 42 + st], [50, 42 - st]]) for (const o of [-2, 0, 2]) s.limb(x, y, x + o, y + 6, 1, 0.5, BONE);
    s.ball(32, 17, 9.5, 11, d).ball(32, 19, 6.5, 8, [14, 12, 26], true).ball(32, 19, 5, 6.5, BONE); s.ball(29.5, 18, 1.8, 2.2, [10, 8, 20], true).ball(34.5, 18, 1.8, 2.2, [10, 8, 20], true).dot(29, 18, [90, 240, 255]).dot(30, 18, [90, 240, 255]).dot(34, 18, [90, 240, 255]).dot(35, 18, [90, 240, 255]); s.ball(32, 23.5, 2, p === 2 ? 2.6 : 1, [16, 8, 20], true); return s.outline(); },
  brute(p) { const s = new Spr(), c = [150, 92, 96], a = [92, 96, 110], st = p === 0 ? 3 : p === 1 ? -3 : 0;
    s.limb(24, 46, 22 - st, 59, 6, 5, [82, 58, 50]).limb(40, 46, 42 + st, 59, 6, 5, [82, 58, 50]).ball(21 - st, 61, 6, 2.5, a).ball(43 + st, 61, 6, 2.5, a);
    s.ball(32, 34, 17, 15, c).ball(32, 39, 12, 10, [178, 120, 116]).limb(18, 47, 46, 47, 2.4, 2.4, [70, 46, 30]).ball(32, 47, 3.5, 3.5, [212, 176, 70]);
    if (p === 2) s.limb(16, 27, 6, 18, 6, 5, c).limb(6, 18, 9, 8, 5, 5.5, c).limb(48, 27, 58, 18, 6, 5, c).limb(58, 18, 55, 8, 5, 5.5, c); else s.limb(16, 27, 7, 38 + st, 6, 5, c).limb(7, 38 + st, 9, 48 + st, 5, 5.5, c).limb(48, 27, 57, 38 - st, 6, 5, c).limb(57, 38 - st, 55, 48 - st, 5, 5.5, c);
    s.ball(16, 25, 7, 6, a).ball(48, 25, 7, 6, a); for (const x of [13, 19, 45, 51]) s.tri(x - 2, 21, x + 2, 21, x, 14, BONE);
    s.ball(32, 18, 9, 8.5, c).limb(25, 13, 15, 10, 3, 2, BONE).limb(15, 10, 14, 3, 2, 0.8, BONE).limb(39, 13, 49, 10, 3, 2, BONE).limb(49, 10, 50, 3, 2, 0.8, BONE); eyes(s, 32, 16, 3.5, [255, 60, 40]); fangs(s, 32, 22, 4, p === 2 ? 2 : 0); s.limb(28, 25, 27, 21, 1, 0.6, BONE).limb(36, 25, 37, 21, 1, 0.6, BONE); if (p === 3) s.ball(28, 36, 5, 4, BLOOD); return s.outline(); },
  boss(p) { const s = new Spr(96, 96), c = [122, 34, 38], a = [66, 62, 78], g = [220, 170, 60], st = p === 0 ? 3 : p === 1 ? -3 : 0;
    s.tri(34, 34, 2, 10 + st, 10, 62 + st, [64, 18, 30]).tri(62, 34, 94, 10 + st, 86, 62 + st, [64, 18, 30]); for (const [x, y] of [[2, 10], [4, 36], [10, 62]]) { s.limb(34, 34, x, y + st, 2, 0.8, c); s.limb(62, 34, 96 - x, y + st, 2, 0.8, c); }
    s.limb(38, 66, 34 - st, 80, 8, 6, a).limb(34 - st, 80, 36 - st, 91, 6, 5, a).limb(58, 66, 62 + st, 80, 8, 6, a).limb(62 + st, 80, 60 + st, 91, 6, 5, a).ball(34 - st, 93, 8, 3, g).ball(62 + st, 93, 8, 3, g);
    s.ball(48, 50, 20, 21, a).ball(48, 47, 12, 12, c).ball(48, 47, 7, 7, [40, 8, 10], true).ball(48, 47, 5, 5, [255, 120, 20], true).ball(48, 47, 2.5, 2.5, [255, 240, 160], true).limb(32, 67, 64, 67, 3, 3, g);
    if (p === 2) s.limb(28, 38, 14, 28, 7, 6, c).limb(14, 28, 18, 13, 6, 6, c).limb(68, 38, 82, 28, 7, 6, c).limb(82, 28, 78, 13, 6, 6, c); else s.limb(28, 38, 15, 52 + st, 7, 6, c).limb(15, 52 + st, 19, 66 + st, 6, 6, c).limb(68, 38, 81, 52 - st, 7, 6, c).limb(81, 52 - st, 77, 66 - st, 6, 6, c);
    s.ball(27, 35, 9, 8, g).ball(69, 35, 9, 8, g); for (const x of [22, 30, 66, 74]) s.tri(x - 3, 30, x + 3, 30, x, 20, BONE);
    s.ball(48, 24, 12, 12, c).limb(39, 17, 28, 12, 4, 3, BONE).limb(28, 12, 25, 1, 3, 0.8, BONE).limb(57, 17, 68, 12, 4, 3, BONE).limb(68, 12, 71, 1, 3, 0.8, BONE); for (const x of [41, 48, 55]) s.tri(x - 3, 15, x + 3, 15, x, 5, g);
    eyes(s, 48, 22, 5, [255, 230, 80], 2.2); fangs(s, 48, 31, 6, p === 2 ? 4 : 1); return s.outline(); },
};
const sprites = {};
for (const k of Object.keys(paint)) sprites[k] = [0, 1, 2, 3].map(i => paint[k](i));
const dead = { ghoul: corpse([124, 148, 86]), imp: corpse([168, 74, 48]), wraith: corpse([112, 126, 176], BONE), brute: corpse([150, 92, 96], null, true), boss: corpse([122, 34, 38], [220, 170, 60], true) };

const mk = (f, w, h) => { const s = new Spr(w || 32, h || 32); f(s); return s; };
const item = {
  health: mk(s => { s.box(5, 10, 22, 18, [226, 224, 214]).box(5, 7, 22, 4, [190, 188, 180]).box(13, 13, 6, 13, [214, 30, 30]).box(9, 17, 14, 5, [214, 30, 30]).outline(); }),
  bighealth: mk(s => { s.ball(16, 20, 10, 9, [70, 150, 250]).box(13, 5, 6, 8, [150, 200, 250]).box(12, 3, 8, 4, [150, 100, 60]).ball(12, 17, 2.5, 3, [230, 245, 255], true).box(14, 16, 5, 11, [240, 240, 250]).box(11, 19, 11, 5, [240, 240, 250]).outline(); }),
  shells: mk(s => { for (const x of [4, 10, 16, 22]) s.box(x, 13, 6, 10, [206, 44, 34]).box(x, 23, 6, 5, [226, 180, 70]); s.outline(); }),
  cells: mk(s => { s.box(6, 9, 20, 19, [66, 72, 88]).box(9, 12, 14, 13, [40, 210, 130]).box(9, 17, 14, 2, [180, 255, 220]).box(9, 21, 14, 2, [180, 255, 220]).box(10, 5, 4, 4, [200, 200, 210]).box(18, 5, 4, 4, [200, 200, 210]).outline(); }),
  shotgun: mk(s => { s.limb(12, 20, 44, 16, 2, 1.8, [120, 124, 136]).limb(12, 23, 40, 20, 1.6, 1.6, [84, 88, 98]).limb(20, 23, 30, 21.5, 2.8, 2.8, [146, 92, 48]).limb(11, 22, 2, 28, 2.6, 3.8, [146, 92, 48]).outline(); }, 48, 32),
  plasma: mk(s => { s.box(8, 14, 26, 10, [80, 88, 112]).box(12, 11, 16, 4, [50, 220, 150]).box(34, 16, 10, 6, [120, 128, 150]).box(14, 24, 6, 6, [60, 62, 74]).box(2, 16, 6, 9, [60, 62, 74]).ball(44, 19, 3, 3, [90, 255, 190], true).outline(); }, 48, 32),
  treasure: mk(s => { s.limb(16, 20, 16, 27, 1.6, 1.6, [240, 190, 50]).ball(16, 28, 6, 2, [240, 190, 50]).ball(16, 13, 8, 8, [246, 200, 60]).ball(16, 8, 7, 2.4, [120, 80, 20]).ball(16, 14, 2.4, 2.8, [226, 40, 60]).limb(8, 9, 6, 15, 1, 1, [240, 190, 50]).limb(24, 9, 26, 15, 1, 1, [240, 190, 50]).outline(); }),
};
const key = c => mk(s => { s.ball(11, 14, 7, 7, c); for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.hypot(x + .5 - 11, y + .5 - 14) < 3) s.d[y * 32 + x] = 0; s.box(17, 12, 12, 4, c).box(22, 16, 3, 5, c).box(26, 16, 3, 4, c).outline(); });
item.keyred = key([250, 60, 44]); item.keyblue = key([70, 140, 255]);
const orb = (a, b, c) => [0, 1].map(i => mk(s => { s.ball(16, 16, 10 - i, 10 - i, a, true).ball(16, 16, 7, 7 - i, b, true).ball(16, 16, 3.5, 3.5, c, true); for (let k = 0; k < 5; k++) { const t = k * 1.257 + i * 0.6; s.limb(16 + Math.cos(t) * 8, 16 + Math.sin(t) * 8, 16 + Math.cos(t + 0.5) * 14, 16 + Math.sin(t + 0.5) * 14, 2.4, 0.6, mul(a, 1.1)); } }));
const shot = { fire: orb([214, 60, 10], [255, 150, 30], [255, 245, 190]), plasma: orb([20, 130, 100], [60, 240, 170], [230, 255, 245]),
  skull: [0, 1].map(i => mk(s => { s.ball(16, 17, 12 - i, 12, [150, 40, 190], true).ball(16, 15, 8, 8, BONE).box(12, 20, 8, 5, BONE).ball(13, 15, 2.2, 2.4, [40, 0, 50], true).ball(19, 15, 2.2, 2.4, [40, 0, 50], true); })) };
const torch = [0, 1, 2].map(i => mk(s => { s.limb(16, 44, 16, 62, 2, 2.6, [92, 88, 96]).ball(16, 62, 7, 2, [92, 88, 96]).ball(16, 42, 7, 4, [120, 100, 80]).outline(); const w = [0, 2, -2][i]; s.limb(16, 38, 16 + w, 24 - i, 6, 1.5, [226, 90, 16]); s.ball(16, 37, 5, 6, [255, 150, 30], true).ball(16 + w / 2, 34, 3.4, 6 + i % 2, [255, 210, 80], true).ball(16, 37, 2, 3.4, [255, 250, 210], true); }, 32, 64));
const portal = [0, 1, 2, 3].map(i => mk(s => { for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const dx = (x - 31.5) / 24, dy = (y - 32) / 30, d = Math.hypot(dx, dy); if (d > 1) continue; const a = Math.atan2(dy, dx) * 3 + d * 9 - i * Math.PI / 2, v = 0.5 + 0.5 * Math.sin(a); s.set(x, y, d > 0.9 ? [200, 180, 255] : mix([60, 20, 150], [120, 220, 255], v), d < 0.2 ? 1.4 : 1 - d * 0.35); } }, 64, 64));

// ---- first-person weapons, 128x96
const STEEL = [116, 120, 134], DARK = [58, 60, 70], WOOD = [140, 88, 46], SKIN = [196, 140, 104], GLOVE = [86, 62, 46];
const gun = [
  mk(s => { s.limb(66, 96, 66, 78, 11, 9, GLOVE).box(56, 40, 17, 46, STEEL).box(59, 34, 11, 10, DARK).box(62, 31, 5, 5, [200, 60, 40]).box(54, 62, 21, 5, DARK).box(58, 70, 13, 22, WOOD); for (let i = 0; i < 4; i++) s.limb(53, 74 + i * 5.4, 60, 75 + i * 5.4, 3, 3, SKIN); s.limb(76, 72, 73, 84, 3.4, 3.4, SKIN).outline(); }, 128, 96),
  mk(s => { s.limb(60, 26, 58, 74, 5, 7, STEEL).limb(71, 26, 72, 74, 5, 7, STEEL).ball(60, 25, 3.4, 2.6, [16, 16, 20], true).ball(71, 25, 3.4, 2.6, [16, 16, 20], true).limb(65, 50, 65, 66, 12, 13, WOOD); for (const y of [50, 55, 60, 65]) s.box(54, y, 23, 1, [80, 46, 24]); s.box(50, 74, 32, 24, DARK).limb(48, 60, 34, 90, 7, 10, GLOVE); for (let i = 0; i < 4; i++) s.limb(50, 52 + i * 5, 57, 51 + i * 5, 3, 3, SKIN); s.outline(); }, 128, 96),
  mk(s => { s.box(46, 50, 40, 48, [72, 80, 104]).box(52, 34, 28, 22, [98, 106, 132]).box(57, 24, 18, 14, DARK).ball(66, 27, 6, 4, [90, 255, 190], true).ball(66, 27, 3, 2, [235, 255, 250], true); for (let i = 0; i < 4; i++) s.box(54, 60 + i * 8, 24, 4, i % 2 ? [40, 190, 130] : [70, 250, 180]); s.box(42, 56, 6, 30, DARK).box(84, 56, 6, 30, DARK).limb(94, 66, 104, 94, 6, 11, GLOVE); for (let i = 0; i < 4; i++) s.limb(89, 62 + i * 5.4, 95, 62 + i * 5.4, 3, 3, SKIN); s.outline(); }, 128, 96),
];
const flashAt = [[64, 34], [65, 22], [66, 25]];
root.Art = { S, walls, cracked, doors, floors, ceils, sprites, dead, item, shot, torch, portal, gun, flashAt, rgba };
})(window);
