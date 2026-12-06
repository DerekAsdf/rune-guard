// Rune shapes + $P point-cloud recognizer (no rotation normalisation,
// stroke order / direction independent).
(function (root) {
  'use strict';

  // ---------- shape helpers (unit box, y grows downward) ----------
  const D2R = Math.PI / 180;
  function arc(cx, cy, r, a0, a1, steps, rx) {
    const pts = [];
    rx = rx || r;
    for (let i = 0; i <= steps; i++) {
      const a = (a0 + (a1 - a0) * i / steps) * D2R;
      pts.push([cx + rx * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return pts;
  }
  function fn(f, t0, t1, steps) {
    const pts = [];
    for (let i = 0; i <= steps; i++) pts.push(f(t0 + (t1 - t0) * i / steps));
    return pts;
  }

  // Chaikin smoothing for hand-traced point lists.
  function smooth(pts, iters) {
    for (let k = 0; k < (iters || 2); k++) {
      const o = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        o.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
      }
      o.push(pts[pts.length - 1]);
      pts = o;
    }
    return pts;
  }

  // id -> { kind, name, stroke: [[x,y],...] (shown on balloons + main template),
  //         alt: [stroke, ...] (extra templates: traced handwriting / variants) }
  // Coordinates in any scale; everything is normalised before use.
  const RUNES = {
    rune_01: { kind: 'normal', name: 'V', stroke: [[0, 0], [0.5, 1], [1, 0]] },
    rune_02: { kind: 'normal', name: 'Λ', stroke: [[0, 1], [0.5, 0], [1, 1]] },
    rune_03: { kind: 'normal', name: '—', stroke: [[0, 0.5], [1, 0.5]] },
    rune_04: { kind: 'normal', name: '|', stroke: [[0.5, 0], [0.5, 1]] },
    // two arms crossing above a loop at the bottom (traced from Basic Runes.png)
    rune_05: { kind: 'normal', name: 'γ', stroke: smooth([[75, 182], [92, 188], [106, 198], [118, 213], [126, 232], [128, 250], [127, 262], [112, 259], [98, 248], [95, 232], [102, 212], [116, 195], [132, 176]]) },
    // O with a small opening at the top
    rune_06: { kind: 'normal', name: 'O', stroke: arc(0.5, 0.5, 0.5, -68, 248, 40) },
    rune_07: { kind: 'normal', name: 'Z', stroke: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    rune_08: { kind: 'normal', name: 'ε', stroke: arc(0.5, 0.26, 0.26, -50, -270, 14, 0.45).concat(arc(0.5, 0.74, 0.26, -90, -310, 14, 0.45)) },
    rune_09: { kind: 'normal', name: 'S', stroke: arc(0.5, 0.25, 0.25, -10, -270, 14, 0.4).concat(arc(0.5, 0.75, 0.25, -90, 170, 14, 0.4)) },
    // purple runes traced from Purple Runes.png
    rune_11: { kind: 'purple', name: 'ʄ', stroke: smooth([[142, 43], [165, 43], [178, 38], [189, 27], [187, 16], [178, 14], [171, 24], [176, 40], [180, 60], [182, 85], [183, 110], [182, 130], [177, 136], [167, 128], [162, 112], [168, 99], [185, 89], [205, 80], [227, 73]]) },
    rune_12: { kind: 'purple', name: 'ɰ', stroke: smooth([[72, 240], [80, 270], [92, 298], [105, 282], [130, 245], [145, 270], [158, 288], [170, 280], [195, 235], [205, 260], [220, 292], [245, 250], [275, 203]], 1) },
    rune_13: { kind: 'purple', name: 'ꝗ', stroke: smooth([[117, 445], [130, 430], [143, 410], [148, 380], [147, 350], [138, 335], [125, 340], [112, 360], [125, 370], [150, 378], [180, 383], [208, 380], [230, 365], [238, 345], [232, 333], [212, 333], [192, 347], [180, 370], [178, 400], [179, 430], [180, 458]]) },
    spell_slow: { kind: 'spell', name: '螺旋', stroke: fn(t => {
      const r = 0.5 * (1 - t / (Math.PI * 4.6));
      return [0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)];
    }, 0, Math.PI * 4.2, 60) },
    spell_bolt: { kind: 'spell', name: '閃電', stroke: [[232, 30], [188, 90], [267, 92], [208, 157]] },
    spell_fire: { kind: 'spell', name: '愛心', stroke: fn(t => {
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return [0.5 + x / 34, 0.45 - y / 34];
    }, 0, Math.PI * 2, 48) },
    spell_back: { kind: 'spell', name: 'Ω', stroke: [[200, 368], [245, 367]].concat(smooth([[245, 367], [230, 350], [218, 330], [220, 310], [240, 303], [265, 302], [285, 304], [292, 325], [290, 355], [283, 370]])).concat([[283, 370], [325, 378]]) },
  };


  const ALT = {
    rune_01: [[[30, 40], [32, 75], [40, 100], [55, 85], [70, 65], [90, 40]]],
    rune_02: [[[130, 100], [140, 70], [155, 32], [165, 60], [175, 85], [177, 105]]],
    rune_03: [[[223, 67], [260, 66], [289, 65]]],
    rune_04: [[[333, 32], [333, 70], [330, 95], [328, 120]]],
    rune_06: [arc(0.5, 0.5, 0.5, -60, 240, 40), arc(0.5, 0.5, 0.5, -82, 262, 40, 0.42)],
    rune_07: [
      [[77, 305], [127, 302], [120, 312], [85, 345], [52, 376], [95, 375], [135, 374]],
      [[0.15, 0], [1, 0], [0, 1], [0.85, 1]],
      [[0, 0], [0.6, 0], [0, 1], [0.6, 1]],
      [[0, 0], [1, 0], [0, 0.6], [1, 0.6]],
      [[0, 0], [0.9, 0.05], [0.1, 0.95], [1, 1]],
      smooth([[0, 0], [0.8, 0], [1, 0.05], [0.1, 0.9], [0, 1], [1, 1]]),
    ],
    rune_08: [smooth([[285, 307], [265, 288], [240, 295], [238, 325], [262, 340]]).concat(smooth([[262, 340], [250, 355], [255, 385], [285, 392], [303, 375]]))],
    rune_09: [smooth([[117, 407], [72, 403], [68, 425], [110, 435], [117, 465], [85, 468], [65, 455]])],
    spell_bolt: [[[0.75, 0], [0.1, 0.55], [0.9, 0.45], [0.25, 1]], [[0.7, 0], [0.15, 0.5], [0.85, 0.5], [0.3, 1]]],
    spell_back: [[[0, 1], [0.32, 1], [0.17, 0.7]].concat(arc(0.5, 0.48, 0.36, 145, 395, 20)).concat([[0.68, 1], [1, 1]])],
  };
  for (const id in ALT) RUNES[id].alt = ALT[id];

  // Shape rules checked on the drawn stroke, on top of the $P match.
  //   line: must be (true) / must not be (default) a straight line
  //   corners: [min, max] number of sharp turns
  //   closed: start and end must be near each other (true) or far apart (false)
  const RULES = {
    rune_01: { corners: [1, 2] },
    rune_02: { corners: [1, 2] },
    rune_03: { line: true },
    rune_04: { line: true },
    rune_06: { corners: [0, 1], closed: true },
    rune_07: { corners: [2, 3] },
    rune_08: { corners: [1, 3], closed: false },
    rune_12: { corners: [3, 7] },
    spell_bolt: { corners: [2, 3] },
    spell_back: { corners: [2, 5] },
  };

  const NORMAL = Object.keys(RUNES).filter(k => RUNES[k].kind === 'normal');
  const PURPLE = Object.keys(RUNES).filter(k => RUNES[k].kind === 'purple');

  // ---------- $P recognizer ----------
  const N = 40;
  function pathLength(pts) {
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return d;
  }
  function resample(pts, n) {
    const I = pathLength(pts) / (n - 1);
    const src = pts.map(p => [p[0], p[1]]);
    const out = [[src[0][0], src[0][1]]];
    let D = 0;
    for (let i = 1; i < src.length; i++) {
      const d = Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]);
      if (D + d >= I && d > 0) {
        const t = (I - D) / d;
        const q = [src[i - 1][0] + t * (src[i][0] - src[i - 1][0]), src[i - 1][1] + t * (src[i][1] - src[i - 1][1])];
        out.push(q);
        src.splice(i, 0, q);
        D = 0;
      } else D += d;
    }
    while (out.length < n) out.push(src[src.length - 1].slice());
    return out.slice(0, n);
  }
  function normalize(pts) {
    let pts2 = resample(pts, N);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts2) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }
    const size = Math.max(maxX - minX, maxY - minY) || 1;
    pts2 = pts2.map(p => [(p[0] - minX) / size, (p[1] - minY) / size]);
    let cx = 0, cy = 0;
    for (const p of pts2) { cx += p[0]; cy += p[1]; }
    cx /= N; cy /= N;
    return pts2.map(p => [p[0] - cx, p[1] - cy]);
  }
  function cloudDistance(a, b, start) {
    const matched = new Array(N).fill(false);
    let sum = 0, i = start;
    do {
      let min = Infinity, idx = -1;
      for (let j = 0; j < N; j++) {
        if (matched[j]) continue;
        const d = (a[i][0] - b[j][0]) ** 2 + (a[i][1] - b[j][1]) ** 2;
        if (d < min) { min = d; idx = j; }
      }
      matched[idx] = true;
      const w = 1 - ((i - start + N) % N) / N;
      sum += w * Math.sqrt(min);
      i = (i + 1) % N;
    } while (i !== start);
    return sum;
  }
  function greedyMatch(a, b) {
    const step = Math.floor(Math.pow(N, 0.5));
    let min = Infinity;
    for (let i = 0; i < N; i += step) {
      min = Math.min(min, cloudDistance(a, b, i), cloudDistance(b, a, i));
    }
    return min;
  }

  // ---------- shape features ----------
  const FN = 64, FK = 4, CORNER_DEG = 70;
  function features(points) {
    let pts = resample(points, FN);
    // light smoothing so finger jitter does not count as sharp turns
    for (let k = 0; k < 2; k++) {
      pts = pts.map((p, i) => (i === 0 || i === FN - 1) ? p
        : [0.25 * pts[i - 1][0] + 0.5 * p[0] + 0.25 * pts[i + 1][0], 0.25 * pts[i - 1][1] + 0.5 * p[1] + 0.25 * pts[i + 1][1]]);
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }
    const size = Math.max(maxX - minX, maxY - minY) || 1;
    const a = pts[0], b = pts[FN - 1];
    const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // straightness: largest distance from the start-end line, relative to its length
    let dev = 0;
    for (const p of pts) {
      const d = chord ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / chord : size;
      dev = Math.max(dev, d);
    }
    // sharp turns: turning angle measured over a window, local maxima above CORNER_DEG
    const ang = new Array(FN).fill(0);
    for (let i = FK; i < FN - FK; i++) {
      const v1x = pts[i][0] - pts[i - FK][0], v1y = pts[i][1] - pts[i - FK][1];
      const v2x = pts[i + FK][0] - pts[i][0], v2y = pts[i + FK][1] - pts[i][1];
      const l = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
      ang[i] = l ? Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / l))) * 180 / Math.PI : 0;
    }
    let corners = 0;
    for (let i = FK; i < FN - FK; i++) {
      if (ang[i] < CORNER_DEG) continue;
      let isMax = true;
      for (let j = i - FK; j <= i + FK; j++) {
        if (j === i || j < 0 || j >= FN) continue;
        if (ang[j] > ang[i] || (ang[j] === ang[i] && j < i)) { isMax = false; break; }
      }
      if (isMax) corners++;
    }
    return { line: chord > 0 && dev / chord < 0.17, corners, gap: chord / size };
  }
  function passesRules(id, f) {
    const r = RULES[id] || {};
    if (!!r.line !== f.line) return false;
    if (r.corners && (f.corners < r.corners[0] || f.corners > r.corners[1])) return false;
    if (r.closed === true && f.gap > 0.55) return false;
    if (r.closed === false && f.gap < 0.45) return false;
    return true;
  }

  const TEMPLATES = {};
  for (const id in RUNES) TEMPLATES[id] = [RUNES[id].stroke].concat(RUNES[id].alt || []).map(normalize);

  // Distance -> 0..1 similarity.
  function toScore(d) { return Math.max(0, 1 - d / 7); }

  // Recognise `points` against only the candidate rune ids.
  function recognize(points, candidates) {
    if (!points || points.length < 3 || !candidates.length) return null;
    const p = normalize(points);
    const f = features(points);
    let best = null, second = null;
    for (const id of candidates) {
      const t = TEMPLATES[id];
      if (!t || !passesRules(id, f)) continue;
      let s = 0;
      for (const v of t) s = Math.max(s, toScore(greedyMatch(p, v)));
      if (!best || s > best.score) { second = best; best = { id, score: s }; }
      else if (!second || s > second.score) second = { id, score: s };
    }
    return best;
  }

  root.Runes = { RUNES, NORMAL, PURPLE, recognize, normalize, features, passesRules, RULES, THRESHOLD: 0.6 };
})(typeof window !== 'undefined' ? window : globalThis);
