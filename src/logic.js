// Game logic only: no DOM, no drawing. Runs unchanged in Node and the browser.
(function (root) {
'use strict';
const TICK = 1 / 60, SLOT = 12, LEVELS = 5;
const DOOR = 100; // map value for any door cell
const TAU = Math.PI * 2;

function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  f.pick = a => a[Math.floor(f() * a.length)];
  f.shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return f;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

const WEAPONS = [
  { name: 'PISTOL', ammo: null, rate: 0.30, pellets: 1, dmg: 11, spread: 0.012 },
  { name: 'SHOTGUN', ammo: 'shells', rate: 0.85, pellets: 8, dmg: 8, spread: 0.085 },
  { name: 'PLASMA', ammo: 'cells', rate: 0.11, pellets: 0, dmg: 14, spread: 0.02 },
];
const MAX_AMMO = { shells: 40, cells: 200 };
const MONSTERS = {
  ghoul:  { hp: 35, speed: 2.7, r: 0.28, dmg: 9, score: 100, pain: 0.5 },
  imp:    { hp: 42, speed: 1.9, r: 0.28, dmg: 11, score: 150, pain: 0.45 },
  wraith: { hp: 28, speed: 3.6, r: 0.25, dmg: 9, score: 200, pain: 0.3 },
  brute:  { hp: 150, speed: 1.4, r: 0.38, dmg: 24, score: 400, pain: 0.08 },
  boss:   { hp: 1300, speed: 1.9, r: 0.45, dmg: 26, score: 5000, pain: 0 },
};
const LEVEL_DEF = [
  { name: 'THE CELLARS',    cols: 3, rows: 3, keys: 1, budget: 1.7, mix: { ghoul: 5, imp: 2 } },
  { name: 'FLOODED VAULTS', cols: 4, rows: 3, keys: 1, budget: 2.3, mix: { ghoul: 4, imp: 3, wraith: 2 } },
  { name: 'THE IRON HALLS', cols: 4, rows: 3, keys: 2, budget: 3.0, mix: { ghoul: 3, imp: 3, wraith: 2, brute: 1 } },
  { name: 'BONE GALLERY',   cols: 4, rows: 4, keys: 2, budget: 3.5, mix: { ghoul: 3, imp: 4, wraith: 3, brute: 2 } },
  { name: "WARDEN'S KEEP",  cols: 4, rows: 3, keys: 2, budget: 3.8, mix: { ghoul: 3, imp: 4, wraith: 3, brute: 2 } },
];
const COST = { ghoul: 1, imp: 1.2, wraith: 1.2, brute: 3 };

// ---------------------------------------------------------------- level generation
// Rooms sit in a grid of slots. A random spanning tree joins them. Locked doors go on
// edges of the start->exit path, so each one cuts the tree into zones; extra loops are only
// added inside a zone, and each key is placed in a zone you can reach before its door.
function generateLevel(seed, n) {
  const R = rng((Math.imul(seed | 0, 7919) + n * 104729) ^ 0x5bd1e995);
  const def = LEVEL_DEF[n - 1], { cols, rows } = def;
  const W = cols * SLOT + 1, H = rows * SLOT + 1;
  const map = new Uint8Array(W * H), doorAt = new Int16Array(W * H).fill(-1);
  const wallTex = (n - 1) % 5 + 1;
  map.fill(wallTex);
  const N = cols * rows, rooms = [];
  const nbrs = i => { const c = i % cols, r = (i / cols) | 0, o = [];
    if (c > 0) o.push(i - 1); if (c < cols - 1) o.push(i + 1); if (r > 0) o.push(i - cols); if (r < rows - 1) o.push(i + cols); return o; };
  const start = R.pick([0, cols - 1, N - cols, N - 1]);
  // spanning tree
  const parent = new Array(N).fill(-1), depth = new Array(N).fill(-1), active = [start];
  depth[start] = 0;
  while (active.length) {
    const k = R() < 0.65 ? active.length - 1 : R.int(0, active.length - 1), i = active[k];
    const free = nbrs(i).filter(j => depth[j] < 0);
    if (!free.length) { active.splice(k, 1); continue; }
    const j = R.pick(free); parent[j] = i; depth[j] = depth[i] + 1; active.push(j);
  }
  let exit = start;
  for (let i = 0; i < N; i++) if (depth[i] > depth[exit]) exit = i;
  const path = []; for (let i = exit; i !== -1; i = parent[i]) path.unshift(i);
  // path[k] is the room behind the k-th locked edge; k>=2 leaves a non-start room for the key
  const last = path.length - 1, cuts = [];
  if (def.keys === 1) cuts.push(R.int(2, last));
  else { const b = n === LEVELS ? last : R.int(3, last); cuts.push(R.int(2, b - 1), b); }
  const lockOf = {}; cuts.forEach((k, z) => { lockOf[path[k]] = z === 0 ? 'red' : 'blue'; });
  const zone = new Array(N).fill(0);
  const zoneOf = i => { let z = 0; while (i !== -1) { if (lockOf[i]) z++; i = parent[i]; } return z; };
  for (let i = 0; i < N; i++) zone[i] = zoneOf(i);

  for (let i = 0; i < N; i++) {
    const c = i % cols, r = (i / cols) | 0, big = i === exit && n === LEVELS;
    const w = big ? 9 : R.int(5, 9), h = big ? 9 : R.int(5, 9);
    const x0 = c * SLOT + 2 + R.int(0, 9 - w), y0 = r * SLOT + 2 + R.int(0, 9 - h);
    const room = { id: i, x0, y0, x1: x0 + w - 1, y1: y0 + h - 1, w, h, zone: zone[i], sides: {}, doors: [] };
    rooms.push(room);
    for (let y = y0; y <= room.y1; y++) for (let x = x0; x <= room.x1; x++) map[y * W + x] = 0;
  }
  const doors = [];
  const addDoor = (x, y, type, horiz) => { const c = y * W + x; map[c] = DOOR; doorAt[c] = doors.length;
    doors.push({ x, y, type, horiz, open: 0, dir: 0, timer: 0 }); };
  const carve = (x, y) => { if (map[y * W + x] !== DOOR) map[y * W + x] = 0; };
  function connect(a, b, lock) {
    if (a > b) [a, b] = [b, a];
    const A = rooms[a], B = rooms[b], type = lock || (R() < 0.6 ? 'normal' : null);
    if (b === a + 1) {
      const ya = R.int(A.y0, A.y1), yb = R.int(B.y0, B.y1), bx = (a % cols + 1) * SLOT;
      for (let x = A.x1 + 1; x <= bx; x++) carve(x, ya);
      for (let y = Math.min(ya, yb); y <= Math.max(ya, yb); y++) carve(bx, y);
      for (let x = bx; x < B.x0; x++) carve(x, yb);
      A.sides.R = B.sides.L = true; A.doors.push([A.x1, ya]); B.doors.push([B.x0, yb]);
      if (type) R() < 0.5 ? addDoor(A.x1 + 1, ya, type, true) : addDoor(B.x0 - 1, yb, type, true);
    } else {
      const xa = R.int(A.x0, A.x1), xb = R.int(B.x0, B.x1), by = (((a / cols) | 0) + 1) * SLOT;
      for (let y = A.y1 + 1; y <= by; y++) carve(xa, y);
      for (let x = Math.min(xa, xb); x <= Math.max(xa, xb); x++) carve(x, by);
      for (let y = by; y < B.y0; y++) carve(xb, y);
      A.sides.B = B.sides.T = true; A.doors.push([xa, A.y1]); B.doors.push([xb, B.y0]);
      if (type) R() < 0.5 ? addDoor(xa, A.y1 + 1, type, false) : addDoor(xb, B.y0 - 1, type, false);
    }
  }
  for (let i = 0; i < N; i++) if (parent[i] >= 0) connect(parent[i], i, lockOf[i]);
  for (let i = 0; i < N; i++) for (const j of nbrs(i))
    if (j > i && parent[i] !== j && parent[j] !== i && zone[i] === zone[j] && R() < 0.35) connect(i, j, null);

  // secret closets on unused room sides
  const secrets = [], want = R.int(1, 2);
  const cand = [];
  for (const rm of rooms) if (!(n === LEVELS && rm.id === exit)) for (const s of ['L', 'R', 'T', 'B']) if (!rm.sides[s]) cand.push([rm, s]);
  R.shuffle(cand);
  for (const [rm, s] of cand) {
    if (secrets.length >= want) break;
    const c = rm.id % cols, r = (rm.id / cols) | 0, cells = [];
    const along = s === 'L' || s === 'R', dir = s === 'R' || s === 'B' ? 1 : -1;
    const edge = s === 'L' ? rm.x0 : s === 'R' ? rm.x1 : s === 'T' ? rm.y0 : rm.y1;
    const base = (along ? c : r) * SLOT;
    const limit = dir > 0 ? base + SLOT - 1 : base + 1;           // stay clear of slot boundaries
    const depthAvail = Math.min(2, Math.abs(limit - edge) - 1);
    if (depthAvail < 1) continue;
    const mid = along ? R.int(rm.y0 + 1, rm.y1 - 1) : R.int(rm.x0 + 1, rm.x1 - 1);
    for (let d = 2; d < 2 + depthAvail; d++) for (let o = -1; o <= 1; o++) cells.push(along ? [edge + dir * d, mid + o] : [mid + o, edge + dir * d]);
    for (const [x, y] of cells) map[y * W + x] = 0;
    along ? addDoor(edge + dir, mid, 'secret', true) : addDoor(mid, edge + dir, 'secret', false);
    secrets.push({ cells, found: false, room: rm.id });
  }

  // contents
  const items = [], monsters = [], torches = [], used = new Set();
  let nextId = 1;
  const addItem = (kind, x, y) => items.push({ id: nextId++, kind, x: x + 0.5, y: y + 0.5 });
  const addMonster = (type, x, y) => { monsters.push(makeMonster(type, x + 0.5, y + 0.5, R, nextId++)); };
  const cx = rm => (rm.x0 + rm.x1) >> 1, cy = rm => (rm.y0 + rm.y1) >> 1;
  const st = rooms[start], ex = rooms[exit];
  used.add(cy(st) * W + cx(st)); used.add(cy(ex) * W + cx(ex));
  for (const rm of rooms) {                                       // isolated pillars never block a room
    if (rm.w >= 7 && rm.h >= 7 && (R() < 0.6 || (n === LEVELS && rm.id === exit)))
      for (const [px, py] of [[rm.x0 + 2, rm.y0 + 2], [rm.x1 - 2, rm.y0 + 2], [rm.x0 + 2, rm.y1 - 2], [rm.x1 - 2, rm.y1 - 2]])
        if (!used.has(py * W + px)) { map[py * W + px] = 6; used.add(py * W + px); }
    const corners = R.shuffle([[rm.x0, rm.y0], [rm.x1, rm.y0], [rm.x0, rm.y1], [rm.x1, rm.y1]])
      .filter(([x, y]) => !rm.doors.some(d => d[0] === x && d[1] === y));
    for (const [x, y] of corners.slice(0, 2)) torches.push({ x: x + (x === rm.x0 ? 0.22 : 0.78), y: y + (y === rm.y0 ? 0.22 : 0.78) });
  }
  const spot = rm => { for (let k = 0; k < 200; k++) { const x = R.int(rm.x0, rm.x1), y = R.int(rm.y0, rm.y1), c = y * W + x;
      if (map[c] === 0 && !used.has(c)) { used.add(c); return [x, y]; } }
    for (let y = rm.y0; y <= rm.y1; y++) for (let x = rm.x0; x <= rm.x1; x++) if (map[y * W + x] === 0 && !used.has(y * W + x)) { used.add(y * W + x); return [x, y]; }
    return [cx(rm), cy(rm)]; };
  const inZone = z => rooms.filter(r => r.zone === z && r.id !== start && r.id !== exit);
  const any = z => { const l = inZone(z); return l.length ? R.pick(l) : R.pick(rooms.filter(r => r.zone === z && r.id !== exit)); };
  const deepest = z => { const l = inZone(z).sort((a, b) => depth[b.id] - depth[a.id]); return R.pick(l.slice(0, 2)); };
  const keyRooms = new Set();
  cuts.forEach((k, z) => { const rm = deepest(z); keyRooms.add(rm.id); addItem(z === 0 ? 'keyred' : 'keyblue', ...spot(rm)); });
  if (n === 1 || n === 2) addItem('shotgun', ...spot(n === 1 ? rooms[path[1]] : any(0)));
  if (n === 3 || n === 4) addItem('plasma', ...spot(any(0)));
  const types = Object.keys(def.mix), total = types.reduce((s, t) => s + def.mix[t], 0);
  const roll = () => { let v = R() * total; for (const t of types) { v -= def.mix[t]; if (v < 0) return t; } return types[0]; };
  for (const rm of rooms) {
    if (rm.id === start) { if (n > 1) addItem('health', ...spot(rm)); continue; }
    if (n === LEVELS && rm.id === exit) { addMonster('boss', cx(rm), cy(rm)); 
      addItem('cells', rm.x0, rm.y0); addItem('shells', rm.x1, rm.y1); addItem('health', rm.x1, rm.y0); addItem('health', rm.x0, rm.y1); continue; }
    let b = def.budget * (0.6 + R() * 0.8) + (keyRooms.has(rm.id) ? 1 : 0);
    while (b > 0.5) { let t = roll(); if (COST[t] > b + 0.6) t = 'ghoul'; b -= COST[t]; addMonster(t, ...spot(rm)); }
    if (R() < 0.62) addItem('health', ...spot(rm));
    if (R() < 0.55) addItem('shells', ...spot(rm));
    if (n >= 3 && R() < 0.5) addItem('cells', ...spot(rm));
    if (R() < 0.3) addItem('treasure', ...spot(rm));
  }
  for (const s of secrets) { const c = R.shuffle(s.cells.slice());
    addItem('bighealth', ...c[0]); addItem(n >= 3 ? 'cells' : 'shells', ...c[1]); addItem('treasure', ...c[2]); }
  const p0 = [cx(st) + 0.5, cy(st) + 0.5], d0 = st.doors[0];
  return { seed, n, name: def.name, W, H, map, doors, doorAt, rooms, start, exit, wallTex, items, monsters, torches, secrets, nextId,
    spawn: { x: p0[0], y: p0[1], a: Math.atan2(d0[1] + 0.5 - p0[1], d0[0] + 0.5 - p0[0]) },
    portal: { x: cx(ex) + 0.5, y: cy(ex) + 0.5, active: n !== LEVELS } };
}
function makeMonster(type, x, y, R, id) {
  const d = MONSTERS[type];
  return { id, type, x, y, a: R() * TAU, hp: d.hp, r: d.r, state: 'idle', t: 0, cd: 0.6 + R() * 1.2, phase: R() * TAU, side: R() < 0.5 ? 1 : -1, hurt: 0, anim: 0, dx: 0, dy: 0, pat: 0 };
}

// ---------------------------------------------------------------- game state
function newGame(seed) {
  const g = { seed: seed | 0, level: 0, time: 0, levelTime: 0, score: 0, kills: 0, status: 'playing', events: [], tick: 0,
    p: { x: 0, y: 0, a: 0, vx: 0, vy: 0, hp: 100, r: 0.22, weapon: 0, owned: [true, false, false], ammo: { shells: 0, cells: 0 }, cool: 0, keys: {}, hurt: 0, bob: 0 },
    R: rng((seed | 0) ^ 0x1234567) };
  loadLevel(g, 1);
  return g;
}
function loadLevel(g, n) {
  const L = generateLevel(g.seed, n);
  g.level = n; g.L = L; g.monsters = L.monsters; g.items = L.items; g.shots = [];
  g.p.x = L.spawn.x; g.p.y = L.spawn.y; g.p.a = L.spawn.a; g.p.vx = g.p.vy = 0; g.p.keys = {}; g.p.cool = 0.2;
  g.seen = new Uint8Array(L.W * L.H); g.flow = new Int16Array(L.W * L.H).fill(-1); g.flowT = 0;
  g.status = 'playing'; g.levelTime = 0; g.levelKills = 0; g.levelMonsters = L.monsters.length; g.secretsFound = 0; g.winT = 0;
  look(g);
}
function nextLevel(g) { if (g.status === 'levelclear') loadLevel(g, g.level + 1); }
const ev = (g, t, o) => { if (g.events.length < 200) g.events.push(Object.assign({ t }, o)); };

function solid(L, cx, cy) {
  if (cx < 0 || cy < 0 || cx >= L.W || cy >= L.H) return true;
  const v = L.map[cy * L.W + cx];
  if (v === 0) return false;
  if (v === DOOR) return L.doors[L.doorAt[cy * L.W + cx]].open < 0.8;
  return true;
}
function blocked(L, x, y, r) {
  return solid(L, Math.floor(x - r), Math.floor(y - r)) || solid(L, Math.floor(x + r), Math.floor(y - r)) ||
         solid(L, Math.floor(x - r), Math.floor(y + r)) || solid(L, Math.floor(x + r), Math.floor(y + r));
}
function move(L, e, dx, dy, r) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.15)); let hit = false; dx /= steps; dy /= steps;
  for (let i = 0; i < steps; i++) {
    if (!blocked(L, e.x + dx, e.y, r)) e.x += dx; else hit = true;
    if (!blocked(L, e.x, e.y + dy, r)) e.y += dy; else hit = true;
  }
  return hit;
}
// distance along a ray to the first solid cell
function castRay(L, x, y, a, max, visit) {
  const dx = Math.cos(a), dy = Math.sin(a); let cx = Math.floor(x), cy = Math.floor(y);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ddx = Math.abs(1 / dx), ddy = Math.abs(1 / dy);
  let tx = (dx > 0 ? cx + 1 - x : x - cx) * ddx, ty = (dy > 0 ? cy + 1 - y : y - cy) * ddy, t = 0;
  while (t < max) {
    if (tx < ty) { t = tx; tx += ddx; cx += sx; } else { t = ty; ty += ddy; cy += sy; }
    if (visit) visit(cx, cy);
    if (solid(L, cx, cy)) return Math.min(t, max);
  }
  return max;
}
function los(L, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0); if (d < 0.01) return true;
  return castRay(L, x0, y0, Math.atan2(y1 - y0, x1 - x0), d) >= d - 1e-6;
}
const VIEW_FOV = 1.3;
function visible(g, x, y) { // what the player could really see: in view and not behind a wall
  const p = g.p, d = Math.hypot(x - p.x, y - p.y);
  return (d < 0.8 || Math.abs(angDiff(Math.atan2(y - p.y, x - p.x), p.a)) < VIEW_FOV / 2) && los(g.L, p.x, p.y, x, y);
}
function look(g) {
  const L = g.L, p = g.p, mark = (x, y) => { if (x >= 0 && y >= 0 && x < L.W && y < L.H) g.seen[y * L.W + x] = 1; };
  mark(Math.floor(p.x), Math.floor(p.y));
  for (let i = 0; i < 60; i++) castRay(L, p.x, p.y, p.a + (i / 59 - 0.5) * VIEW_FOV, 18, mark);
}
function updateFlow(g) { // walking distance to the player, for monsters
  const { W, H, map, doors, doorAt } = g.L, F = g.flow; F.fill(-1);
  const s = Math.floor(g.p.y) * W + Math.floor(g.p.x), q = [s]; F[s] = 0;
  for (let i = 0; i < q.length; i++) { const c = q[i]; if (F[c] > 40) break;
    for (const o of [1, -1, W, -W]) { const k = c + o; if (k < 0 || k >= W * H || F[k] >= 0) continue;
      const v = map[k]; if (v !== 0) { if (v !== DOOR) continue; const d = doors[doorAt[k]]; if (d.type !== 'normal' && d.open < 0.8) continue; }
      F[k] = F[c] + 1; q.push(k); } }
}

