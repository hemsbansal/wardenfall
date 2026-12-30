// Drives the built page in Chromium: errors, frame rate, real controls, every screen, screenshots.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const OUT = path.join(__dirname, 'shots'), URL = 'file://' + path.join(__dirname, '../index.html'); fs.mkdirSync(OUT, { recursive: true });
let bad = 0; const check = (ok, n) => { console.log((ok ? 'ok   ' : 'FAIL ') + n); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch(), errs = [];
  const open = async o => { const c = await b.newContext(o), p = await c.newPage(); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); }); p.on('pageerror', e => errs.push(String(e))); p.on('request', r => { if (!/^(file|data):/.test(r.url())) errs.push('outside request ' + r.url()); }); await p.goto(URL + '?seed=3'); await p.waitForTimeout(400); return p; };
  const p = await open({ viewport: { width: 1280, height: 720 } }), shot = n => p.screenshot({ path: `${OUT}/${n}.png` }), G = (f, a) => p.evaluate(f, a), scr = () => G(() => __game.screen);
  await shot('01-title'); await p.click('#start'); await p.waitForTimeout(500); check(await scr() === 'playing', 'Play starts the game'); await shot('02-start');
  const pos = () => G(() => [__game.g.p.x, __game.g.p.y, __game.g.p.a]);
  let a = await pos(); await p.keyboard.down('KeyW'); await p.waitForTimeout(400); await p.keyboard.up('KeyW'); let c = await pos(); check(Math.hypot(c[0] - a[0], c[1] - a[1]) > 0.5, 'W walks');
  await p.keyboard.down('ArrowRight'); await p.waitForTimeout(250); await p.keyboard.up('ArrowRight'); a = await pos(); check(Math.abs(a[2] - c[2]) > 0.2, 'arrow key turns');
  await p.mouse.move(640, 360); await p.mouse.down(); await p.mouse.move(760, 360, { steps: 4 }); await p.waitForTimeout(100); await shot('03-shoot'); await p.mouse.up(); c = await pos(); check(Math.abs(a[2] - c[2]) > 0.05, 'mouse turns');
  await p.keyboard.press('KeyM'); await p.waitForTimeout(100); await shot('04-map'); await p.keyboard.press('KeyM');
  await p.keyboard.press('KeyP'); check(await scr() === 'paused', 'P pauses'); await shot('05-pause'); await p.click('#resume');
  await G(() => { __game.g.status = 'levelclear'; }); await p.waitForTimeout(200); check(await scr() === 'clear', 'level clear screen'); await shot('06-clear'); await p.click('#continue'); check(await G(() => __game.g.level) === 2, 'next level');
  await G(() => { __game.g.status = 'dead'; }); await p.waitForTimeout(200); check(await scr() === 'dead', 'game over screen'); await shot('07-dead'); await p.click('#retry'); check(await G(() => __game.g.level === 1 && __game.g.status === 'playing'), 'retry');
  await G(() => { __game.g.status = 'won'; }); await p.waitForTimeout(200); check(await scr() === 'won', 'win screen'); await shot('08-won');
  // staged close-ups of every monster, pickup and door
  await p.click('#again');
  await G(() => { const g = __game.g; Logic.loadLevel(g, 5); const q = g.L.rooms[g.L.exit]; g.p.x = q.x0 + 4.5; g.p.y = q.y1 + 0.5; g.p.a = -Math.PI / 2; g.p.hp = 100; g.step = 1; window.__m = Logic.MONSTERS; g.monsters.forEach(m => { if (m.type !== 'boss') m.hp = 0, m.state = 'dead', m.t = -5; }); });
  await p.waitForTimeout(500); await shot('09-boss'); await p.waitForTimeout(1500); await shot('10-boss-attack');
  await G(() => { __game.start(3); const g = __game.g, r = g.L.rooms[g.L.start], names = ['ghoul', 'imp', 'wraith', 'brute']; g.p.a = 0; g.p.x = r.x0 + 0.5; g.p.y = (r.y0 + r.y1 + 1) / 2; g.L.map.forEach((v, i) => { const x = i % g.L.W, y = (i / g.L.W) | 0; if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) g.L.map[i] = 0; }); g.monsters.length = 0; g.items.length = 0;
    names.forEach((t, i) => g.monsters.push({ id: 900 + i, type: t, x: g.p.x + 2.6, y: g.p.y - 1.5 + i, a: 0, hp: 50, r: 0.1, state: 'stun', t: 99, cd: 99, phase: 0, side: 1, hurt: 0, anim: i, dx: 0, dy: 0 })); Object.keys(Art.item).forEach((k, i) => g.items.push({ id: 800 + i, kind: k, x: g.p.x + 1.5, y: g.p.y - 0.95 + i * 0.21 })); });
  await p.waitForTimeout(250); await shot('11-lineup');
  await G(() => { const g = __game.g, d = g.L.doors.find(d => d.type === 'red'); g.items.length = 0; g.monsters.length = 0; g.p.owned = [true, true, true]; g.p.weapon = 1; const o = d.horiz ? [[-1.6, 0], [1.6, 0]] : [[0, -1.6], [0, 1.6]], q = o.find(([x, y]) => !Logic.blocked(g.L, d.x + .5 + x, d.y + .5 + y, .2)); g.p.x = d.x + .5 + q[0]; g.p.y = d.y + .5 + q[1]; g.p.a = Math.atan2(-q[1], -q[0]); });
  await p.waitForTimeout(400); await shot('12-red-door');
  await G(() => { const g = __game.g, d = g.L.doors.find(d => d.type === 'secret'), o = d.horiz ? [[-1.8, 0], [1.8, 0]] : [[0, -1.8], [0, 1.8]], s = g.L.secrets[0], q = o.find(([x, y]) => !s.cells.some(c => c[0] === Math.floor(d.x + .5 + x) && c[1] === Math.floor(d.y + .5 + y))); g.p.x = d.x + .5 + q[0]; g.p.y = d.y + .5 + q[1]; g.p.a = Math.atan2(-q[1], -q[0]); g.p.weapon = 2; });
  await p.waitForTimeout(400); await shot('13-secret'); await G(() => { const g = __game.g; g.p.x += Math.cos(g.p.a) * 0.7; g.p.y += Math.sin(g.p.a) * 0.7; }); await p.keyboard.press('KeyE', { delay: 60 }); await p.waitForTimeout(900); check(await G(() => __game.g.secretsFound) === 1, 'E opens a secret wall'); await shot('14-secret-open');
  // frame rate during real bot-driven combat, on each level
  for (let n = 1; n <= 5; n++) { await G(n => { __game.start(3, true); Logic.loadLevel(__game.g, n); __game.g.p.owned = [true, n > 1, n > 2]; __game.g.p.ammo = { shells: 40, cells: 200 };
      // skip ahead to a real fight: at least two awake monsters in view
      const g = __game.g, b = makeBot(3), fight = () => g.monsters.filter(m => m.state !== 'dead' && m.state !== 'idle' && Logic.visible(g, m.x, m.y)).length >= 2; for (let i = 0; i < 40000 && !fight() && g.status === 'playing'; i++) { Logic.step(g, b(g)); g.events.length = 0; } window.__fight = fight(); }, n);
    check(await G(() => window.__fight), `level ${n}: fight found`); await p.waitForTimeout(250); await shot(`2${n}-level${n}`);
    const r = await p.evaluate(() => new Promise(res => { const f0 = __game.frames, t0 = performance.now(); setTimeout(() => res((__game.frames - f0) / (performance.now() - t0) * 1000), 3000); })); check(r >= 30, `level ${n}: ${r.toFixed(1)} fps in combat`); }
  for (const [name, o] of [['phone', { viewport: { width: 390, height: 844 } }], ['phone-wide', { viewport: { width: 844, height: 390 } }]]) {
    const m = await open({ ...o, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await m.screenshot({ path: `${OUT}/3-${name}-title.png` }); await m.tap('#start'); await m.waitForTimeout(300); const cdp = await m.context().newCDPSession(m), v = o.viewport, q = () => m.evaluate(() => [__game.g.p.x, __game.g.p.y, __game.g.p.a]);
    const s = await q(), T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts }), x = v.width * 0.2, y = v.height * 0.7;
    await T('touchStart', [{ x, y, id: 1 }]); await T('touchMove', [{ x, y: y - 45, id: 1 }]); await m.waitForTimeout(400); await m.screenshot({ path: `${OUT}/3-${name}.png` }); await T('touchEnd', []); const e = await q(); check(Math.hypot(e[0] - s[0], e[1] - s[1]) > 0.4, name + ': touch stick walks');
    await T('touchStart', [{ x: v.width * 0.7, y: v.height * 0.4, id: 2 }]); await T('touchMove', [{ x: v.width * 0.7 + 60, y: v.height * 0.4, id: 2 }]); await m.waitForTimeout(100); await T('touchEnd', []); check(Math.abs((await q())[2] - e[2]) > 0.2, name + ': touch drag turns'); }
  // render every sound effect offline and measure that it is audible
  const quiet = await (await open({})).evaluate(async () => {
    const ts = [['fire', { w: 0 }], ['fire', { w: 1 }], ['fire', { w: 2 }], ...['boom', 'puff', 'empty', 'switch', 'door', 'locked', 'secret', 'ouch', 'playerdie', 'claw', 'ball', 'thud', 'ring', 'roar', 'summon', 'levelclear', 'win'].map(t => [t, {}]), ...['wake', 'pain', 'die', 'charge'].flatMap(t => ['ghoul', 'imp', 'wraith', 'brute', 'boss'].map(m => [t, { m }])), ...Object.keys(Art.item).map(k => ['pickup', { kind: k }])], code = [...document.scripts].find(s => s.textContent.includes('root.Sound =')).textContent, real = window.Sound, out = [];
    for (const [t, o] of [...ts, ['music', {}]]) { let ac; window.AudioContext = function () { return ac = new OfflineAudioContext(1, 22050, 22050); }; (0, eval)(code); Sound.init(); t === 'music' ? Sound.tickMusic(1, true) : Sound.play({ t, ...o }); const d = (await ac.startRendering()).getChannelData(0); if (!d.some(v => Math.abs(v) > 0.005)) out.push(t + JSON.stringify(o)); }
    window.Sound = real; return out; });
  check(!quiet.length, 'every sound effect is audible ' + quiet.join(' '));
  check(!errs.length, 'no console errors' + (errs.length ? ': ' + [...new Set(errs)].slice(0, 5).join(' | ') : '')); await b.close(); console.log(bad ? `FAIL browser: ${bad} problems` : 'PASS browser'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL browser crashed', e); process.exit(1); });
