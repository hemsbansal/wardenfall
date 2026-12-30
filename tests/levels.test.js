// 500 random seeds x 5 levels. Uses its own flood fill, independent of the generator's zone logic.
const L = require('../src/logic.js');
const COUNT = +process.argv[2] || 500, R = L.rng(20240607); let fail = 0, levels = 0;
function flood(l, keys, secrets) {
  const seen = new Uint8Array(l.W * l.H), q = [Math.floor(l.spawn.y) * l.W + Math.floor(l.spawn.x)]; seen[q[0]] = 1;
  while (q.length) { const c = q.pop(); for (const o of [1, -1, l.W, -l.W]) { const k = c + o; if (seen[k]) continue;
    const v = l.map[k]; if (v !== 0) { if (v !== L.DOOR) continue; const t = l.doors[l.doorAt[k]].type;
      if ((t === 'red' || t === 'blue') && !keys[t]) continue; if (t === 'secret' && !secrets) continue; }
    seen[k] = 1; q.push(k); } }
  return seen;
}
for (let i = 0; i < COUNT; i++) {
  const seed = Math.floor(R() * 2 ** 31);
  for (let n = 1; n <= L.LEVELS; n++) {
    levels++; const l = L.generateLevel(seed, n), at = (s, e) => s[Math.floor(e.y) * l.W + Math.floor(e.x)], keys = {}, errs = [];
    if (JSON.stringify([...l.map]) !== JSON.stringify([...L.generateLevel(seed, n).map])) errs.push('not deterministic');
    for (let x = 0; x < l.W; x++) if (!l.map[x] || !l.map[(l.H - 1) * l.W + x]) errs.push('open border');
    for (let y = 0; y < l.H; y++) if (!l.map[y * l.W] || !l.map[y * l.W + l.W - 1]) errs.push('open border');
    if (at(flood(l, {}, true), l.portal)) errs.push('exit reachable without any key');
    let left = l.items.filter(t => t.kind.startsWith('key')), got = true;
    if (left.length !== L.LEVEL_DEF[n - 1].keys) errs.push('wrong key count');
    while (got) { got = false; const s = flood(l, keys, false); left = left.filter(k => { if (!at(s, k)) return true; keys[k.kind.slice(3)] = true; got = true; return false; }); }
    if (left.length) errs.push('unreachable key');
    const plain = flood(l, keys, false), full = flood(l, keys, true);
    if (!at(plain, l.portal)) errs.push('unreachable exit');
    for (const m of l.monsters) if (!at(plain, m)) errs.push('unreachable monster');
    for (const t of l.items) if (!at(full, t)) errs.push('unreachable item ' + t.kind);
    for (let c = 0; c < l.map.length; c++) if (l.map[c] === 0 && !full[c]) { errs.push('isolated floor'); break; }
    if (!l.secrets.length) errs.push('no secret');
    for (const s of l.secrets) if (s.cells.some(([x, y]) => plain[y * l.W + x])) errs.push('secret not hidden');
    if (L.blocked(l, l.spawn.x, l.spawn.y, 0.22)) errs.push('spawn in wall');
    for (const d of l.doors) { const w = (x, y) => l.map[y * l.W + x] !== 0; if (d.horiz ? !(w(d.x, d.y - 1) && w(d.x, d.y + 1)) : !(w(d.x - 1, d.y) && w(d.x + 1, d.y))) errs.push('door without frame'); }
    if (errs.length) { fail++; if (fail < 15) console.log(`seed ${seed} level ${n}: ${[...new Set(errs)].join(', ')}`); }
  }
}
console.log(`${fail ? 'FAIL' : 'PASS'} levels: ${levels - fail}/${levels} levels ok over ${COUNT} seeds`);
process.exit(fail ? 1 : 0);