// ---------------------------------------------------------------- damage and shooting
function hurtMonster(g, m, dmg, ang) {
  if (m.state === 'dead') return;
  if (m.state === 'stun') dmg *= 2;
  m.hp -= dmg; m.hurt = 0.12; ev(g, 'blood', { x: m.x, y: m.y, m: m.type, n: dmg });
  if (m.state === 'idle') wake(g, m);
  if (m.hp <= 0) {
    m.state = 'dead'; m.t = 0; g.kills++; g.levelKills++; g.score += MONSTERS[m.type].score; ev(g, 'die', { x: m.x, y: m.y, m: m.type });
    const r = g.R(), drop = m.type === 'brute' ? (r < 0.6 ? 'cells' : 'health') : m.type === 'boss' ? null : r < 0.12 ? 'shells' : r < 0.2 ? 'health' : null;
    if (drop) g.items.push({ id: g.L.nextId++, kind: drop, x: m.x, y: m.y });
    if (m.type === 'boss') { g.winT = 3; for (const o of g.monsters) if (o.state !== 'dead') { o.state = 'dead'; o.t = 0; o.hp = 0; ev(g, 'die', { x: o.x, y: o.y, m: o.type }); } g.shots = []; }
  } else if (g.R() < MONSTERS[m.type].pain && m.state !== 'charge') { m.state = 'pain'; m.t = 0.22; ev(g, 'pain', { x: m.x, y: m.y, m: m.type }); }
  if (m.type !== 'boss' && m.type !== 'brute') move(g.L, m, Math.cos(ang) * 0.06, Math.sin(ang) * 0.06, m.r);
}
function hurtPlayer(g, dmg, x, y) {
  const p = g.p; if (g.status !== 'playing' || g.winT > 0) return;
  p.hp -= dmg; p.hurt = Math.min(1, p.hurt + dmg / 30); p.hurtFrom = Math.atan2(y - p.y, x - p.x); ev(g, 'ouch', { n: dmg });
  if (p.hp <= 0) { p.hp = 0; g.status = 'dead'; ev(g, 'playerdie'); }
}
function wake(g, m) { if (m.state === 'idle') { m.state = 'chase'; ev(g, 'wake', { x: m.x, y: m.y, m: m.type }); } }
function fire(g) {
  const p = g.p, w = WEAPONS[p.weapon];
  if (w.ammo) { if (p.ammo[w.ammo] <= 0) { ev(g, 'empty'); p.cool = 0.25; selectWeapon(g, p.weapon === 2 && p.ammo.shells > 0 && p.owned[1] ? 1 : 0); return; } p.ammo[w.ammo]--; }
  p.cool = w.rate; ev(g, 'fire', { w: p.weapon });
  for (const m of g.monsters) if (m.state === 'idle') { const f = g.flow[Math.floor(m.y) * g.L.W + Math.floor(m.x)]; if (f >= 0 && f < 11) wake(g, m); }
  if (p.weapon === 2) {
    const a = p.a + (g.R() - 0.5) * 2 * w.spread;
    g.shots.push({ x: p.x + Math.cos(a) * 0.3, y: p.y + Math.sin(a) * 0.3, vx: Math.cos(a) * 14, vy: Math.sin(a) * 14, dmg: w.dmg, mine: true, kind: 'plasma', life: 2 }); return;
  }
  for (let i = 0; i < w.pellets; i++) {
    const a = p.a + (g.R() + g.R() - 1) * w.spread, wall = castRay(g.L, p.x, p.y, a, 30), dx = Math.cos(a), dy = Math.sin(a);
    let best = null, bd = wall;
    for (const m of g.monsters) { if (m.state === 'dead') continue;
      const rx = m.x - p.x, ry = m.y - p.y, al = rx * dx + ry * dy; if (al < 0 || al - m.r > bd) continue;
      if (Math.abs(rx * dy - ry * dx) < m.r + 0.04) { best = m; bd = al; } }
    if (best) hurtMonster(g, best, w.dmg * (0.8 + g.R() * 0.4), a);
    else ev(g, 'puff', { x: p.x + dx * (wall - 0.06), y: p.y + dy * (wall - 0.06) });
  }
}
function selectWeapon(g, i) { const p = g.p; if (i !== p.weapon && p.owned[i]) { p.weapon = i; p.cool = Math.max(p.cool, 0.2); ev(g, 'switch', { w: i }); } }
function shoot(g, m, a, speed, dmg, kind) {
  g.shots.push({ x: m.x + Math.cos(a) * 0.35, y: m.y + Math.sin(a) * 0.35, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, dmg, mine: false, kind, life: 5 });
}
function use(g) {
  const p = g.p, L = g.L; let best = null, bd = 1.6;
  for (const d of L.doors) { const dx = d.x + 0.5 - p.x, dy = d.y + 0.5 - p.y, dist = Math.hypot(dx, dy);
    if (dist < bd && Math.abs(angDiff(Math.atan2(dy, dx), p.a)) < 1.0) { best = d; bd = dist; } }
  if (!best) return;
  const d = best;
  if (d.open > 0.8 && d.dir >= 0) { if (d.type !== 'secret' && !doorBusy(g, d)) { d.dir = -1; ev(g, 'door', d); } return; }
  if (d.dir > 0) return;
  if ((d.type === 'red' || d.type === 'blue') && !p.keys[d.type]) { ev(g, 'locked', { key: d.type }); return; }
  openDoor(g, d);
  if (d.type === 'secret') { const s = L.secrets[L.doors.filter(q => q.type === 'secret').indexOf(d)];
    if (s && !s.found) { s.found = true; g.secretsFound++; g.score += 500; ev(g, 'secret'); } }
}
function doorPrompt(g) { // closed door in front of the player; a secret one gives nothing away
  const p = g.p; for (const d of g.L.doors) { if (d.type === 'secret' || d.open > 0 || d.dir) continue; const dx = d.x + 0.5 - p.x, dy = d.y + 0.5 - p.y;
    if (Math.hypot(dx, dy) < 1.6 && Math.abs(angDiff(Math.atan2(dy, dx), p.a)) < 1) return (d.type === 'normal' || p.keys[d.type]) ? 'normal' : d.type; }
  return null;
}
function openDoor(g, d) { if (d.dir <= 0 && d.open < 1) { d.dir = 1; ev(g, 'door', { x: d.x, y: d.y }); } }
function doorBusy(g, d) {
  const near = e => Math.abs(e.x - d.x - 0.5) < 0.5 + e.r && Math.abs(e.y - d.y - 0.5) < 0.5 + e.r;
  return near(g.p) || g.monsters.some(m => m.state !== 'dead' && near(m));
}

