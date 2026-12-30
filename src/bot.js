// A bot that plays through the same input object a person drives.
// Fairness: it reads only map cells the player has seen, monsters, shots and items currently in
// view, and its own HUD numbers. It reacts after a delay, turns at a limited speed and aims imperfectly.
(function (root) {
'use strict';
const L = typeof module !== 'undefined' && module.exports ? require('./logic.js') : root.Logic;
const { angDiff, clamp } = L, DT = L.TICK, REACT = 0.2, TURN = 5.5;

function makeBot(seed) {
  const R = L.rng((seed | 0) ^ 0x77777);
  let level = 0, items, foes, path = null, goal = null, replan = 0, side = 1, sideT = 0, stuck = 0, lx = 0, ly = 0, jig = 0, jx = 0, jy = 0, useT = 0, scan = 0, portal, viewed, bad, vt = 0;
  const reset = g => { level = g.level; items = new Map(); foes = new Map(); path = null; goal = null; replan = 0; portal = null; viewed = new Float64Array(g.L.W * g.L.H).fill(-1); bad = new Map(); scan = 0; };

  function observe(g) {
    const p = g.p;
    for (const it of g.items) if (L.visible(g, it.x, it.y)) items.set(it.id, { id: it.id, kind: it.kind, x: it.x, y: it.y });
    for (const [id, it] of items) if (L.visible(g, it.x, it.y) && !g.items.some(q => q.id === id)) items.delete(id);
    if (g.L.portal.active && L.visible(g, g.L.portal.x, g.L.portal.y)) portal = { x: g.L.portal.x, y: g.L.portal.y };
    const now = new Set();
    for (const m of g.monsters) if (m.state !== 'dead' && L.visible(g, m.x, m.y)) {
      now.add(m.id); const f = foes.get(m.id) || { since: g.time }; if (g.time - f.last > 0.7) f.since = g.time;
      Object.assign(f, { id: m.id, type: m.type, x: m.x, y: m.y, state: m.state, dx: m.dx, dy: m.dy, last: g.time, r: m.r, d: Math.hypot(m.x - p.x, m.y - p.y) }); foes.set(m.id, f);
    }
    for (const [id, f] of foes) if (!now.has(id) && (g.time - f.last > 4 || L.visible(g, f.x, f.y))) foes.delete(id);
    return [...foes.values()].filter(f => now.has(f.id) && g.time - f.since > REACT).sort((a, b) => a.d - b.d);
  }
  // cells the bot believes it can walk through; a secret door just looks like a wall
  function passable(g, c) {
    const l = g.L; if (!g.seen[c]) return false; const v = l.map[c]; if (v === 0) return true; if (v !== L.DOOR) return false;
    const d = l.doors[l.doorAt[c]]; return d.type === 'normal' || (d.type !== 'secret' && !!g.p.keys[d.type]);
  }
  function plan(g) {
    const l = g.L, W = l.W, p = g.p, s = Math.floor(p.y) * W + Math.floor(p.x), dist = new Int32Array(W * l.H).fill(-1), prev = new Int32Array(W * l.H).fill(-1), q = [s];
    dist[s] = 0; let best = null, bestCost = 1e9;
    for (let i = 0; i < q.length; i++) { const c = q[i]; for (const o of [1, -1, W, -W]) { const k = c + o; if (dist[k] >= 0 || !passable(g, k)) continue; dist[k] = dist[c] + 1; prev[k] = c; q.push(k); } }
    const offer = (c, cost, kind, e) => { if (dist[c] < 0 || (bad.get(c) || 0) > g.time) return; cost += dist[c] - (goal && goal.c === c ? 6 : 0); if (cost < bestCost) { bestCost = cost; best = { c, kind, x: e ? e.x : c % W + 0.5, y: e ? e.y : ((c / W) | 0) + 0.5 }; } };
    const cell = e => Math.floor(e.y) * W + Math.floor(e.x), missing = 100 - p.hp;
    for (const it of items.values()) {
      const c = cell(it);
      if (it.kind.startsWith('key')) offer(c, -60, 'key', it);
      else if (it.kind === 'shotgun' || it.kind === 'plasma') offer(c, -40, 'gun', it);
      else if (it.kind === 'health') { if (missing >= 20) offer(c, p.hp < 45 ? -80 : p.hp < 70 ? -15 : 0, 'health', it); }
      else if (it.kind === 'shells') { if (p.ammo.shells < 34 && p.owned[1]) offer(c, -5, 'ammo', it); }
      else if (it.kind === 'cells') { if (p.ammo.cells < 170 && p.owned[2]) offer(c, -5, 'ammo', it); }
      else if (it.kind === 'treasure') offer(c, 4, 'treasure', it);
    }
    // explore first (it finds guns, ammo and health), then leave
    for (const c of q) if (c !== s) for (const o of [1, -1, W, -W]) if (!g.seen[c + o]) { offer(c, 8, 'explore'); break; }
    for (const d of l.doors) { const c = d.y * W + d.x; if (g.seen[c] && passable(g, c)) { for (const o of [1, -1, W, -W]) if (!g.seen[c + o]) { offer(c, 8, 'explore'); break; } } }
    if (portal) offer(cell(portal), 60, 'exit', portal);
    // nothing left to find: patrol whichever known spot has gone unseen the longest
    if (!best) { let old = g.time - 5; for (const c of q) if (l.map[c] === 0 && viewed[c] < old && (bad.get(c) || 0) <= g.time) { old = viewed[c]; best = { c, kind: 'patrol', x: c % W + 0.5, y: ((c / W) | 0) + 0.5 }; } }
    goal = best; path = null; if (!best) return;
    path = []; for (let c = best.c; c !== s && c >= 0; c = prev[c]) path.unshift(c);
  }

  return function bot(g) {
    if (g.level !== level) reset(g);
    const p = g.p, l = g.L, W = l.W, inp = { fwd: 0, strafe: 0, turn: 0, fire: false, use: false }, seen = observe(g);
    let wx = 0, wy = 0, look = null;
    if (--vt <= 0) { vt = 15; const cx = Math.floor(p.x), cy = Math.floor(p.y);
      for (let y = Math.max(0, cy - 9); y <= Math.min(l.H - 1, cy + 9); y++) for (let x = Math.max(0, cx - 9); x <= Math.min(W - 1, cx + 9); x++) if (g.seen[y * W + x] && l.map[y * W + x] === 0 && L.visible(g, x + 0.5, y + 0.5)) viewed[y * W + x] = g.time; }
    // follow a path to the current goal
    if (--replan <= 0 || !path) { plan(g); replan = 20; }
    let step = null;
    if (path && path.length) {
      while (path.length > 1 && Math.floor(p.y) * W + Math.floor(p.x) === path[0]) path.shift();
      step = path[0]; const tx = step % W + 0.5, ty = ((step / W) | 0) + 0.5; let dx = tx - p.x, dy = ty - p.y;
      const here = [Math.floor(p.x), Math.floor(p.y)];
      if (step % W !== here[0] && Math.abs(dy) > 0.2) dx *= 0.15; if (((step / W) | 0) !== here[1] && Math.abs(dx) > 0.2) dy *= 0.15;
      const ln = Math.hypot(dx, dy) || 1; wx = dx / ln; wy = dy / ln; look = Math.atan2(ty - p.y, tx - p.x);
      if (path.length > 2) { const c = path[2]; const a = Math.atan2(((c / W) | 0) + 0.5 - p.y, c % W + 0.5 - p.x); if (L.los(l, p.x, p.y, c % W + 0.5, ((c / W) | 0) + 0.5)) look = a; }
      if (path.length === 1 && ln < 0.35 && goal && (goal.kind === 'explore' || goal.kind === 'patrol')) { path = null; scan = 0.7; }
      const k = l.doorAt[step]; if (k >= 0 && l.doors[k].open < 0.8) { look = Math.atan2(ty - p.y, tx - p.x); if (l.doors[k].dir <= 0 && Math.abs(angDiff(look, p.a)) < 0.5 && (useT -= DT) <= 0) { inp.use = true; useT = 0.35; } }
    }
    if (goal && path && !path.length && goal.kind !== 'explore') { // same cell: walk right onto it
      const dx = goal.x - p.x, dy = goal.y - p.y, ln = Math.hypot(dx, dy); if (ln > 0.05) { wx = dx / ln; wy = dy / ln; look = Math.atan2(dy, dx); } }
    if (scan > 0 && !seen.length) { scan -= DT; look = p.a + 1; wx = wy = 0; }

    // fight
    const f = seen[0];
    if (f) {
      let t = f; for (const o of seen) if (o.type === 'imp' && f.d > 4 && o.d < f.d + 3) { t = o; break; }
      const near = seen.filter(o => o.d < 5).length, big = t.type === 'boss' || t.type === 'brute';
      let want = 0;
      if (p.owned[2] && p.ammo.cells > 0 && (big || near > 1 || p.hp < 50 || p.ammo.cells > 60) && t.d < 10) want = 2;
      else if (p.owned[1] && p.ammo.shells > 0 && t.d < (big ? 6 : 4.5)) want = 1;
      if (want !== p.weapon && p.cool <= 0) inp.weapon = want;
      const wob = Math.sin(g.time * 2.3 + seed) * 0.03, at = Math.atan2(t.y - p.y, t.x - p.x);
      look = at + wob; inp.fire = Math.abs(angDiff(at, p.a)) < Math.atan2(t.r, t.d) + 0.03;
      // movement: back off from close threats, circle, sidestep shots and charges
      const ux = (t.x - p.x) / t.d, uy = (t.y - p.y) / t.d;
      if ((sideT -= DT) <= 0) { sideT = 0.5 + R() * 1.1; side = R() < 0.5 ? 1 : -1; }
      let mx = -uy * side, my = ux * side; const keep = big ? 4.5 : t.type === 'imp' ? 3 : 3.2;
      const hold = goal && goal.kind === 'health' && p.hp < 45;
      if (!hold) {
        if (t.d < keep) { mx = mx * 0.6 - ux; my = my * 0.6 - uy; } else if (t.d > 7) { mx = mx * 0.7 + ux * 0.6; my = my * 0.7 + uy * 0.6; }
        for (const o of seen) if (o !== t && o.d < 2.5) { mx -= (o.x - p.x) / o.d; my -= (o.y - p.y) / o.d; }
      } else { mx = wx; my = wy; }
      for (const o of seen) if ((o.state === 'charge' || o.state === 'windup' && o.type !== 'imp') && o.d < 7 && o.d > 1.3) { const ox = (o.x - p.x) / o.d, oy = (o.y - p.y) / o.d; mx = -oy * side * 2 + mx * 0.3; my = ox * side * 2 + my * 0.3; }
      wx = mx; wy = my;
    } else {
      // turn to face something that just hit us, or a monster that slipped out of view
      if (p.hurt > 0.15 && p.hurtFrom !== undefined) look = p.hurtFrom;
      else { let r = null; for (const o of foes.values()) if (o.state !== 'idle' && g.time - o.last < 1.2 && (!r || o.last > r.last)) r = o; if (r) look = Math.atan2(r.y - p.y, r.x - p.x); }
    }
    let dodge = null, soon = 0.9;
    for (const s of g.shots) if (!s.mine && L.visible(g, s.x, s.y)) {
      const rx = p.x - s.x, ry = p.y - s.y, sp = Math.hypot(s.vx, s.vy), al = (rx * s.vx + ry * s.vy) / sp, off = (rx * s.vy - ry * s.vx) / sp;
      if (al > 0 && al / sp < soon && Math.abs(off) < 0.6) { soon = al / sp; const q = off >= 0 ? 1 : -1; dodge = [s.vy / sp * q, -s.vx / sp * q]; } }
    if (dodge) { if (L.blocked(l, p.x + dodge[0] * 0.5, p.y + dodge[1] * 0.5, p.r)) dodge = [-dodge[0], -dodge[1]]; if (!L.blocked(l, p.x + dodge[0] * 0.5, p.y + dodge[1] * 0.5, p.r)) { wx = dodge[0]; wy = dodge[1]; } }
    if ((f || dodge) && (wx || wy)) { // do not back into a wall: pick the closest open heading
      const a0 = Math.atan2(wy, wx); for (const o of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2.1, -2.1]) { const a = a0 + o * side, x = Math.cos(a), y = Math.sin(a); if (!L.blocked(l, p.x + x * 0.45, p.y + y * 0.45, p.r)) { wx = x; wy = y; break; } } }

    // unstick
    if (!f && (wx || wy) && !(step !== null && l.doorAt[step] >= 0 && l.doors[l.doorAt[step]].open < 1)) {
      if (Math.hypot(p.x - lx, p.y - ly) > 0.4) { lx = p.x; ly = p.y; stuck = 0; } else if ((stuck += DT) > 1.5) { stuck = 0; jig = 0.4; const a = R() * 6.28; jx = Math.cos(a); jy = Math.sin(a); if (goal) bad.set(goal.c, g.time + 6); path = null; }
    } else { stuck = 0; lx = p.x; ly = p.y; }
    if (jig > 0) { jig -= DT; wx = jx; wy = jy; }

    if (look !== null) inp.turn = clamp(angDiff(look, p.a) * 0.25, -TURN * DT, TURN * DT);
    const ln = Math.hypot(wx, wy); if (ln > 0) { wx /= ln; wy /= ln; }
    const c = Math.cos(p.a), s = Math.sin(p.a); inp.fwd = wx * c + wy * s; inp.strafe = -wx * s + wy * c;
    inp.goal = goal && goal.kind;
    return inp;
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeBot; else root.makeBot = makeBot;
})(typeof window !== 'undefined' ? window : globalThis);
