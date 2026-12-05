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

  // id -> { kind, name, stroke: [[x,y],...] }
  const RUNES = {
    rune_01: { kind: 'normal', name: 'V', stroke: [[0, 0], [0.5, 1], [1, 0]] },
    rune_02: { kind: 'normal', name: 'Λ', stroke: [[0, 1], [0.5, 0], [1, 1]] },
    rune_03: { kind: 'normal', name: '—', stroke: [[0, 0.5], [1, 0.5]] },
    rune_04: { kind: 'normal', name: '|', stroke: [[0.5, 0], [0.5, 1]] },
    rune_05: { kind: 'normal', name: 'δ', stroke: [[0.2, 0], [0.72, 0.5]].concat(arc(0.5, 0.72, 0.28, -50, -410, 24)) },
    rune_06: { kind: 'normal', name: 'U', stroke: [[0, 0], [0, 0.5]].concat(arc(0.5, 0.5, 0.5, 180, 0, 16)).concat([[1, 0]]) },
    rune_07: { kind: 'normal', name: 'Z', stroke: [[0, 0], [1, 0], [0, 1], [1, 1]] },
    rune_08: { kind: 'normal', name: 'ε', stroke: arc(0.5, 0.26, 0.26, -50, -270, 14, 0.45).concat(arc(0.5, 0.74, 0.26, -90, -310, 14, 0.45)) },
    rune_09: { kind: 'normal', name: 'S', stroke: arc(0.5, 0.25, 0.25, -10, -270, 14, 0.4).concat(arc(0.5, 0.75, 0.25, -90, 170, 14, 0.4)) },
    rune_10: { kind: 'normal', name: '▽', stroke: [[0, 0], [1, 0], [0.5, 0.9], [0, 0]] },
    rune_11: { kind: 'purple', name: 'W', stroke: [[0, 0], [0.22, 1], [0.5, 0.3], [0.78, 1], [1, 0]] },
    rune_12: { kind: 'purple', name: '9', stroke: arc(0.32, 0.3, 0.28, 0, -360, 24).concat([[0.6, 1]]) },
    rune_13: { kind: 'purple', name: '∞', stroke: fn(t => {
      const s = Math.sin(t), c = Math.cos(t), d = 1 + s * s;
      return [0.5 + 0.5 * c / d, 0.5 + 0.55 * s * c / d];
    }, 0, Math.PI * 2, 40) },
    spell_slow: { kind: 'spell', name: '螺旋', stroke: fn(t => {
      const r = 0.5 * (1 - t / (Math.PI * 4.6));
      return [0.5 + r * Math.cos(t), 0.5 + r * Math.sin(t)];
    }, 0, Math.PI * 4.2, 60) },
    spell_bolt: { kind: 'spell', name: '閃電', stroke: [[0.75, 0], [0.1, 0.55], [0.9, 0.45], [0.25, 1]] },
    spell_fire: { kind: 'spell', name: '愛心', stroke: fn(t => {
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return [0.5 + x / 34, 0.45 - y / 34];
    }, 0, Math.PI * 2, 48) },
    spell_back: { kind: 'spell', name: 'Ω', stroke: [[0, 1], [0.32, 1], [0.17, 0.7]].concat(arc(0.5, 0.48, 0.36, 145, 395, 20)).concat([[0.68, 1], [1, 1]]) },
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

  const TEMPLATES = {};
  for (const id in RUNES) TEMPLATES[id] = normalize(RUNES[id].stroke);

  // Distance -> 0..1 similarity.
  function toScore(d) { return Math.max(0, 1 - d / 7); }

  // Recognise `points` against only the candidate rune ids.
  function recognize(points, candidates) {
    if (!points || points.length < 3 || !candidates.length) return null;
    const p = normalize(points);
    let best = null, second = null;
    for (const id of candidates) {
      const t = TEMPLATES[id];
      if (!t) continue;
      const s = toScore(greedyMatch(p, t));
      if (!best || s > best.score) { second = best; best = { id, score: s }; }
      else if (!second || s > second.score) second = { id, score: s };
    }
    return best;
  }

  root.Runes = { RUNES, NORMAL, PURPLE, recognize, normalize, THRESHOLD: 0.6 };
})(typeof window !== 'undefined' ? window : globalThis);