// ---------------------------------------------------------------- monster behaviour
function think(g, m, dt) {
  const p = g.p, L = g.L, D = MONSTERS[m.type]; m.t -= dt; m.cd -= dt; m.hurt = Math.max(0, m.hurt - dt);
  if (m.state === 'dead') return;
  let dx = p.x - m.x, dy = p.y - m.y; const d = Math.hypot(dx, dy) || 0.001, sees = d < 14 && los(L, m.x, m.y, p.x, p.y);
  if (m.state === 'idle') { if (sees && d < 9.5) wake(g, m); return; }
  const at = Math.atan2(dy, dx), hard = 1 + (g.level - 1) * 0.04;
  dx /= d; dy /= d;
  const go = (vx, vy, sp) => { m.anim += sp * dt; const h = move(L, m, vx * sp * dt, vy * sp * dt, m.r); m.a = Math.atan2(vy, vx); return h; };
  const seek = sp => { // direct when in sight, otherwise walk the flow field
    if (sees) return go(dx, dy, sp);
    const W = L.W, cx = Math.floor(m.x), cy = Math.floor(m.y), here = g.flow[cy * W + cx]; if (here < 0) return;
    let b = here, bx = cx, by = cy;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const f = g.flow[(cy + oy) * W + cx + ox]; if (f >= 0 && f < b) { b = f; bx = cx + ox; by = cy + oy; } }
    const k = L.doorAt[by * W + bx]; if (k >= 0 && L.doors[k].open < 0.8) { if (L.doors[k].type === 'normal') openDoor(g, L.doors[k]); }
    // line up with the opening before entering it
    let tx = bx + 0.5 - m.x, ty = by + 0.5 - m.y; if (bx !== cx && Math.abs(ty) > 0.12) tx *= 0.2; if (by !== cy && Math.abs(tx) > 0.12) ty *= 0.2;
    const l = Math.hypot(tx, ty) || 1; go(tx / l, ty / l, sp);
  };
  if (m.state === 'pain') { if (m.t <= 0) m.state = 'chase'; return; }
  if (m.state === 'stun') { if (m.t <= 0) { m.state = 'chase'; m.cd = 2; } return; }
  const windup = (t, next) => { m.state = 'windup'; m.t = t; m.next = next; m.a = at; };
  const sideways = sp => { if (go(-dy * m.side, dx * m.side, sp)) m.side *= -1; m.a = at; };

  if (m.state === 'charge') {
    m.anim += 6 * dt; const sp = m.type === 'wraith' ? 8.5 : 7.5, hit = move(L, m, m.dx * sp * dt, m.dy * sp * dt, m.r);
    if (d < m.r + 0.4 && !m.landed) { m.landed = true; hurtPlayer(g, D.dmg * hard, m.x, m.y); p.vx += m.dx * 5; p.vy += m.dy * 5; if (m.type === 'wraith') m.t = 0; }
    if (hit && m.type === 'brute') { m.state = 'stun'; m.t = 1.5; ev(g, 'thud', { x: m.x, y: m.y }); return; }
    if (m.t <= 0 || hit) { m.state = 'chase'; m.cd = m.type === 'wraith' ? 1.6 + g.R() : 2.4; m.side = g.R() < 0.5 ? 1 : -1; }
    return;
  }
  if (m.state === 'windup') {
    if (m.t > 0) return;
    m.state = 'chase';
    if (m.next === 'claw') { m.cd = 0.5; ev(g, 'claw', { x: m.x, y: m.y }); if (d < 1.15 + m.r) hurtPlayer(g, (m.type === 'brute' || m.type === 'boss' ? D.dmg * 0.7 : D.dmg) * hard, m.x, m.y); }
    else if (m.next === 'ball') { const lead = d / 6 * 0.5; shoot(g, m, Math.atan2(p.y + p.vy * lead - m.y, p.x + p.vx * lead - m.x), 6, D.dmg * hard, 'fire'); m.cd = 1.5 + g.R() * 1.2; ev(g, 'ball', { x: m.x, y: m.y }); }
    else if (m.next === 'charge') { m.state = 'charge'; m.t = m.type === 'wraith' ? 0.5 : 1.1; m.landed = false; m.dx = dx; m.dy = dy; ev(g, 'charge', { x: m.x, y: m.y, m: m.type }); }
    else if (m.next === 'fan') { for (let i = -2; i <= 2; i++) shoot(g, m, at + i * 0.17, 6.5, 13, 'fire'); ev(g, 'ball', { x: m.x, y: m.y }); m.cd = 1.1; }
    else if (m.next === 'ring') { const o = g.R() * TAU; for (let i = 0; i < 16; i++) shoot(g, m, o + i * TAU / 16, 3.6, 12, 'skull'); ev(g, 'ring', { x: m.x, y: m.y }); m.cd = 1.4; }
    else if (m.next === 'summon') { m.cd = 1.2; let k = 0; for (let i = 0; i < 16 && k < 2; i++) { const a = g.R() * TAU, x = m.x + Math.cos(a) * 1.6, y = m.y + Math.sin(a) * 1.6;
        if (!blocked(L, x, y, 0.3) && los(L, m.x, m.y, x, y)) { const s = makeMonster('ghoul', x, y, g.R, L.nextId++); s.state = 'chase'; g.monsters.push(s); ev(g, 'summon', { x, y }); k++; } } }
    return;
  }
  // chase
  if (m.type === 'ghoul') { // runs straight at you, weaving
    if (d < 0.95 && m.cd <= 0) return windup(0.32, 'claw');
    if (d < 0.75) return;
    if (sees && d > 1.8) { m.phase += dt * 4; const w = Math.sin(m.phase) * 0.6; go((dx - dy * w) / 1.17, (dy + dx * w) / 1.17, D.speed); } else seek(D.speed);
  } else if (m.type === 'imp') { // keeps its distance and throws fire
    if (sees && m.cd <= 0 && d < 11) return windup(0.45, 'ball');
    if (!sees || d > 7) seek(D.speed); else if (d < 3) { if (go(-dx, -dy, D.speed)) sideways(D.speed); m.a = at; } else sideways(D.speed * 0.8);
  } else if (m.type === 'wraith') { // circles fast, then lunges
    if (sees && m.cd <= 0 && d < 4.5) return windup(0.3, 'charge');
    if (!sees || d > 4) seek(D.speed); else if (d < 2.2) { if (go(-dx, -dy, D.speed)) sideways(D.speed); m.a = at; } else sideways(D.speed);
  } else if (m.type === 'brute') { // slow, but charges in a straight line; stunned if it hits a wall
    if (d < 1.15 && m.cd <= 0) return windup(0.5, 'claw');
    if (sees && m.cd <= 0 && d > 2 && d < 8) return windup(0.75, 'charge');
    if (d > 0.9) seek(D.speed);
  } else { // boss: cycles through attacks, faster when wounded
    const rage = m.hp < D.hp * 0.5;
    if (d < 1.3 && m.cd <= 0) return windup(0.4, 'claw');
    if (sees && m.cd <= 0) {
      const list = rage ? ['fan', 'ring', 'charge', 'fan', 'summon', 'ring'] : ['fan', 'charge', 'fan', 'ring', 'summon'];
      let next = list[m.pat++ % list.length];
      if (next === 'summon' && g.monsters.filter(o => o.type === 'ghoul' && o.state !== 'dead' && o.state !== 'idle').length >= 4) next = 'fan';
      windup(rage ? 0.4 : 0.6, next); ev(g, 'roar', { x: m.x, y: m.y }); return;
    }
    if (!sees || d > 4) seek(D.speed * (rage ? 1.3 : 1)); else sideways(D.speed);
  }
}

