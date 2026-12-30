// The bot must beat all five levels on at least 14 of these 20 fixed seeds. Seeds run in parallel.
const L = require('../src/logic.js'), makeBot = require('../src/bot.js'), { fork } = require('child_process');
function play(seed) {
  const g = L.newGame(seed), bot = makeBot(seed), hp = []; let goal = '';
  while (g.time < 2400 && g.status !== 'dead' && g.status !== 'won') {
    if (g.status === 'levelclear') { hp.push(Math.round(g.p.hp)); L.nextLevel(g); }
    const i = bot(g); goal = i.goal; L.step(g, { fwd: i.fwd, strafe: i.strafe, turn: i.turn, fire: i.fire, use: i.use, weapon: i.weapon }); g.events.length = 0;
  }
  const boss = g.monsters.find(m => m.type === 'boss');
  return { seed, won: g.status === 'won', line: `seed ${seed}: ${g.status === 'won' ? 'WON ' : g.status === 'dead' ? 'died' : 'TIMEOUT'} level ${g.level} ${Math.round(g.time)}s hp ${[...hp, Math.round(g.p.hp)].join('/')} kills ${g.kills}${boss ? ' boss ' + Math.round(boss.hp) : ''}${g.status === 'playing' ? ` goal ${goal} at ${g.p.x.toFixed(1)},${g.p.y.toFixed(1)}` : ''}` };
}
if (process.send) process.on('message', s => process.send(play(s)));
else {
  const from = +process.argv[2] || 1, count = +process.argv[3] || 20, need = Math.ceil(count * 0.7), res = [];
  let next = from;
  const give = w => next < from + count ? w.send(next++) : w.disconnect();
  for (let i = 0; i < Math.min(count, require('os').cpus().length); i++) {
    const w = fork(__filename); give(w);
    w.on('message', r => { res.push(r); give(w);
      if (res.length === count) { res.sort((a, b) => a.seed - b.seed).forEach(r => console.log(r.line)); const wins = res.filter(r => r.won).length;
        console.log(`${wins >= need ? 'PASS' : 'FAIL'} bot: won ${wins}/${count} (need ${need})`); process.exitCode = wins >= need ? 0 : 1; } });
    w.on('exit', c => { if (c) { console.log('FAIL bot worker crashed'); process.exit(1); } });
  }
}
