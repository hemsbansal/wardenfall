// Screens, HUD, minimap, input and the main loop.
(function () {
'use strict';
const L = window.Logic, A = window.Art, R = window.Render, $ = id => document.getElementById(id);
const cv = $('view'), ctx = cv.getContext('2d'), store = { get(k, d) { try { return JSON.parse(localStorage.getItem('warden.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('warden.' + k, JSON.stringify(v)); } catch (e) {} } };
const toCanvas = s => { const c = document.createElement('canvas'); c.width = s.w; c.height = s.h; const x = c.getContext('2d'), d = x.createImageData(s.w, s.h); new Uint32Array(d.data.buffer).set(s.d); x.putImageData(d, 0, 0); return c; };
const guns = A.gun.map(toCanvas), icons = {}; for (const k in A.item) icons[k] = toCanvas(A.item[k]);
let g = null, bot = null, screen = 'title', acc = 0, last = 0, clock = 0, msg = '', msgT = 0, flash = 0, kick = 0, shake = 0, gunY = 0, bigMap = false, touch = false, frames = 0, seed, best = store.get('best', 0);
let sens = store.get('sens', 1);
const keys = new Set(), mouse = { dx: 0, down: false }, stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, drag = { id: null, x: 0 }, tbtn = { fire: false, use: false }; let wantWeapon, usePulse = 0;

function show(name) { screen = name; document.body.dataset.screen = name; for (const el of document.querySelectorAll('.panel')) el.hidden = el.id !== 'p-' + name; if (name !== 'playing' && document.pointerLockElement) document.exitPointerLock(); if (name !== 'playing') { keys.clear(); mouse.down = false; tbtn.fire = false; const b = document.querySelector('#p-' + name + ' button'); if (b) b.focus(); } }
function start(s, withBot) { seed = s; g = L.newGame(s); bot = withBot ? makeBot(s) : null; Sound.init(); show('playing'); say('LEVEL 1: ' + g.L.name, 3); grab(); acc = 0; }
function grab() { if (!touch && !bot && cv.requestPointerLock) { try { const q = cv.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (e) {} } }
function say(t, s = 2.2) { msg = t; msgT = s; }
const pickName = { health: 'MEDKIT  +25', bighealth: 'ELIXIR  +60', shells: 'SHELLS', cells: 'PLASMA CELLS', shotgun: 'YOU GOT THE SHOTGUN', plasma: 'YOU GOT THE PLASMA RIFLE', keyred: 'RED KEY', keyblue: 'BLUE KEY', treasure: 'TREASURE  +250' };
const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

function events() {
  for (const e of g.events) {
    Sound.play(e, g.p);
    if (e.t === 'fire') { flash = e.w === 2 ? 0.05 : 0.08; kick = e.w === 1 ? 1 : e.w === 0 ? 0.55 : 0.3; if (e.w === 1) shake = Math.max(shake, 0.35); }
    else if (e.t === 'blood') R.burst(e.x, e.y, 0.4, e.m === 'wraith' ? [120, 200, 255] : [190, 20, 20], Math.min(8, 2 + e.n / 4), { s: 0.035 });
    else if (e.t === 'die') R.burst(e.x, e.y, 0.4, e.m === 'wraith' ? [120, 200, 255] : [190, 20, 20], e.m === 'boss' ? 120 : 26, { v: 2.6, up: 3, s: 0.05, t: 0.9 });
    else if (e.t === 'puff') R.burst(e.x, e.y, 0.45, [210, 190, 150], 4, { v: 0.8, up: 1, s: 0.025, t: 0.35 });
    else if (e.t === 'boom') R.burst(e.x, e.y, 0.45, e.k === 'plasma' ? [80, 255, 180] : e.k === 'skull' ? [190, 90, 240] : [255, 150, 40], 9, { v: 1.8, s: 0.035, t: 0.4, g: 1 });
    else if (e.t === 'summon') R.burst(e.x, e.y, 0.1, [190, 90, 240], 24, { v: 0.8, up: 3.4, s: 0.05, t: 0.8, g: 1 });
    else if (e.t === 'ouch') shake = Math.max(shake, Math.min(1, e.n / 20)); else if (e.t === 'thud') shake = Math.max(shake, 0.5);
    else if (e.t === 'locked') say('YOU NEED THE ' + e.key.toUpperCase() + ' KEY'); else if (e.t === 'secret') say('YOU FOUND A SECRET!  +500', 3); else if (e.t === 'pickup') say(pickName[e.kind]); else if (e.t === 'empty') say('OUT OF AMMO', 1.2);
    else if (e.t === 'wake' && e.m === 'boss') say('THE WARDEN HAS SEEN YOU', 3);
  }
  g.events.length = 0;
  if (g.status === 'levelclear' && screen === 'playing') { $('clear-title').textContent = g.L.name + ' CLEARED'; stats('clear-stats'); show('clear'); if (bot) setTimeout(() => screen === 'clear' && bot && go(), 2500); }
  else if (g.status === 'dead' && screen === 'playing') { $('dead-line').textContent = `You fell in ${title(g.L.name)}, level ${g.level} of 5.`; stats('dead-stats'); record(); show('dead'); }
  else if (g.status === 'won' && screen === 'playing') { stats('won-stats'); record(); show('won'); }
}
const title = s => s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase());
function record() { if (!bot && g.score > best) { best = g.score; store.set('best', best); } $('best').textContent = best ? 'BEST SCORE ' + best : ''; }
function stats(id) { $(id).innerHTML = [['Kills', `${g.levelKills} / ${Math.max(g.levelKills, g.levelMonsters)}`], ['Secrets', `${g.secretsFound} / ${g.L.secrets.length}`], ['Level time', fmt(g.levelTime)], ['Total time', fmt(g.time)], ['Score', g.score]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(''); }
function go() { L.nextLevel(g); show('playing'); say('LEVEL ' + g.level + ': ' + g.L.name, 3); grab(); }

function input() {
  if (bot) return bot(g);
  const k = c => keys.has(c) ? 1 : 0, i = { fwd: k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') - stick.y, strafe: k('KeyD') - k('KeyA') + stick.x, turn: mouse.dx + (k('ArrowRight') - k('ArrowLeft')) * 0.045, fire: mouse.down || !!k('Space') || tbtn.fire, use: !!k('KeyE') || !!k('Enter') || tbtn.use || usePulse > 0, weapon: wantWeapon };
  mouse.dx = 0; wantWeapon = undefined; if (usePulse > 0) usePulse--; return i;
}
function cycle(d) { for (let i = 1; i <= 3; i++) { const w = (g.p.weapon + d * i + 9) % 3; if (g.p.owned[w] && (!L.WEAPONS[w].ammo || g.p.ammo[L.WEAPONS[w].ammo] > 0)) { wantWeapon = w; return; } } }

// ---------------------------------------------------------------- drawing
let CW = 0, CH = 0, U = 1;
function fit() { const d = Math.min(2, window.devicePixelRatio || 1); CW = cv.width = Math.max(1, Math.round(innerWidth * d)); CH = cv.height = Math.max(1, Math.round(innerHeight * d)); U = Math.max(1, Math.min(CW / 440, CH / 270)); if (CW < CH) U = CW / 300;
  const h = CW < CH ? 340 : 270; R.resize(Math.max(120, Math.min(640, Math.round(h * CW / CH))), h); }
const font = (s, b = true) => { ctx.font = `${b ? 'bold ' : ''}${Math.round(s * U)}px "Courier New", ui-monospace, monospace`; };
function text(t, x, y, s, c, al = 'left') { font(s); ctx.textAlign = al; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(0,0,0,.8)'; ctx.fillText(t, x + U, y + U); ctx.fillStyle = c; ctx.fillText(t, x, y); }
function plate(x, y, w, h) { ctx.fillStyle = 'rgba(12,9,12,.72)'; ctx.fillRect(x, y, w, h); ctx.fillStyle = 'rgba(255,220,170,.2)'; ctx.fillRect(x, y, w, U); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x, y + h - U, w, U); }
function map(x0, y0, w, h, cell, full) {
  const l = g.L, p = g.p, mx = x => x0 + w / 2 + (x - (full ? l.W / 2 : p.x)) * cell, my = y => y0 + h / 2 + (y - (full ? l.H / 2 : p.y)) * cell;
  ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip(); ctx.fillStyle = full ? 'rgba(10,7,10,.88)' : 'rgba(10,7,10,.72)'; ctx.fillRect(x0, y0, w, h);
  for (let y = 0; y < l.H; y++) for (let x = 0; x < l.W; x++) { const c = y * l.W + x; if (!g.seen[c]) continue; const X = Math.floor(mx(x)), Y = Math.floor(my(y)); if (X > x0 + w || Y > y0 + h || X + cell < x0 || Y + cell < y0) continue; const v = l.map[c]; let col = '#4b3f3a';
    if (v === L.DOOR) { const t = l.doors[l.doorAt[c]]; col = t.type === 'red' ? '#ff4a36' : t.type === 'blue' ? '#4a8cff' : t.type === 'normal' ? '#c08a4a' : t.open > 0 ? '#e0c060' : '#9b8778'; } else if (v) col = '#9b8778'; ctx.fillStyle = col; ctx.fillRect(X, Y, Math.ceil(cell), Math.ceil(cell)); }
  const dot = (x, y, c, r) => { ctx.fillStyle = c; ctx.fillRect(mx(x) - r, my(y) - r, r * 2, r * 2); };
  if (l.portal.active && g.seen[Math.floor(l.portal.y) * l.W + Math.floor(l.portal.x)]) dot(l.portal.x, l.portal.y, '#b48cff', cell * 0.6);
  for (const i of g.items) if (g.seen[Math.floor(i.y) * l.W + Math.floor(i.x)]) dot(i.x, i.y, i.kind === 'keyred' ? '#ff4a36' : i.kind === 'keyblue' ? '#4a8cff' : i.kind.includes('health') ? '#fff' : '#ffd24a', cell * (i.kind.startsWith('key') ? 0.5 : 0.28));
  for (const m of g.monsters) if (m.state !== 'dead' && L.visible(g, m.x, m.y)) dot(m.x, m.y, '#ff5a7a', cell * 0.4);
  const a = p.a, X = mx(p.x), Y = my(p.y), s = Math.max(cell, 2.5 * U); ctx.fillStyle = '#7dff9a'; ctx.beginPath(); ctx.moveTo(X + Math.cos(a) * s * 1.2, Y + Math.sin(a) * s * 1.2); ctx.lineTo(X + Math.cos(a + 2.5) * s, Y + Math.sin(a + 2.5) * s); ctx.lineTo(X + Math.cos(a - 2.5) * s, Y + Math.sin(a - 2.5) * s); ctx.fill();
  ctx.restore(); ctx.strokeStyle = 'rgba(255,220,170,.35)'; ctx.lineWidth = U; ctx.strokeRect(x0, y0, w, h);
}
function hud() {
  const p = g.p, w = L.WEAPONS[p.weapon], tall = CW < CH, lift = touch ? (tall ? 118 * U : 0) : 0, H = 34 * U, y = CH - H - 6 * U - lift, m = 8 * U;
  const low = p.hp <= 30; plate(m, y, 92 * U, H); const hc = low ? (clock * 4 % 2 < 1 ? '#ff4a36' : '#ff9a80') : '#f4ead8'; text('HEALTH', m + 6 * U, y + 8 * U, 7, '#c9ab84'); text(Math.ceil(p.hp), m + 6 * U, y + 21 * U, 17, hc);
  ctx.fillStyle = '#2b1a1a'; ctx.fillRect(m + 42 * U, y + 17 * U, 44 * U, 8 * U); ctx.fillStyle = low ? '#ff4a36' : '#d8342c'; ctx.fillRect(m + 42 * U, y + 17 * U, 44 * U * p.hp / 100, 8 * U);
  const aw = 100 * U, ax = CW - m - aw; plate(ax, y, aw, H); text(w.name, ax + 6 * U, y + 8 * U, 7, '#c9ab84'); text(w.ammo ? p.ammo[w.ammo] : '∞', ax + 6 * U, y + 21 * U, 17, w.ammo && !p.ammo[w.ammo] ? '#ff4a36' : '#f4ead8');
  for (let i = 0; i < 3; i++) { const bx = ax + (50 + i * 16) * U, on = p.owned[i]; ctx.fillStyle = i === p.weapon ? '#d8a24a' : on ? '#4a3a30' : '#1c1518'; ctx.fillRect(bx, y + 15 * U, 13 * U, 13 * U); ctx.textAlign = 'center'; font(9); ctx.fillStyle = i === p.weapon ? '#1c1210' : on ? '#e8d8c0' : '#5a4c4c'; ctx.fillText(i + 1, bx + 6.5 * U, y + 22 * U); }
  let kx = m + 98 * U; for (const k of ['red', 'blue']) if (p.keys[k]) { plate(kx, y + 6 * U, 26 * U, 28 * U); ctx.drawImage(icons['key' + k], kx + 2 * U, y + 9 * U, 22 * U, 22 * U); kx += 30 * U; }
  text(`LEVEL ${g.level}/5`, m, 13 * U, 9, '#e8d8c0'); text('SCORE ' + g.score, m, 25 * U, 9, '#d8a24a'); if (bot) text('BOT PLAYING', m, 37 * U, 9, '#7dff9a');
  const ms = (tall ? 78 : 74) * U; if (!bigMap) map(CW - m - ms, m, ms, ms, 4 * U, false);
  const boss = g.monsters.find(q => q.type === 'boss' && q.state !== 'dead' && q.state !== 'idle');
  if (boss) { const bw = Math.min(190 * U, CW * 0.5), bx = tall ? m : CW / 2 - bw / 2, by = tall ? 46 * U : 18 * U; text('THE WARDEN', bx + (tall ? 0 : bw / 2), by - 8 * U, 8, '#ffb48a', tall ? 'left' : 'center'); ctx.fillStyle = '#14090c'; ctx.fillRect(bx - U, by - U, bw + 2 * U, 8 * U); ctx.fillStyle = '#c42a2a'; ctx.fillRect(bx, by, bw * boss.hp / L.MONSTERS.boss.hp, 6 * U); }
  if (!bigMap) { ctx.fillStyle = 'rgba(255,240,210,.85)'; const cx = CW / 2, cy = CH / 2, q = Math.max(1, Math.round(U)), sp = 4 * U + kick * 5 * U; ctx.fillRect(cx - sp - 4 * U, cy - q / 2, 4 * U, q); ctx.fillRect(cx + sp, cy - q / 2, 4 * U, q); ctx.fillRect(cx - q / 2, cy - sp - 4 * U, q, 4 * U); ctx.fillRect(cx - q / 2, cy + sp, q, 4 * U); }
  if (msgT > 0 && !bigMap) { ctx.globalAlpha = Math.min(1, msgT * 2); text(msg, CW / 2, CH * (tall ? 0.3 : 0.27), tall ? 10 : 11, '#ffe2a8', 'center'); ctx.globalAlpha = 1; }
  const d = L.doorPrompt && L.doorPrompt(g); if (d && !bot && msgT <= 0) text((touch ? 'TAP USE' : 'PRESS E') + (d === 'normal' ? ' TO OPEN' : ` (${d.toUpperCase()} KEY)`), CW / 2, CH * 0.62, 9, '#e8d8c0', 'center');
  if (bigMap) { const c = Math.min((CW - 40 * U) / g.L.W, (CH - 60 * U) / g.L.H), w2 = g.L.W * c, h2 = g.L.H * c; map((CW - w2) / 2, (CH - h2) / 2, w2, h2, c, true); }
}
function weapon() {
  const p = g.p, s = Math.min(CH / 96 * 0.62, CW / 128 * 0.95), w = 128 * s, h = 96 * s, bx = Math.sin(p.bob * 2.6) * 5 * s, by = Math.abs(Math.cos(p.bob * 2.6)) * 4 * s + kick * 9 * s + gunY * h, x = CW / 2 - 65 * s + bx, lift = touch && CW < CH ? 100 * U : 0, y = CH - h + 8 * s + by - lift;
  if (lift) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, CW, CH - lift + 6 * s); ctx.clip(); }
  if (flash > 0) { const [fx, fy] = A.flashAt[p.weapon], X = x + fx * s, Y = y + fy * s, r = (p.weapon === 1 ? 30 : 20) * s, c = p.weapon === 2 ? '110,255,200' : '255,190,80', gr = ctx.createRadialGradient(X, Y, 0, X, Y, r); gr.addColorStop(0, 'rgba(255,255,235,1)'); gr.addColorStop(0.3, `rgba(${c},.9)`); gr.addColorStop(1, `rgba(${c},0)`); ctx.fillStyle = gr; ctx.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, q = i % 2 ? r * 0.45 : r; ctx.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); } ctx.fill(); }
  ctx.drawImage(guns[p.weapon], x, y, w, h); if (lift) { ctx.restore(); ctx.fillStyle = '#140d11'; ctx.fillRect(0, CH - lift + 6 * s, CW, lift); ctx.fillStyle = '#7a5a48'; ctx.fillRect(0, CH - lift + 6 * s, CW, 2 * U); }
}
function draw(dt) {
  ctx.imageSmoothingEnabled = false; const p = g.p, img = R.draw(g, { time: clock, flash: flash > 0 ? 1 : 0, shake, bob: screen === 'title' ? 0 : Math.sin(p.bob * 5.2) * 2.2 }); ctx.drawImage(img, 0, 0, CW, CH);
  if (screen === 'title') return;
  if (g.status !== 'dead' && (screen === 'playing' || screen === 'paused')) weapon();
  if (p.hurt > 0) { const gr = ctx.createRadialGradient(CW / 2, CH / 2, CH * 0.25, CW / 2, CH / 2, Math.max(CW, CH) * 0.62); gr.addColorStop(0, `rgba(190,0,0,${p.hurt * 0.12})`); gr.addColorStop(1, `rgba(190,0,0,${Math.min(0.75, p.hurt * 0.8)})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, CW, CH);
    const a = L.angDiff(p.hurtFrom, p.a) - Math.PI / 2, r = 46 * U; ctx.strokeStyle = `rgba(255,70,50,${Math.min(1, p.hurt * 1.5)})`; ctx.lineWidth = 5 * U; ctx.beginPath(); ctx.arc(CW / 2, CH / 2, r, a - 0.4, a + 0.4); ctx.stroke(); }
  if (screen === 'playing' || screen === 'paused') hud();
}
let lastW = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now; clock += dt; frames++;
  if (screen === 'playing') {
    acc += dt; let n = 0; while (acc >= L.TICK && n++ < 7 && g.status === 'playing') { acc -= L.TICK; L.step(g, input()); } if (n >= 7) acc = 0;
    if (g.p.weapon !== lastW) { lastW = g.p.weapon; gunY = 0.8; } events(); const boss = g.monsters.some(m => m.type === 'boss' && m.state !== 'idle' && m.state !== 'dead'); Sound.tickMusic(g.level, boss);
  } else if (screen === 'title') g.p.a += dt * 0.12;
  if (screen !== 'paused') { R.tick(dt); flash -= dt; kick = Math.max(0, kick - dt * 5); shake = Math.max(0, shake - dt * 3); gunY = Math.max(0, gunY - dt * 4); msgT -= dt; }
  draw(dt);
}

// ---------------------------------------------------------------- input
const block = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
addEventListener('keydown', e => {
  if (e.code === 'KeyN' && e.target.tagName !== 'INPUT') { say(Sound.toggle() ? 'SOUND OFF' : 'SOUND ON', 1.2); syncMute(); return; }
  if (screen !== 'playing') { if (screen === 'paused' && (e.code === 'KeyP') ) { show('playing'); grab(); } return; }
  if (block.includes(e.code)) e.preventDefault();
  if (e.code === 'KeyP' || e.code === 'Escape') return show('paused');
  if (e.repeat) return; if (e.code === 'Tab' || e.code === 'KeyM') bigMap = !bigMap; if (/^Digit[123]$/.test(e.code)) wantWeapon = +e.code[5] - 1; keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); mouse.down = false; if (screen === 'playing' && !bot) show('paused'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'playing') show('paused'); });
let locked = false; document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === cv; if (locked && !l && screen === 'playing') show('paused'); locked = l; });
addEventListener('mousemove', e => { if (screen === 'playing' && (locked || mouse.look)) mouse.dx += Math.max(-300, Math.min(300, e.movementX)) * 0.0024 * sens; });
cv.addEventListener('mousedown', e => { if (screen !== 'playing' || touch) return; if (!locked && !bot) grab(); if (e.button === 0) mouse.down = true; if (e.button === 2) usePulse = 3; mouse.look = true; });
addEventListener('mouseup', () => { mouse.down = false; mouse.look = false; }); addEventListener('contextmenu', e => { if (screen === 'playing') e.preventDefault(); });
addEventListener('wheel', e => { if (screen === 'playing' && !bot) cycle(e.deltaY > 0 ? 1 : -1); }, { passive: true });
const setTouch = () => { if (!touch) { touch = true; document.body.classList.add('touch'); } }; if (window.matchMedia && matchMedia('(pointer: coarse)').matches) setTouch();
addEventListener('touchstart', setTouch, { passive: true });
cv.addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches) { if (t.clientX < innerWidth * 0.45 && stick.id === null) { stick.id = t.identifier; stick.ox = t.clientX; stick.oy = t.clientY; const n = $('stick'); n.style.left = t.clientX + 'px'; n.style.top = t.clientY + 'px'; n.classList.add('on'); } else if (drag.id === null) { drag.id = t.identifier; drag.x = t.clientX; } } }, { passive: false });
cv.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === stick.id) { let x = (t.clientX - stick.ox) / 46, y = (t.clientY - stick.oy) / 46; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; $('knob').style.transform = `translate(${x * 34}px,${y * 34}px)`; } else if (t.identifier === drag.id) { mouse.dx += (t.clientX - drag.x) * 0.007 * sens; drag.x = t.clientX; } } }, { passive: false });
const lift = e => { for (const t of e.changedTouches) { if (t.identifier === stick.id) { stick.id = null; stick.x = stick.y = 0; $('stick').classList.remove('on'); $('knob').style.transform = ''; } if (t.identifier === drag.id) drag.id = null; } }; cv.addEventListener('touchend', lift); cv.addEventListener('touchcancel', lift);
const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); on(e); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, off || (() => {})); };
let fx = null; hold('t-fire', e => { tbtn.fire = true; fx = e.clientX; $('t-fire').setPointerCapture(e.pointerId); }, () => { tbtn.fire = false; fx = null; }); $('t-fire').addEventListener('pointermove', e => { if (fx !== null) { mouse.dx += (e.clientX - fx) * 0.007 * sens; fx = e.clientX; } });
hold('t-use', () => { tbtn.use = true; }, () => { tbtn.use = false; }); hold('t-gun', () => cycle(1)); hold('t-map', () => { bigMap = !bigMap; }); hold('t-pause', () => show('paused'));

// ---------------------------------------------------------------- menus
const syncMute = () => { for (const b of document.querySelectorAll('.mute')) b.textContent = Sound.muted ? 'Sound: off' : 'Sound: on'; }, newSeed = () => Math.floor(Math.random() * 1e6), readSeed = () => { const v = $('seed').value.trim(); if (/^\d{1,9}$/.test(v)) return +v; let h = 0; for (const c of v) h = (h * 31 + c.charCodeAt(0)) >>> 0; return v ? h % 1e9 : newSeed(); };
function toTitle() { bot = null; g = L.newGame(readSeed()); g.p.x = g.L.spawn.x; g.monsters.length = 0; show('title'); }
$('start').onclick = () => start(readSeed()); $('watch').onclick = () => start(readSeed(), true); $('dice').onclick = () => { $('seed').value = newSeed(); toTitle(); };
$('resume').onclick = () => { show('playing'); grab(); }; $('continue').onclick = go; $('retry').onclick = () => start(seed, !!bot); $('again').onclick = () => { $('seed').value = newSeed(); start(readSeed()); };
for (const b of document.querySelectorAll('.quit')) b.onclick = toTitle; for (const b of document.querySelectorAll('.mute')) b.onclick = () => { Sound.init(); Sound.toggle(); syncMute(); };
$('sens').value = sens; $('sens').oninput = e => { sens = +e.target.value; store.set('sens', sens); };
{ const c = $('logo'), x = c.getContext('2d'); x.textAlign = 'center'; x.font = 'bold 28px Georgia, serif'; x.fillStyle = '#fff'; x.fillText('WARDENFALL', 110, 32); const d = x.getImageData(0, 0, 220, 46), q = d.data, on = (X, Y) => X >= 0 && Y >= 0 && X < 220 && Y < 46 && src[(Y * 220 + X) * 4 + 3] > 110, src = q.slice();
  for (let y = 0; y < 46; y++) for (let X = 0; X < 220; X++) { const i = (y * 220 + X) * 4; let c2 = null; if (on(X, y)) { const t = (y - 9) / 26; c2 = !on(X, y - 1) ? [255, 246, 200] : [255 - t * 70, 200 - t * 160, 70 - t * 40]; } else if (on(X - 1, y) || on(X + 1, y) || on(X, y - 1) || on(X, y + 1) || on(X, y - 2) || on(X, y - 3)) c2 = [40, 8, 12]; q[i + 3] = c2 ? 255 : 0; if (c2) { q[i] = c2[0]; q[i + 1] = c2[1]; q[i + 2] = c2[2]; } } x.putImageData(d, 0, 0); }
addEventListener('resize', fit); fit(); $('seed').value = new URLSearchParams(location.search).get('seed') || newSeed(); record0(); toTitle(); requestAnimationFrame(frame);
function record0() { $('best').textContent = best ? 'BEST SCORE ' + best : ''; }
window.__game = { get g() { return g; }, get screen() { return screen; }, get frames() { return frames; }, start, go };
})();
