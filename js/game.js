(function () {
  'use strict';
  const { IMG, NORMAL, PURPLE, recognize, THRESHOLD } = window.Runes;

  // ---------------- config ----------------
  const W = 360, H = 640, GROUND = 520;
  const CFG = {
    types: {
      normal: { balloons: 1, prob: 0.50, coins: 1, score: 1, color: '#333', label: 'Normal soldier' },
      gold:   { balloons: 5, prob: 0.20, coins: 5, score: 4, color: '#d4a000', label: 'Golden soldier' },
      purple: { balloons: 1, prob: 0.15, coins: 3, score: 3, color: '#8e44ad', label: 'Purple soldier' },
      brown:  { balloons: 3, prob: 0.15, coins: 5, score: 4, color: '#8b5a2b', label: 'Brown soldier' },
      king:   { balloons: 30, prob: 0, coins: 30, score: 20, color: '#c0392b', label: 'King' },
    },
    defaultSpeed: { normal: 1, gold: 1, purple: 1, brown: 1, king: 0.2, spawn: 1 },
    kingEvery: 100, kingActive: 5,
    spawn: { def: 1, min: 0.1, max: 5, step: 0.1 }, // seconds per soldier
    chestEvery: 45, chestHits: 6, chestCoins: 20, chestTime: 16,
    spells: [
      { id: 'slow', rune: 'spell_slow', price: 20, name: '緩速', color: '#3498db' },
      { id: 'bolt', rune: 'spell_lightning', price: 60, name: '閃電', color: '#f1c40f' },
      { id: 'fire', rune: 'spell_fire', price: 35, name: '火焰', color: '#e74c3c' },
      { id: 'back', rune: 'spell_reverse', price: 75, name: '反向', color: '#16a085' },
    ],
    slowFactor: 0.25, slowTime: 5,
    balloonR: 19,
  };
  const TYPE_ORDER = ['normal', 'gold', 'purple', 'brown', 'king'];

  // ---------------- storage ----------------
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  let speeds = Object.assign({}, CFG.defaultSpeed, store.get('rg_speeds', {}));
  // spawn mix in 5 % units (sum 20) for normal/gold/purple/brown, and kills needed for the king (0 = never)
  const MIX_TYPES = ['normal', 'gold', 'purple', 'brown'];
  const DEF_MIX = MIX_TYPES.map(t => Math.round(CFG.types[t].prob * 20));
  let mix = store.get('rg_mix', DEF_MIX);
  if (!Array.isArray(mix) || mix.length !== 4 || mix.reduce((a, b) => a + b, 0) !== 20) mix = DEF_MIX.slice();
  let bossReq = store.get('rg_boss', CFG.kingEvery);

  // ---------------- canvas ----------------
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let scale = 1;
  function resize() {
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    const dpr = window.devicePixelRatio || 1;
    canvas.style.width = W * s + 'px';
    canvas.style.height = H * s + 'px';
    canvas.width = Math.round(W * s * dpr);
    canvas.height = Math.round(H * s * dpr);
    scale = s * dpr;
    document.getElementById('wrap').style.width = W * s + 'px';
    document.getElementById('wrap').style.height = H * s + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------- state ----------------
  let G = null;           // game state
  let mode = 'menu';      // menu | play | pause | countdown | over
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  function pickDistinct(pool, n) {
    const a = pool.slice(), out = [];
    while (out.length < n && a.length) out.push(a.splice(Math.floor(Math.random() * a.length), 1)[0]);
    return out;
  }

  function newGame() {
    G = {
      t: 0, coins: 0, score: 0, kills: 0,
      enemies: [], effects: [], chest: null,
      nextSpawn: 1, nextChest: CFG.chestEvery,
      pending: {}, fire: false, slowUntil: -1,
      stroke: null, trails: [],
    };
  }

  function startY(type) { return type === 'king' ? 175 : 125; }
  function fallSpeed(type) { return (GROUND - startY(type)) / (5 / speeds[type]); }

  function spawnSoldier() {
    let r = Math.random() * 20, type = 'normal';
    for (let i = 0; i < 4; i++) {
      if (mix[i] > 0 && r < mix[i]) { type = MIX_TYPES[i]; break; }
      r -= mix[i];
    }
    const n = CFG.types[type].balloons;
    let runes;
    if (type === 'purple') runes = [pick(PURPLE)];
    else if (type === 'normal') runes = [pick(NORMAL)];
    else runes = pickDistinct(NORMAL, n);
    const margin = 20 + (n - 1) * 18 + CFG.balloonR;
    G.enemies.push({
      type, x: rand(margin, W - margin), y: startY(type), vy: fallSpeed(type),
      runes, state: 'fly', wob: Math.random() * 6,
    });
  }

  function spawnKing() {
    const active = [];
    for (let i = 0; i < CFG.kingActive; i++) active.push(pick(NORMAL));
    G.enemies.push({
      type: 'king', x: W / 2, y: startY('king'), vy: fallSpeed('king'),
      runes: active, queue: CFG.types.king.balloons - CFG.kingActive, state: 'fly', wob: 0,
    });
  }

  function spawnChest() {
    G.chest = { x: W + 30, y: 190, rune: pick(NORMAL), hits: 0, state: 'fly', vy: 0 };
  }

  // ---------------- kills / popping ----------------
  function popup(x, y, text, color) {
    G.effects.push({ kind: 'text', x, y, text, color: color || '#222', life: 1 });
  }
  function burst(x, y, color) {
    G.effects.push({ kind: 'pop', x, y, color, life: 0.35 });
  }

  // Remove one balloon (index) from enemy e. Returns true if the enemy died.
  function removeBalloon(e, idx) {
    e.runes.splice(idx, 1);
    if (e.type === 'king' && e.queue > 0) { e.runes.splice(idx, 0, pick(NORMAL)); e.queue--; }
    if (e.type === 'brown') {
      const left = e.runes.length;
      const base = fallSpeed('brown');
      e.vy = Math.sign(e.vy || 1) * base * (left === 2 ? 1.2 : left === 1 ? 1.4 : 1);
    }
    if (e.runes.length === 0) { killEnemy(e, true); return true; }
    return false;
  }

  function killEnemy(e, reward) {
    e.state = 'dead';
    e.vy = 60;
    const t = CFG.types[e.type];
    if (reward) {
      G.coins += t.coins;
      G.score += t.score;
      popup(e.x, e.y - 50, `+${t.score}  ●${t.coins}`, '#b8860b');
    }
    if (e.type !== 'king') countKill();
  }

  function countKill() {
    G.kills++;
    if (bossReq > 0 && G.kills >= bossReq && !G.enemies.some(e => e.type === 'king' && e.state === 'fly')) {
      G.kills = 0;
      spawnKing();
      popup(W / 2, 260, '國王來了！', '#c0392b');
    }
  }

  function comboBonus(n, x, y) {
    if (n >= 2) {
      G.score += n;
      popup(x, y, `${n} 連殺！+${n}`, '#e67e22');
    }
  }

  function balloonPos(e, i) {
    const n = e.runes.length;
    if (e.type === 'king') {
      const ang = (-90 + (i - (n - 1) / 2) * 32) * Math.PI / 180;
      return [e.x + Math.cos(ang) * 95, e.y - 60 + Math.sin(ang) * 85];
    }
    const sp = 36;
    return [e.x + (i - (n - 1) / 2) * sp, e.y - 92 - (n > 1 ? (i % 2) * 14 : 0) + Math.sin(G.t * 2 + e.wob + i) * 2];
  }

  function applyRune(id, sx, sy) {
    // spells first
    for (const sp of CFG.spells) {
      if (sp.rune === id && G.pending[sp.id]) { castSpell(sp); return true; }
    }
    let kills = 0, hit = false;
    for (const e of G.enemies) {
      if (e.state !== 'fly' && e.state !== 'up') continue;
      for (let i = e.runes.length - 1; i >= 0; i--) {
        if (e.runes[i] === id) {
          const [bx, by] = balloonPos(e, i);
          burst(bx, by, CFG.types[e.type].color);
          hit = true;
          if (removeBalloon(e, i)) { kills++; break; }
        }
      }
    }
    if (G.chest && G.chest.state === 'fly' && G.chest.rune === id) {
      hit = true;
      burst(G.chest.x, G.chest.y - 60, '#e67e22');
      G.chest.hits++;
      if (G.chest.hits >= CFG.chestHits) { G.chest.state = 'fall'; G.chest.vy = 60; }
      else G.chest.rune = pick(NORMAL);
    }
    comboBonus(kills, sx, sy);
    return hit;
  }

  function castSpell(sp) {
    G.pending[sp.id] = false;
    popup(W / 2, 300, sp.name + '！', sp.color);
    if (sp.id === 'slow') G.slowUntil = G.t + CFG.slowTime;
    else if (sp.id === 'fire') G.fire = true;
    else if (sp.id === 'bolt') {
      G.effects.push({ kind: 'flash', life: 0.3 });
      let kills = 0;
      for (const e of G.enemies) {
        if (e.state !== 'fly' && e.state !== 'up') continue;
        if (e.type === 'king') {
          for (let k = 0; k < 10 && e.state !== 'dead'; k++) removeBalloon(e, 0);
          if (e.state === 'dead') kills++;
        } else { killEnemy(e, true); kills++; }
      }
      if (G.chest && G.chest.state === 'fly') { G.chest.state = 'fall'; G.chest.vy = 60; }
      comboBonus(kills, W / 2, 340);
    } else if (sp.id === 'back') {
      for (const e of G.enemies) if (e.state === 'fly') { e.state = 'up'; e.vy = -Math.abs(e.vy); }
    }
  }

  function buySpell(sp) {
    if (G.pending[sp.id]) return;
    if (sp.id === 'fire' && G.fire) return;
    if (G.coins < sp.price) return;
    G.coins -= sp.price;
    G.pending[sp.id] = true;
  }

  // ---------------- update ----------------
  function update(dt) {
    G.t += dt;
    const slow = G.t < G.slowUntil ? CFG.slowFactor : 1;

    G.nextSpawn -= dt;
    if (G.nextSpawn <= 0) {
      spawnSoldier();
      G.nextSpawn += speeds.spawn;
      if (G.nextSpawn < 0) G.nextSpawn = speeds.spawn;
    }
    G.nextChest -= dt;
    if (G.nextChest <= 0) { spawnChest(); G.nextChest = CFG.chestEvery; }

    for (const e of G.enemies) {
      if (e.state === 'fly') {
        e.y += e.vy * slow * dt;
        if (e.y >= GROUND) {
          if (G.fire) {
            G.fire = false;
            e.state = 'gone';
            popup(e.x, GROUND - 40, '燒掉了！', '#e74c3c');
            G.effects.push({ kind: 'burn', x: e.x, life: 0.8 });
            if (e.type !== 'king') countKill();
          } else {
            e.y = GROUND;
            gameOver();
            return;
          }
        }
      } else if (e.state === 'dead') {
        e.vy += 900 * dt;
        e.y += e.vy * dt;
        if (e.y >= GROUND) { e.y = GROUND; e.state = 'gone'; burst(e.x, GROUND - 10, '#999'); }
      } else if (e.state === 'up') {
        e.y += e.vy * slow * dt;
        if (e.y < -60) e.state = 'gone';
      }
    }
    G.enemies = G.enemies.filter(e => e.state !== 'gone');

    const c = G.chest;
    if (c) {
      if (c.state === 'fly') {
        c.x -= (W + 60) / CFG.chestTime * slow * dt;
        if (c.x < -40) G.chest = null;
      } else {
        c.vy += 900 * dt;
        c.y += c.vy * dt;
        if (c.y >= GROUND - 12) {
          G.coins += CFG.chestCoins;
          popup(c.x, GROUND - 50, `寶箱 ●+${CFG.chestCoins}`, '#b8860b');
          G.chest = null;
        }
      }
    }

    for (const f of G.effects) { f.life -= dt; if (f.kind === 'text') f.y -= 30 * dt; }
    G.effects = G.effects.filter(f => f.life > 0);
  }

  // ---------------- drawing ----------------
  // Rune pictures from Runes.docx, recoloured black.
  function drawRune(id, cx, cy, size, alpha) {
    const img = IMG[id];
    if (!img || !img.complete || !img.naturalWidth) return;
    const k = size / Math.max(img.naturalWidth, img.naturalHeight);
    const w = img.naturalWidth * k, h = img.naturalHeight * k;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
  }

  // Two layers: strings (with the bodies) first, then balloons on top of everything.
  function drawBalloon(x, y, r, fill, rune, hx, hy, layer) {
    if (layer === 0) {
      ctx.strokeStyle = '#555'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.quadraticCurveTo((hx + x) / 2 + 6, (hy + y + r) / 2, x, y + r);
      ctx.stroke();
      return;
    }
    ctx.fillStyle = fill; ctx.strokeStyle = '#333'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.1, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    if (rune === '?') {
      ctx.fillStyle = '#666'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', x, y + 1);
    } else if (rune) drawRune(rune, x, y, r * 1.5);
  }

  function drawStick(x, y, color, s, crown, falling) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(s, s);
    if (falling) ctx.rotate(Math.sin(G.t * 20) * 0.4);
    ctx.strokeStyle = color; ctx.lineWidth = 2.5 / s * s; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, -40, 7, 0, Math.PI * 2);
    ctx.moveTo(0, -33); ctx.lineTo(0, -15);
    ctx.moveTo(0, -15); ctx.lineTo(-8, 0);
    ctx.moveTo(0, -15); ctx.lineTo(8, 0);
    if (falling) { ctx.moveTo(0, -28); ctx.lineTo(-11, -36); ctx.moveTo(0, -28); ctx.lineTo(11, -36); }
    else { ctx.moveTo(0, -28); ctx.lineTo(-3, -46); ctx.moveTo(0, -28); ctx.lineTo(10, -22); }
    ctx.stroke();
    if (crown) {
      ctx.fillStyle = '#f1c40f'; ctx.strokeStyle = '#a07800'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-7, -46); ctx.lineTo(-7, -54); ctx.lineTo(-3.5, -50); ctx.lineTo(0, -56);
      ctx.lineTo(3.5, -50); ctx.lineTo(7, -54); ctx.lineTo(7, -46); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  const BALLOON_FILL = { normal: '#ffffff', gold: '#ffe066', purple: '#d7b4f3', brown: '#e8c9a8', king: '#ffffff' };

  function drawEnemy(e, layer) {
    const T = CFG.types[e.type];
    const s = e.type === 'king' ? 1.5 : 1;
    const hx = e.x - 3 * s, hy = e.y - 46 * s;
    if (e.state === 'fly' || e.state === 'up') {
      if (e.type === 'king' && e.queue > 0) {
        drawBalloon(e.x, e.y - 160, 16, '#ddd', '?', hx, hy, layer);
        if (layer) ctx.fillStyle = '#555'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
        if (layer) ctx.fillText('×' + e.queue, e.x, e.y - 132);
      }
      e.runes.forEach((r, i) => {
        const [bx, by] = balloonPos(e, i);
        drawBalloon(bx, by, CFG.balloonR, BALLOON_FILL[e.type], r, hx, hy, layer);
      });
    }
    if (!layer) drawStick(e.x, e.y, T.color, s, e.type === 'king', e.state === 'dead');
  }

  function drawChest(c, layer) {
    if (c.state === 'fly') drawBalloon(c.x, c.y - 62, CFG.balloonR, '#ffd8a8', c.rune, c.x, c.y - 14, layer);
    if (layer) return;
    ctx.fillStyle = '#a0522d'; ctx.strokeStyle = '#5a2d0c'; ctx.lineWidth = 2;
    ctx.fillRect(c.x - 16, c.y - 14, 32, 22); ctx.strokeRect(c.x - 16, c.y - 14, 32, 22);
    ctx.fillStyle = '#f1c40f'; ctx.fillRect(c.x - 3, c.y - 8, 6, 7);
    ctx.beginPath(); ctx.moveTo(c.x - 16, c.y - 6); ctx.lineTo(c.x + 16, c.y - 6); ctx.stroke();
    if (c.state === 'fly') {
      ctx.fillStyle = '#5a2d0c'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`${c.hits}/${CFG.chestHits}`, c.x, c.y + 20);
    }
  }

  const PAUSE_BTN = { x: 282, y: 476, w: 66, h: 34 };
  const SPELL_BTN = CFG.spells.map((sp, i) => ({ sp, x: 52 + i * 85, y: 582, r: 32 }));

  function drawHud() {
    // ground
    ctx.strokeStyle = '#222'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, GROUND); ctx.lineTo(W, GROUND); ctx.stroke();
    if (G.fire) {
      for (let x = 6; x < W; x += 14) {
        const h = 10 + Math.sin(G.t * 12 + x) * 4;
        ctx.fillStyle = x % 28 ? '#e67e22' : '#e74c3c';
        ctx.beginPath(); ctx.moveTo(x - 7, GROUND); ctx.quadraticCurveTo(x, GROUND - h * 2, x + 7, GROUND); ctx.fill();
      }
    }
    ctx.fillStyle = '#222'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('coin  ' + G.coins, 10, 488);
    ctx.fillText('score ' + G.score, 10, 510);
    // pause button
    const p = PAUSE_BTN;
    ctx.strokeStyle = '#222'; ctx.lineWidth = 2.5; ctx.strokeRect(p.x, p.y, p.w, p.h);
    ctx.beginPath();
    ctx.moveTo(p.x + 26, p.y + 8); ctx.lineTo(p.x + 42, p.y + p.h / 2); ctx.lineTo(p.x + 26, p.y + p.h - 8); ctx.closePath();
    ctx.moveTo(p.x + 20, p.y + 6); ctx.lineTo(p.x + 20, p.y + p.h - 6);
    ctx.stroke();
    // spells
    for (const b of SPELL_BTN) {
      const sp = b.sp, pend = G.pending[sp.id];
      const can = !pend && G.coins >= sp.price && !(sp.id === 'fire' && G.fire);
      ctx.fillStyle = pend ? sp.color : '#fff';
      ctx.strokeStyle = can || pend ? '#222' : '#bbb'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      drawRune(sp.rune, b.x, b.y - 5, 30, can || pend ? 1 : 0.3);
      ctx.fillStyle = pend ? '#fff' : can ? '#222' : '#aaa';
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(pend ? '畫出來！' : sp.name + ' ●' + sp.price, b.x, b.y + 22);
    }
  }

  function draw() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.fillStyle = '#fbfaf5'; ctx.fillRect(0, 0, W, H);
    if (!G) return;
    if (G.t < G.slowUntil) { ctx.fillStyle = 'rgba(52,152,219,0.08)'; ctx.fillRect(0, 0, W, GROUND); }
    for (const layer of [0, 1]) {
      for (const e of G.enemies) drawEnemy(e, layer);
      if (G.chest) drawChest(G.chest, layer);
    }
    drawHud();

    for (const f of G.effects) {
      if (f.kind === 'text') {
        ctx.globalAlpha = Math.min(1, f.life * 2);
        ctx.fillStyle = f.color; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(f.text, f.x, f.y);
      } else if (f.kind === 'pop') {
        ctx.globalAlpha = f.life / 0.35;
        ctx.strokeStyle = f.color; ctx.lineWidth = 2;
        const r = 20 + (0.35 - f.life) * 80;
        for (let k = 0; k < 8; k++) {
          const a = k * Math.PI / 4;
          ctx.beginPath(); ctx.moveTo(f.x + Math.cos(a) * r * 0.6, f.y + Math.sin(a) * r * 0.6);
          ctx.lineTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r); ctx.stroke();
        }
      } else if (f.kind === 'flash') {
        ctx.globalAlpha = f.life / 0.3 * 0.7;
        ctx.fillStyle = '#fff6a0'; ctx.fillRect(0, 0, W, H);
      } else if (f.kind === 'burn') {
        ctx.globalAlpha = f.life / 0.8;
        ctx.fillStyle = '#e74c3c';
        ctx.beginPath(); ctx.moveTo(f.x - 20, GROUND); ctx.quadraticCurveTo(f.x, GROUND - 90, f.x + 20, GROUND); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // drawing trails
    const now = performance.now();
    G.trails = G.trails.filter(tr => now - tr.t < 600);
    for (const tr of G.trails) drawTrail(tr.pts, tr.color, 1 - (now - tr.t) / 600);
    if (G.stroke) drawTrail(G.stroke, '#6c3483', 1);
  }

  function drawTrail(pts, color, alpha) {
    if (pts.length < 2) return;
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // ---------------- input ----------------
  function toGame(ev) {
    const r = canvas.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width * W, (ev.clientY - r.top) / r.height * H];
  }
  const inRect = (p, b) => p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h;

  canvas.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    if (mode !== 'play') return;
    const p = toGame(ev);
    if (inRect(p, PAUSE_BTN)) { pause(); return; }
    if (p[1] > GROUND) {
      for (const b of SPELL_BTN) if (Math.hypot(p[0] - b.x, p[1] - b.y) <= b.r + 4) buySpell(b.sp);
      return;
    }
    G.stroke = [p];
    G.strokeT = ev.timeStamp || 0;
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
  });
  canvas.addEventListener('pointermove', ev => {
    if (!G || !G.stroke) return;
    let evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [];
    if (!evs || !evs.length) evs = [ev];
    for (const e of evs) {
      // iOS Safari can re-send coalesced points that were already delivered
      if (e.timeStamp && e.timeStamp < (G.strokeT || 0)) continue;
      if (e.timeStamp) G.strokeT = e.timeStamp;
      const p = toGame(e);
      p[1] = Math.min(p[1], GROUND);
      G.stroke.push(p);
    }
  });
  function endStroke() {
    if (!G || !G.stroke) return;
    const pts = G.stroke;
    G.stroke = null;
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let color = '#aaa';
    if (len >= 18 && mode === 'play') {
      const res = recognize(pts, candidates());
      if (res && res.score >= THRESHOLD) {
        const last = pts[pts.length - 1];
        if (applyRune(res.id, last[0], last[1] - 20)) color = '#27ae60';
      }
    }
    G.trails.push({ pts, color, t: performance.now() });
  }
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  function candidates() {
    const s = new Set();
    for (const e of G.enemies) if (e.state === 'fly' || e.state === 'up') e.runes.forEach(r => s.add(r));
    if (G.chest && G.chest.state === 'fly') s.add(G.chest.rune);
    for (const sp of CFG.spells) if (G.pending[sp.id]) s.add(sp.rune);
    return [...s];
  }

  // ---------------- screens ----------------
  const $ = id => document.getElementById(id);
  function show(id) {
    for (const el of document.querySelectorAll('.overlay')) el.hidden = el.id !== id;
  }

  function buildMenu() {
    const box = $('speeds');
    box.innerHTML = '';
    for (const t of TYPE_ORDER) {
      const row = document.createElement('div');
      row.className = 'row';
      row.innerHTML = `<span class="lbl">${CFG.types[t].label}</span><span class="val" id="v_${t}"></span>
        <span class="arrows"><button data-t="${t}" data-d="1">▲</button><button data-t="${t}" data-d="-1">▼</button></span>`;
      box.appendChild(row);
    }
    const sr = document.createElement('div');
    sr.className = 'row';
    sr.innerHTML = `<span class="lbl">SpawnRate</span><span class="val wide" id="v_spawn"></span>
      <span class="arrows"><button data-t="spawn" data-d="1">▲</button><button data-t="spawn" data-d="-1">▼</button></span>`;
    box.appendChild(sr);
    buildMix();
    box.addEventListener('click', ev => {
      const b = ev.target.closest('button');
      if (!b) return;
      const t = b.dataset.t, d = +b.dataset.d;
      if (t === 'boss') {
        bossReq = Math.min(500, Math.max(0, bossReq + d * 10));
        store.set('rg_boss', bossReq);
      } else if (t === 'spawn') {
        const S = CFG.spawn;
        speeds.spawn = Math.round(Math.min(S.max, Math.max(S.min, speeds.spawn + d * S.step)) * 10) / 10;
      } else speeds[t] = Math.round(Math.min(5, Math.max(0.1, speeds[t] + d * 0.1)) * 10) / 10;
      store.set('rg_speeds', speeds);
      refreshMenu();
    });
  }

  // Spawn-mix bar: three draggable dividers, snapping to 5 % steps; a segment may shrink to 0 %.
  const MIX_COLORS = ['#ffffff', '#fff200', '#c8bfe7', '#b97a57'];
  function buildMix() {
    const box = $('speeds');
    const wrap = document.createElement('div');
    wrap.id = 'mix';
    wrap.innerHTML = `<div id="mixLabels"></div><div id="mixBar"></div>`;
    box.appendChild(wrap);
    const br = document.createElement('div');
    br.className = 'row';
    br.innerHTML = `<span class="lbl" style="font-size:14px">Boss Spawn Requirement</span><span class="val" id="v_boss" style="width:56px"></span>
      <span class="arrows"><button data-t="boss" data-d="1">▲</button><button data-t="boss" data-d="-1">▼</button></span>`;
    box.appendChild(br);
    const bar = $('mixBar');
    let drag = null; // { idx, lastUnit }
    const unitAt = ev => {
      const r = bar.getBoundingClientRect();
      return Math.round(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * 20);
    };
    const cuts = () => [mix[0], mix[0] + mix[1], mix[0] + mix[1] + mix[2]];
    bar.addEventListener('pointerdown', ev => {
      ev.preventDefault();
      const r = bar.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width * 20;
      const c = cuts();
      let best = Infinity;
      for (let i = 0; i < 3; i++) best = Math.min(best, Math.abs(c[i] - x));
      if (best > 2.5) return;
      const near = [0, 1, 2].filter(i => Math.abs(Math.abs(c[i] - x) - best) < 1e-6);
      drag = { near, idx: near.length === 1 ? near[0] : null, start: x };
      try { bar.setPointerCapture(ev.pointerId); } catch (e) {}
    });
    bar.addEventListener('pointermove', ev => {
      if (!drag) return;
      const u = unitAt(ev), c = cuts();
      if (drag.idx == null) {
        // dividers stacked on each other: pick by drag direction
        const r = bar.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * 20;
        if (Math.abs(x - drag.start) < 0.3) return;
        drag.idx = x > drag.start ? drag.near[drag.near.length - 1] : drag.near[0];
      }
      const i = drag.idx;
      const lo = i ? c[i - 1] : 0, hi = i < 2 ? c[i + 1] : 20;
      c[i] = Math.min(hi, Math.max(lo, u));
      mix = [c[0], c[1] - c[0], c[2] - c[1], 20 - c[2]];
      store.set('rg_mix', mix);
      refreshMix();
    });
    const end = () => { drag = null; };
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  }
  function refreshMix() {
    const bar = $('mixBar'), lab = $('mixLabels');
    let seg = '', txt = '', acc = 0;
    for (let i = 0; i < 4; i++) {
      const w = mix[i] * 5;
      seg += `<div class="seg" style="width:${w}%;background:${MIX_COLORS[i]}"></div>`;
      txt += `<span style="width:${w}%">${mix[i] ? w + '%' : ''}</span>`;
      acc += mix[i];
      if (i < 3) seg += `<div class="cut" style="left:${acc * 5}%"></div>`;
    }
    bar.innerHTML = seg;
    lab.innerHTML = txt;
  }
  function refreshMenu() {
    for (const t of TYPE_ORDER) $('v_' + t).textContent = speeds[t].toFixed(1);
    $('v_spawn').textContent = `1 / ${speeds.spawn.toFixed(1)}s`;
    $('v_boss').textContent = bossReq ? bossReq : '不生成';
    refreshMix();
    $('best').textContent = store.get('rg_best', 0);
  }

  function start() { newGame(); mode = 'play'; show(null); }
  function toMenu() { mode = 'menu'; G = null; refreshMenu(); show('menu'); }
  function pause() { if (G) G.stroke = null; mode = 'pause'; show('pauseScr'); }
  function resume() {
    mode = 'countdown'; show('countScr');
    let n = 3;
    $('count').textContent = n;
    const iv = setInterval(() => {
      if (mode !== 'countdown') { clearInterval(iv); return; }
      n--;
      if (n <= 0) { clearInterval(iv); mode = 'play'; show(null); }
      else $('count').textContent = n;
    }, 1000);
  }
  function gameOver() {
    mode = 'over';
    const best = Math.max(store.get('rg_best', 0), G.score);
    store.set('rg_best', best);
    $('finalScore').textContent = G.score;
    $('finalBest').textContent = best;
    show('overScr');
  }

  $('startBtn').onclick = start;
  $('resumeBtn').onclick = resume;
  for (const b of document.querySelectorAll('.toMenu')) b.onclick = toMenu;
  for (const b of document.querySelectorAll('.restart')) b.onclick = start;
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(); });

  buildMenu();
  toMenu();

  // ---------------- loop ----------------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (mode === 'play') update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // debug hook for testing
  window.__game = { get G() { return G; }, get mode() { return mode; }, applyRune, candidates, CFG, spawnSoldier, countKill };
})();
