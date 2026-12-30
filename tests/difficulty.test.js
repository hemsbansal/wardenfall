// Same bot, same seeds, each level from a fresh 100 hp: average damage taken must rise from level to level overall.
const L = require('../src/logic.js'), makeBot = require('../src/bot.js'), N = 24, avg = [];
for (let n = 1; n <= L.LEVELS; n++) { let hurt = 0, mons = 0;
  for (let s = 100; s < 100 + N; s++) { const g = L.newGame(s); L.loadLevel(g, n); g.p.owned = [true, true, n >= 3]; g.p.ammo = { shells: 15, cells: n >= 3 ? 80 : 0 }; mons += g.monsters.length; const b = makeBot(s); 
    while (g.status === 'playing' && g.levelTime < 500) { L.step(g, b(g)); for (const e of g.events) if (e.t === 'ouch') hurt += e.n; g.events.length = 0; g.p.hp = Math.max(g.p.hp, 60); } }
  avg.push(hurt / N); console.log(`level ${n}: ${(mons / N).toFixed(1)} monsters, damage taken ${(hurt / N).toFixed(0)}`); }
const ok = avg.every((v, i) => !i || v > avg[i - 1]); console.log((ok ? 'PASS' : 'FAIL') + ' difficulty rises'); process.exit(ok ? 0 : 1);
