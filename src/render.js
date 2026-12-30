// Software 3D: textured walls, floors, ceilings, doors, sprites and particles into a pixel buffer.
(function (root) {
'use strict';
const A = root.Art, L = root.Logic, S = 64;
const FOG = [null, [10, 8, 8], [6, 14, 18], [10, 10, 16], [16, 12, 8], [24, 6, 4]], AMB = [0, 0.66, 0.66, 0.64, 0.6, 0.72];
const LR = 4; // light samples per map cell
let W = 0, H = 0, img, buf, zbuf, off, octx, lightFor = null, light, parts = [];
function resize(w, h) { if (w === W && h === H) return; W = w; H = h; off = document.createElement('canvas'); off.width = W; off.height = H; octx = off.getContext('2d'); img = octx.createImageData(W, H); buf = new Uint32Array(img.data.buffer); zbuf = new Float32Array(W); }
function bakeLight(l) {
  lightFor = l; const w = l.W * LR, h = l.H * LR; light = new Float32Array(w * h);
  const lamps = l.torches.map(t => [t.x, t.y, 1]); lamps.push([l.portal.x, l.portal.y, 0.7]);
  for (const [tx, ty, k] of lamps) { const R = 6.5; for (let y = Math.max(0, ((ty - R) * LR) | 0); y < Math.min(h, (ty + R) * LR); y++) for (let x = Math.max(0, ((tx - R) * LR) | 0); x < Math.min(w, (tx + R) * LR); x++) {
    const wx = (x + 0.5) / LR, wy = (y + 0.5) / LR, d = Math.hypot(wx - tx, wy - ty); if (d > R) continue; if (l.map[(wy | 0) * l.W + (wx | 0)] !== 0 && l.map[(wy | 0) * l.W + (wx | 0)] !== L.DOOR) continue; if (!L.los(l, tx, ty, wx, wy)) continue; const f = 1 - d / R; light[y * w + x] += f * f * 1.15 * k; } }
}
const lit = (x, y) => { const l = lightFor; const i = ((y * LR) | 0) * l.W * LR + ((x * LR) | 0); return light[i] || 0; };

function draw(g, fx) { // fx: {time, flash, shake, bob}
  const l = g.L, p = g.p; if (lightFor !== l) { bakeLight(l); parts = []; }
  const map = l.map, MW = l.W, n = g.level, fog = FOG[n], amb = AMB[n] + fx.flash * 0.5, warmG = n === 2 ? 0.95 : 0.74, warmB = n === 2 ? 0.8 : 0.46, flick = 0.94 + 0.06 * Math.sin(fx.time * 11) * Math.sin(fx.time * 7.3);
  const proj = Math.max(W / 1.5, H * 0.72), hor = Math.round(H / 2 + fx.bob + fx.shake * (Math.random() - 0.5) * 10), fdx = Math.cos(p.a), fdy = Math.sin(p.a), pl = W / 2 / proj, plx = -fdy * pl, ply = fdx * pl;
  const FD = 0.03, fr = fog[0], fgn = fog[1], fb = fog[2];
  // floor and ceiling
  const ft = A.floors[n], ct = A.ceils[n], lw = MW * LR;
  for (let y = 0; y < H; y++) {
    const dy = y + 0.5 - hor, down = dy > 0, t = down ? ft : ct, dist = 0.5 * proj / Math.max(0.5, Math.abs(dy)); let i = y * W;
    if (dist > 26) { const c = A.rgba(fr, fgn, fb); for (let x = 0; x < W; x++) buf[i++] = c; continue; }
    let wx = p.x + (fdx - plx) * dist, wy = p.y + (fdy - ply) * dist; const sx = 2 * plx * dist / W, sy = 2 * ply * dist / W, f = 1 / (1 + dist * dist * FD), k = down ? 1 : 0.8;
    for (let x = 0; x < W; x++, wx += sx, wy += sy) {
      const li = light[((wy * LR) | 0) * lw + ((wx * LR) | 0)] * flick || 0, c = t[((wy * 64) & 63) * 64 + ((wx * 64) & 63)], b = f * k * 256, r = ((c & 255) * b * (amb + li) + fr * (256 - f * 256)) | 0, gg = ((c >> 8 & 255) * b * (amb + li * warmG) + fgn * (256 - f * 256)) | 0, bb = ((c >> 16 & 255) * b * (amb + li * warmB) + fb * (256 - f * 256)) | 0;
      buf[i++] = 0xFF000000 | (bb > 65279 ? 255 : bb >> 8) << 16 | (gg > 65279 ? 255 : gg >> 8) << 8 | (r > 65279 ? 255 : r >> 8);
    }
  }
  // walls
  for (let x = 0; x < W; x++) {
    const cam = 2 * (x + 0.5) / W - 1, rx = fdx + plx * cam, ry = fdy + ply * cam; let cx = Math.floor(p.x), cy = Math.floor(p.y);
    const ddx = Math.abs(1 / rx), ddy = Math.abs(1 / ry), sx = rx > 0 ? 1 : -1, sy = ry > 0 ? 1 : -1;
    let tx = (rx > 0 ? cx + 1 - p.x : p.x - cx) * ddx, ty = (ry > 0 ? cy + 1 - p.y : p.y - cy) * ddy, side = 0, dist = 0, tex = null, u = 0;
    for (let it = 0; it < 90; it++) {
      const c = cy * MW + cx;
      if (map[c] === L.DOOR) { // door slab across the middle of its cell; also catches a viewer standing in the doorway
        const d = l.doors[l.doorAt[c]];
        if (d.type !== 'secret') { const t = d.horiz ? (cx + 0.5 - p.x) / rx : (cy + 0.5 - p.y) / ry, hit = d.horiz ? p.y + ry * t - cy : p.x + rx * t - cx;
          if (t > 0.01 && hit >= 0 && hit < 1 && hit < 1 - d.open) { dist = t; u = hit + d.open; tex = A.doors[d.type]; side = d.horiz ? 0 : 1; break; } }
      }
      if (tx < ty) { dist = tx; tx += ddx; cx += sx; side = 0; } else { dist = ty; ty += ddy; cy += sy; side = 1; }
      const v = map[cy * MW + cx]; if (v === 0) continue;
      u = side ? p.x + rx * dist : p.y + ry * dist; u -= Math.floor(u);
      if (v === L.DOOR) { const d = l.doors[l.doorAt[cy * MW + cx]]; if (d.type === 'secret' && u < 1 - d.open) { u += d.open; tex = A.cracked[l.wallTex]; break; } continue; }
      tex = A.walls[v]; break;
    }
    if (!tex) { zbuf[x] = 99; continue; }
    zbuf[x] = dist; const hh = proj / dist, top = hor - hh / 2, y0 = Math.max(0, Math.ceil(top - 0.5)), y1 = Math.min(H - 1, Math.ceil(top + hh - 0.5) - 1), f = 1 / (1 + dist * dist * FD), k = side ? 0.78 : 1;
    const li = lit(p.x + rx * (dist - 0.06), p.y + ry * (dist - 0.06)) * flick, mr = 256 * f * k * (amb + li), mg = 256 * f * k * (amb + li * warmG), mb = 256 * f * k * (amb + li * warmB), ar = fr * (256 - f * 256), ag = fgn * (256 - f * 256), ab = fb * (256 - f * 256);
    const tu = (u * 64) & 63, st = 64 / hh; let tv = (y0 + 0.5 - top) * st;
    for (let y = y0, i = y0 * W + x; y <= y1; y++, i += W, tv += st) { const c = tex[(tv & 63) * 64 + tu], r = (c & 255) * mr + ar, gg = (c >> 8 & 255) * mg + ag, b = (c >> 16 & 255) * mb + ab; buf[i] = 0xFF000000 | (b > 65279 ? 255 : b >> 8) << 16 | (gg > 65279 ? 255 : gg >> 8) << 8 | (r > 65279 ? 255 : r >> 8); }
  }
  // sprites, far to near
  const list = [], t = fx.time;
  const add = (x, y, spr, h, z, o) => { const dx = x - p.x, dy = y - p.y, d = dx * fdx + dy * fdy; if (d < 0.12) return; list.push(Object.assign({ x, y, d, s: -dx * fdy + dy * fdx, spr, h, z }, o)); };
  for (const q of l.torches) add(q.x, q.y, A.torch[((t * 9 + q.x * 3) | 0) % 3], 0.62, 0, { glow: 0.9 });
  if (l.portal.active) add(l.portal.x, l.portal.y, A.portal[((t * 8) | 0) % 4], 0.85, 0.05, { glow: 1 });
  for (const q of g.items) add(q.x, q.y, A.item[q.kind], q.kind === 'shotgun' || q.kind === 'plasma' ? 0.34 : 0.3, 0.04 + 0.03 * Math.sin(t * 3 + q.id), { glow: q.kind.startsWith('key') ? 1 : 0.6 });
  for (const m of g.monsters) { const big = m.type === 'boss' ? 1.0 : m.type === 'brute' ? 0.86 : m.type === 'wraith' ? 0.7 : 0.72;
    if (m.state === 'dead') { const age = -m.t; if (age < 0.35) add(m.x, m.y, A.sprites[m.type][3], big * (1 - age * 2), 0, { flash: age < 0.08 ? 0.6 : 0, wide: 1 / (1 - age * 1.2) }); else add(m.x, m.y, A.dead[m.type], m.type === 'boss' ? 0.9 : 0.6, 0, {}); continue; }
    const fr2 = m.state === 'pain' || m.state === 'stun' ? 3 : m.state === 'windup' || m.state === 'charge' ? 2 : m.state === 'idle' ? 0 : ((m.anim * 2.6) | 0) % 2;
    add(m.x, m.y, A.sprites[m.type][fr2], big, m.type === 'wraith' ? 0.12 + 0.04 * Math.sin(t * 4 + m.id) : 0, { flash: m.hurt > 0 ? 0.55 : m.state === 'windup' && ((t * 14) | 0) % 2 ? 0.22 : 0, ghost: m.type === 'wraith' && m.state === 'chase', glow: m.type === 'boss' ? 0.55 : 0.12, stun: m.state === 'stun' }); }
  for (const q of g.shots) add(q.x, q.y, A.shot[q.kind][((t * 16) | 0) % 2], q.kind === 'plasma' ? 0.16 : q.kind === 'skull' ? 0.26 : 0.22, 0.4, { glow: 1.1 });
  for (const q of parts) add(q.x, q.y, null, q.s, q.z, { col: q.c, glow: q.g });
  list.sort((a, b) => b.d - a.d);
  for (const o of list) {
    const sc = proj / o.d, h = o.h * sc, w = o.spr ? h * o.spr.w / o.spr.h * (o.wide || 1) : h, mx = W / 2 + o.s * sc, base = hor + 0.5 * sc - o.z * sc, x0 = Math.max(0, Math.ceil(mx - w / 2 - 0.5)), x1 = Math.min(W - 1, Math.ceil(mx + w / 2 - 0.5) - 1), top = base - h, y0 = Math.max(0, Math.ceil(top - 0.5)), y1 = Math.min(H - 1, Math.ceil(base - 0.5) - 1);
    if (x1 < x0 || y1 < y0) continue;
    const f = 1 / (1 + o.d * o.d * FD), li = lit(o.x, o.y), gl = o.glow || 0, b = Math.max(gl, f * 1.05) * 256, mr = Math.max(gl * 256 * Math.max(f, 0.5), b * (amb + li)), mg = Math.max(gl * 256 * Math.max(f, 0.5), b * (amb + li * warmG)), mb = Math.max(gl * 256 * Math.max(f, 0.5), b * (amb + li * warmB)), fl = (o.flash || 0) * 65280, d = o.spr && o.spr.d, sw = o.spr && o.spr.w, sh = o.spr && o.spr.h;
    for (let x = x0; x <= x1; x++) { if (zbuf[x] < o.d) continue; const u = o.spr ? Math.min(sw - 1, ((x + 0.5 - (mx - w / 2)) / w * sw) | 0) : 0;
      for (let y = y0, i = y0 * W + x; y <= y1; y++, i += W) { const c = o.spr ? d[Math.min(sh - 1, ((y + 0.5 - top) / h * sh) | 0) * sw + u] : o.col; if (!c) continue;
        let r = (c & 255) * mr + fl, gg = (c >> 8 & 255) * mg + fl, bb = (c >> 16 & 255) * mb + fl; if (o.stun) { r *= 0.8; bb *= 1.3; }
        if (o.ghost) { const q = buf[i]; r = r * 0.55 + (q & 255) * 115; gg = gg * 0.55 + (q >> 8 & 255) * 115; bb = bb * 0.7 + (q >> 16 & 255) * 115; }
        buf[i] = 0xFF000000 | (bb > 65279 ? 255 : bb >> 8) << 16 | (gg > 65279 ? 255 : gg >> 8) << 8 | (r > 65279 ? 255 : r >> 8); } }
  }
  octx.putImageData(img, 0, 0); return off;
}
function burst(x, y, z, c, n, o = {}) { for (let i = 0; i < n && parts.length < 400; i++) { const a = Math.random() * 6.28, v = Math.random() * (o.v || 1.6); parts.push({ x, y, z: z + Math.random() * 0.1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: Math.random() * (o.up || 2), c: A.rgba(...c.map(q => Math.max(0, Math.min(255, q * (0.7 + Math.random() * 0.5))))), s: (o.s || 0.03) * (0.6 + Math.random() * 0.8), t: (o.t || 0.6) * (0.5 + Math.random()), g: o.g || 0 }); } }
function tick(dt) { for (const q of parts) { q.t -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz -= 6 * dt; if (q.z < 0) { q.z = 0; q.vx = q.vy = q.vz = 0; } } parts = parts.filter(q => q.t > 0); }
root.Render = { resize, draw, burst, tick, get w() { return W; }, get h() { return H; } };
})(window);
