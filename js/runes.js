// Rule-based rune recognition (see spec section 符文 / 符文辨識).
// Each rune has a check that turns stroke features into a 0..1 score.
(function (root) {
  'use strict';

  // ---------------- rune list ----------------
  // ref: rough trace of the rune drawing (from the spec's overview picture),
  //      only used by tests / the test page as an example stroke.
  const RUNES = {
    rune_1: { kind: 'normal', name: 'V', ref: [[35, 50], [50, 130], [70, 180], [85, 212], [110, 160], [135, 100], [158, 55]] },
    rune_2: { kind: 'normal', name: 'Λ', ref: [[215, 210], [240, 150], [285, 52], [310, 120], [343, 212]] },
    rune_3: { kind: 'normal', name: '有出口的圓', ref: [[442, 70], [425, 68], [400, 85], [390, 120], [392, 160], [410, 185], [440, 192], [480, 185], [515, 170], [530, 150], [528, 120], [515, 95], [485, 75]] },
    rune_4: { kind: 'normal', name: 'γ', ref: [[600, 52], [620, 80], [640, 100], [660, 125], [678, 160], [672, 185], [648, 213], [615, 207], [595, 190], [598, 150], [615, 120], [640, 95], [665, 65], [690, 47]] },
    rune_5: { kind: 'normal', name: 'Z', ref: [[765, 63], [885, 63], [820, 120], [760, 190], [765, 198], [895, 197]] },
    rune_6: { kind: 'normal', name: '橫線', ref: [[936, 131], [1000, 129], [1077, 128]] },
    rune_7: { kind: 'normal', name: '直線', ref: [[1190, 48], [1188, 120], [1188, 210]] },
    purple_1: { kind: 'purple', name: 'W', ref: [[28, 320], [40, 388], [78, 322], [100, 392], [130, 322], [148, 392], [166, 325]] },
    purple_2: { kind: 'purple', name: '雙圈', ref: [[235, 428], [255, 405], [265, 370], [265, 330], [255, 295], [240, 275], [220, 280], [212, 305], [215, 335], [232, 350], [262, 353], [292, 353], [325, 352], [345, 335], [345, 300], [330, 288], [305, 285], [292, 300], [290, 340], [292, 380], [298, 420], [303, 438]] },
    purple_3: { kind: 'purple', name: '£', ref: [[420, 320], [450, 323], [480, 322], [505, 310], [512, 290], [500, 272], [480, 272], [465, 290], [460, 320], [458, 360], [455, 385], [445, 415], [430, 438], [412, 430], [405, 405], [420, 390], [460, 382], [490, 388], [515, 392]] },
    spell_lightning: { kind: 'spell', name: '閃電', ref: [[640, 273], [625, 305], [607, 357], [640, 348], [680, 340], [665, 380], [655, 410], [643, 440]] },
    spell_slow: { kind: 'spell', name: '螺旋', ref: [[858, 272], [835, 268], [800, 280], [775, 310], [765, 360], [775, 410], [810, 435], [850, 435], [878, 405], [885, 365], [870, 330], [840, 318], [810, 325], [793, 355], [795, 390], [820, 410], [850, 400], [860, 370], [845, 355], [825, 362], [820, 380], [830, 382]] },
    spell_fire: { kind: 'spell', name: '愛心', ref: [[985, 415], [968, 385], [950, 350], [940, 315], [940, 295], [955, 285], [975, 278], [995, 290], [1008, 318], [1020, 300], [1040, 282], [1065, 278], [1073, 300], [1072, 340], [1055, 380], [1040, 405], [1020, 435]] },
    spell_reverse: { kind: 'spell', name: 'Ω', ref: [[1118, 402], [1140, 402], [1158, 405], [1150, 385], [1140, 365], [1132, 340], [1135, 320], [1150, 308], [1185, 302], [1215, 315], [1228, 335], [1228, 360], [1215, 380], [1200, 405], [1230, 406], [1260, 407]] },
  };
  const IDS = Object.keys(RUNES);
  const NORMAL = IDS.filter(k => RUNES[k].kind === 'normal');
  const PURPLE = IDS.filter(k => RUNES[k].kind === 'purple');

  // Images drawn on balloons / buttons (from Runes.docx, white removed).
  const IMG = {};
  if (typeof Image !== 'undefined') {
    for (const id of IDS) { IMG[id] = new Image(); IMG[id].src = 'runes/' + id + '.png'; }
  }

  // ---------------- geometry helpers ----------------
  const N = 64, K = 3, CORNER_DEG = 55;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function pathLength(pts) { let d = 0; for (let i = 1; i < pts.length; i++) d += dist(pts[i], pts[i - 1]); return d; }
  function resample(pts, n) {
    const I = pathLength(pts) / (n - 1);
    const src = pts.map(p => [p[0], p[1]]);
    const out = [src[0].slice()];
    let D = 0;
    for (let i = 1; i < src.length; i++) {
      const d = dist(src[i], src[i - 1]);
      if (D + d >= I && d > 0) {
        const t = (I - D) / d;
        const q = [src[i - 1][0] + t * (src[i][0] - src[i - 1][0]), src[i - 1][1] + t * (src[i][1] - src[i - 1][1])];
        out.push(q); src.splice(i, 0, q); D = 0;
      } else D += d;
    }
    while (out.length < n) out.push(src[src.length - 1].slice());
    return out.slice(0, n);
  }
  function segIntersect(a, b, c, d) {
    const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
  }
  // 0 at `bad`, 1 at `good`, linear in between (works in either direction)
  function ramp(x, bad, good) {
    const t = (x - bad) / (good - bad);
    return Math.max(0, Math.min(1, t));
  }
  const unit = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

  // ---------------- features ----------------
  // Drop points that repeat one of the last few points (iOS re-sent coalesced events).
  function dedupe(points) {
    const out = [];
    for (const p of points) {
      let dup = false;
      for (let k = Math.max(0, out.length - 6); k < out.length; k++) {
        if (out[k][0] === p[0] && out[k][1] === p[1]) { dup = true; break; }
      }
      if (!dup) out.push(p);
    }
    return out;
  }

  function features(points) {
    if (!points || points.length < 3) return null;
    points = dedupe(points);
    if (points.length < 3) return null;
    const raw = pathLength(points);
    if (raw < 15) return null;
    let pts = resample(points, N);
    for (let k = 0; k < 2; k++) {
      pts = pts.map((p, i) => (i === 0 || i === N - 1) ? p
        : [0.25 * pts[i - 1][0] + 0.5 * p[0] + 0.25 * pts[i + 1][0], 0.25 * pts[i - 1][1] + 0.5 * p[1] + 0.25 * pts[i + 1][1]]);
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, lowI = 0;
    pts.forEach((p, i) => {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]);
      if (p[1] > maxY) { maxY = p[1]; lowI = i; }
    });
    const w = Math.max(maxX - minX, 1), h = Math.max(maxY - minY, 1), size = Math.max(w, h);
    const len = pathLength(pts);

    // turning angle over a window -> corners (local maxima above CORNER_DEG)
    const ang = new Array(N).fill(0);
    for (let i = K; i < N - K; i++) {
      const v1 = [pts[i][0] - pts[i - K][0], pts[i][1] - pts[i - K][1]];
      const v2 = [pts[i + K][0] - pts[i][0], pts[i + K][1] - pts[i][1]];
      const l = Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1]);
      ang[i] = l ? Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / l))) * 180 / Math.PI : 0;
    }
    const corners = [];
    for (let i = K; i < N - K; i++) {
      if (ang[i] < CORNER_DEG) continue;
      let isMax = true;
      for (let j = i - K; j <= i + K; j++) {
        if (j !== i && (ang[j] > ang[i] || (ang[j] === ang[i] && j < i))) { isMax = false; break; }
      }
      if (isMax) corners.push({ i, turn: ang[i], p: pts[i] });
    }
    // pieces between corners
    const cut = [0].concat(corners.map(c => c.i), [N - 1]);
    const segs = [];
    for (let s = 0; s < cut.length - 1; s++) {
      const part = pts.slice(cut[s], cut[s + 1] + 1);
      const a = part[0], b = part[part.length - 1];
      const chord = dist(a, b), arc = pathLength(part);
      segs.push({ dx: b[0] - a[0], dy: b[1] - a[1], len: chord || 1, straight: arc ? chord / arc : 1 });
    }
    // closed spaces: self-crossings + places where the stroke touches itself
    // a closed space must enclose some area (two legs running close together do not count)
    const enclosed = (i, j) => {
      let a = 0;
      for (let k = i; k < j; k++) a += pts[k][0] * pts[k + 1][1] - pts[k + 1][0] * pts[k][1];
      a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
      return Math.abs(a) / 2 / (size * size) >= 0.012;
    };
    const events = [];
    for (let i = 0; i < N - 1; i++) {
      for (let j = i + 2; j < N - 1; j++) {
        if (segIntersect(pts[i], pts[i + 1], pts[j], pts[j + 1])) { if (enclosed(i + 1, j)) events.push([i, j]); }
        else if (j - i >= 10 && !(i < 4 && j > N - 6) && dist(pts[i], pts[j]) < 0.06 * size && enclosed(i, j)) events.push([i, j]);
      }
    }
    const clusters = [];
    for (const e of events) {
      const c = clusters.find(c => Math.abs(c[0] - e[0]) <= 5 && Math.abs(c[1] - e[1]) <= 5);
      if (c) { c[0] = e[0]; c[1] = e[1]; } else clusters.push(e.slice());
    }
    // signed turning (y points down: positive = clockwise on screen)
    let turn = 0;
    for (let i = 1; i < N - 1; i++) {
      const a = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
      const b = [pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]];
      turn += Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) * 180 / Math.PI;
    }
    const first = pts[0], last = pts[N - 1];
    return {
      pts, w, h, size, len, corners, segs, loops: clusters.length, turn,
      gap: dist(first, last) / size,
      straight: dist(first, last) / len,
      chordDir: unit([last[0] - first[0], last[1] - first[1]]),
      startDir: unit([pts[5][0] - first[0], pts[5][1] - first[1]]),
      endDir: unit([last[0] - pts[N - 6][0], last[1] - pts[N - 6][1]]),
      lowFrac: lowI / (N - 1),
      firstY: (first[1] - minY) / h, lastY: (last[1] - minY) / h,
    };
  }

  // ---------------- per-rune checks (spec 符文判斷標準) ----------------
  const sharp = c => ramp(c ? c.turn : 0, 50, 65); // turn > 90° = acute angle; smoothing rounds corners a bit
  const allStraight = (f, bad, good) => Math.min(...f.segs.map(s => ramp(s.straight, bad, good)));
  const noLoop = f => f.loops === 0 ? 1 : 0;
  const dirScore = d => ramp(d, 0.25, 0.55); // unit component mostly in that direction
  const top2 = f => f.corners.slice().sort((a, b) => b.turn - a.turn).slice(0, 2).sort((a, b) => a.i - b.i);

  const CHECKS = {
    // V: down then up, one sharp turn, no closed space, both strokes fairly straight
    rune_1: f => f.corners.length !== 1 ? 0 : Math.min(sharp(f.corners[0]), noLoop(f), allStraight(f, 0.8, 0.92),
      dirScore(f.segs[0].dy / f.segs[0].len), dirScore(-f.segs[1].dy / f.segs[1].len)),
    // Λ: up then down
    rune_2: f => f.corners.length !== 1 ? 0 : Math.min(sharp(f.corners[0]), noLoop(f), allStraight(f, 0.8, 0.92),
      dirScore(-f.segs[0].dy / f.segs[0].len), dirScore(f.segs[1].dy / f.segs[1].len)),
    // circle that keeps an opening (ends must not join), any direction
    rune_3: f => Math.min(noLoop(f), f.corners.filter(c => c.i > 5 && c.i < N - 6).length <= 1 ? 1 : 0,
      ramp(Math.abs(f.turn), 240, 290), ramp(Math.abs(f.turn), 470, 420),
      ramp(f.gap, 0.05, 0.1), ramp(f.gap, 0.88, 0.68), ramp(f.w / f.h, 0.35, 0.5), ramp(f.h / f.w, 0.35, 0.5)),
    // γ: arc from the top down, back up the other side crossing it -> one closed space; both ends at the top
    rune_4: f => Math.min(f.loops === 1 ? 1 : 0, ramp(f.firstY, 0.5, 0.3), ramp(f.lastY, 0.5, 0.3),
      ramp(f.lowFrac, 0.15, 0.3), ramp(f.lowFrac, 0.85, 0.7)),
    // Z: two sharp turns, three straight strokes, top and bottom strokes horizontal, no closed space
    rune_5: f => {
      if (f.corners.length !== 2) return 0;
      const [a, b, c] = f.segs;
      return Math.min(noLoop(f), sharp(f.corners[0]), sharp(f.corners[1]), allStraight(f, 0.8, 0.92),
        ramp(Math.abs(a.dx) / a.len, 0.7, 0.88), ramp(Math.abs(c.dx) / c.len, 0.7, 0.88),
        Math.sign(a.dx) === Math.sign(c.dx) && Math.sign(b.dx) === -Math.sign(a.dx) ? 1 : 0,
        ramp(f.w / f.h, 0.5, 0.7));
    },
    // horizontal straight line
    rune_6: f => Math.min(ramp(f.straight, 0.88, 0.95), ramp(Math.abs(f.chordDir[0]), 0.87, 0.94)),
    // vertical straight line
    rune_7: f => Math.min(ramp(f.straight, 0.88, 0.95), ramp(Math.abs(f.chordDir[1]), 0.87, 0.94)),
    // W: five turns, wider than tall
    purple_1: f => Math.min(f.corners.length === 5 ? 1 : (f.corners.length === 4 || f.corners.length === 6) ? 0.6 : 0,
      noLoop(f), ramp(f.w / f.h, 0.75, 0.95), ramp(Math.min(f.firstY, f.lastY), 0.45, 0.25), ramp(Math.abs(f.turn), 400, 300)), // W starts or ends at the top
    // two closed spaces, starts going up, ends going down
    purple_2: f => Math.min(f.loops === 2 ? 1 : f.loops === 3 ? 0.6 : 0, dirScore(-f.startDir[1]), dirScore(f.endDir[1])),
    // two closed spaces, starts sideways and ends in the same sideways direction
    purple_3: f => Math.min(f.loops === 2 ? 1 : 0, ramp(Math.abs(f.startDir[0]), 0.55, 0.8),
      ramp(Math.sign(f.startDir[0]) * f.endDir[0], 0.45, 0.75)),
    // lightning: two sharp turns, taller than wide, first and last strokes steep
    spell_lightning: f => {
      if (f.corners.length < 2 || f.corners.length > 3) return 0;
      const [c1, c2] = top2(f);
      const p = f.pts, a = p[0], m1 = p[c1.i], m2 = p[c2.i], b = p[N - 1];
      const steep = (u, v) => Math.abs(v[1] - u[1]) / (dist(u, v) || 1);
      // the three strokes between the two turns must be fairly straight
      const straightPart = (i, j) => { const part = p.slice(i, j + 1); return dist(part[0], part[part.length - 1]) / (pathLength(part) || 1); };
      const str = Math.min(straightPart(0, c1.i), straightPart(c1.i, c2.i), straightPart(c2.i, N - 1));
      return Math.min(noLoop(f), sharp(c1), sharp(c2), f.corners.length === 2 ? 1 : 0.7, ramp(str, 0.82, 0.92),
        ramp(f.h / f.w, 1.1, 1.5), ramp(steep(a, m1), 0.55, 0.75), ramp(steep(m2, b), 0.55, 0.75));
    },
    // counter-clockwise spiral, at least 1.5 turns
    spell_slow: f => f.loops > 1 ? 0 : ramp(-f.turn, 490, 545),
    // heart: starts going up, two humps with a corner between them, ends going down
    spell_fire: f => {
      const mid = f.corners.filter(c => c.i > N * 0.25 && c.i < N * 0.75).sort((a, b) => b.turn - a.turn)[0];
      if (!mid || f.loops > 1) return 0;
      const before = Math.min(...f.pts.slice(0, mid.i).map(p => p[1]));
      const after = Math.min(...f.pts.slice(mid.i).map(p => p[1]));
      const dip = Math.min(mid.p[1] - before, mid.p[1] - after) / f.h;
      return Math.min(dirScore(-f.startDir[1]), dirScore(f.endDir[1]), ramp(mid.turn, 55, 80), ramp(dip, 0.04, 0.12));
    },
    // Ω: short sideways line, up into an open loop, sideways line out in the same direction
    spell_reverse: f => Math.min(noLoop(f), f.corners.length >= 2 ? 1 : 0.3,
      ramp(Math.abs(f.startDir[0]), 0.6, 0.85), ramp(Math.sign(f.startDir[0]) * f.endDir[0], 0.6, 0.85),
      ramp(f.firstY, 0.3, 0.5), ramp(f.lastY, 0.3, 0.5), ramp(f.gap, 0.25, 0.45)),
  };

  function scoreAll(points, ids) {
    const f = features(points);
    const out = {};
    for (const id of ids || IDS) {
      let s = 0;
      if (f) { try { s = CHECKS[id](f) || 0; } catch (e) { s = 0; } }
      out[id] = Math.max(0, Math.min(1, s));
    }
    return out;
  }

  // Best candidate (only the runes currently on screen / pending spells).
  function recognize(points, candidates) {
    if (!candidates || !candidates.length) return null;
    const s = scoreAll(points, candidates);
    let best = null;
    for (const id of candidates) if (!best || s[id] > best.score) best = { id, score: s[id] };
    return best;
  }

  root.Runes = { RUNES, IDS, NORMAL, PURPLE, IMG, recognize, scoreAll, features, THRESHOLD: 0.5 };
})(typeof window !== 'undefined' ? window : globalThis);