// ---------------------------------------------------------------- one fixed step
// input: { fwd, strafe: -1..1, turn: radians this step, fire, use: bool, weapon: 0..2 or undefined }
function step(g, input) {
  const dt = TICK, p = g.p, L = g.L; if (g.status !== 'playing') return;
  g.tick++; g.time += dt; g.levelTime += dt; p.hurt = Math.max(0, p.hurt - dt * 1.6);
  p.a = (p.a + (input.turn || 0)) % TAU;
  let f = clamp(input.fwd || 0, -1, 1), s = clamp(input.strafe || 0, -1, 1); const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
  const ca = Math.cos(p.a), sa = Math.sin(p.a), SPEED = 3.9, k = 1 - Math.exp(-dt * 12);
  p.vx += ((ca * f - sa * s) * SPEED - p.vx) * k; p.vy += ((sa * f + ca * s) * SPEED - p.vy) * k;
  const ox = p.x, oy = p.y; move(L, p, p.vx * dt, p.vy * dt, p.r); p.bob += Math.hypot(p.x - ox, p.y - oy);
  p.cool -= dt; if (input.weapon !== undefined) selectWeapon(g, input.weapon);
  if (input.use && !g.useHeld) use(g); g.useHeld = !!input.use;
  if (input.fire && p.cool <= 0) fire(g);

  for (const d of L.doors) {
    if (d.dir > 0) { d.open = Math.min(1, d.open + dt * 2.6); if (d.open === 1) { d.dir = 0; d.timer = 4; } }
    else if (d.dir < 0) { if (doorBusy(g, d)) d.dir = 1; else { d.open = Math.max(0, d.open - dt * 2.6); if (d.open === 0) d.dir = 0; } }
    else if (d.open === 1 && d.type !== 'secret') { d.timer -= dt; if (d.timer <= 0) { if (doorBusy(g, d)) d.timer = 0.6; else { d.dir = -1; ev(g, 'door', { x: d.x, y: d.y }); } } }
  }
  if (--g.flowT <= 0) { g.flowT = 12; updateFlow(g); }
  if (g.tick % 5 === 0) look(g);
  for (let i = 0, n = g.monsters.length; i < n; i++) think(g, g.monsters[i], dt);
  const live = g.monsters.filter(m => m.state !== 'dead' && m.state !== 'idle');
  for (let i = 0; i < live.length; i++) { const a = live[i];
    for (let j = i + 1; j < live.length; j++) { const b = live[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, o = a.r + b.r - d;
      if (o > 0) { const q = o * 0.25 / d; move(L, a, -dx * q, -dy * q, a.r); move(L, b, dx * q, dy * q, b.r); } }
    const dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy) || 0.01, o = a.r + p.r - d; if (o > 0) move(L, p, dx / d * o * 0.5, dy / d * o * 0.5, p.r); }

  for (const s of g.shots) {
    s.life -= dt; const n = 2;
    for (let i = 0; i < n && s.life > 0; i++) {
      s.x += s.vx * dt / n; s.y += s.vy * dt / n;
      if (solid(L, Math.floor(s.x), Math.floor(s.y))) { s.life = 0; ev(g, 'boom', { x: s.x - s.vx * 0.012, y: s.y - s.vy * 0.012, k: s.kind }); }
      else if (s.mine) { for (const m of g.monsters) if (m.state !== 'dead' && Math.hypot(m.x - s.x, m.y - s.y) < m.r + 0.12) { s.life = 0; ev(g, 'boom', { x: s.x, y: s.y, k: s.kind }); hurtMonster(g, m, s.dmg * (0.85 + g.R() * 0.3), Math.atan2(s.vy, s.vx)); break; } }
      else if (Math.hypot(p.x - s.x, p.y - s.y) < p.r + 0.1) { s.life = 0; ev(g, 'boom', { x: s.x, y: s.y, k: s.kind }); hurtPlayer(g, s.dmg, s.x - s.vx, s.y - s.vy); }
    }
  }
  g.shots = g.shots.filter(s => s.life > 0);
  g.items = g.items.filter(it => Math.hypot(it.x - p.x, it.y - p.y) > 0.55 || !pickup(g, it));
  if (g.status !== 'playing') return;
  if (g.winT > 0 && (g.winT -= dt) <= 0) { g.status = 'won'; ev(g, 'win'); }
  if (L.portal.active && Math.hypot(L.portal.x - p.x, L.portal.y - p.y) < 0.55) { g.status = 'levelclear'; g.score += 1000; ev(g, 'levelclear'); }
}
function pickup(g, it) {
  const p = g.p, add = (k, n) => { if (p.ammo[k] >= MAX_AMMO[k]) return false; p.ammo[k] = Math.min(MAX_AMMO[k], p.ammo[k] + n); return true; };
  let ok = true;
  switch (it.kind) {
    case 'health': case 'bighealth': if (p.hp >= 100) ok = false; else p.hp = Math.min(100, p.hp + (it.kind === 'health' ? 25 : 60)); break;
    case 'shells': ok = add('shells', 6); break;
    case 'cells': ok = add('cells', 40); break;
    case 'shotgun': case 'plasma': { const i = it.kind === 'shotgun' ? 1 : 2, first = !p.owned[i]; p.owned[i] = true; const got = i === 1 ? add('shells', 10) : add('cells', 60); if (first) selectWeapon(g, i); ok = first || got; break; }
    case 'keyred': p.keys.red = true; break;
    case 'keyblue': p.keys.blue = true; break;
    case 'treasure': g.score += 250; break;
  }
  if (ok) ev(g, 'pickup', { kind: it.kind });
  return ok;
}

const api = { TICK, LEVELS, DOOR, WEAPONS, MONSTERS, MAX_AMMO, LEVEL_DEF, rng, clamp, angDiff, generateLevel, newGame, loadLevel, nextLevel, step, solid, blocked, castRay, los, visible, doorPrompt };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Logic = api;
})(typeof window !== 'undefined' ? window : globalThis);
