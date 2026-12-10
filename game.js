/* Стрелки 3D — головоломка со стрелками-змейками на кубе. Без библиотек, работает офлайн. */
'use strict';
(function () {

/* ================= Геометрия куба ================= */
const TOTAL = 120, LIVES = 3;
// направления в плоскости грани: 0 = +u, 1 = +v, 2 = −u, 3 = −v
const DI = [1, 0, -1, 0], DJ = [0, 1, 0, -1];
const FACES = [
  { n: [0, 0, 1],  u: [1, 0, 0],  v: [0, 1, 0] },
  { n: [1, 0, 0],  u: [0, 0, -1], v: [0, 1, 0] },
  { n: [0, 1, 0],  u: [1, 0, 0],  v: [0, 0, -1] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1],  v: [0, 1, 0] },
  { n: [0, -1, 0], u: [1, 0, 0],  v: [0, 0, 1] },
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dirVec = (f, d) => { const F = FACES[f]; return [F.u[0] * DI[d] + F.v[0] * DJ[d], F.u[1] * DI[d] + F.v[1] * DJ[d], F.u[2] * DI[d] + F.v[2] * DJ[d]]; };

// Размер сетки грани: уже с 1-го уровня поле плотное
function gridOf(L) { return Math.min(17, 10 + Math.floor((L - 1) / 15)); }

const geoCache = {};
function geometry(G) {
  if (geoCache[G]) return geoCache[G];
  const C = G * G, total = 6 * C, c = 2 / G;
  const nb = new Int32Array(total * 4), nd = new Int8Array(total * 4), center = new Float32Array(total * 3);
  for (let f = 0; f < 6; f++) {
    const { n, u, v } = FACES[f];
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const idx = f * C + j * G + i, a = -1 + (i + 0.5) * c, b = -1 + (j + 0.5) * c;
      const p = [n[0] + u[0] * a + v[0] * b, n[1] + u[1] * a + v[1] * b, n[2] + u[2] * a + v[2] * b];
      center.set(p, idx * 3);
      for (let d = 0; d < 4; d++) {
        const i2 = i + DI[d], j2 = j + DJ[d];
        if (i2 >= 0 && j2 >= 0 && i2 < G && j2 < G) { nb[idx * 4 + d] = f * C + j2 * G + i2; nd[idx * 4 + d] = d; continue; }
        // переход через ребро на соседнюю грань
        const w = dirVec(f, d);
        const f2 = FACES.findIndex(F => dot(F.n, w) > 0.5), F2 = FACES[f2];
        const q = [p[0] + w[0] * c / 2 - n[0] * c / 2, p[1] + w[1] * c / 2 - n[1] * c / 2, p[2] + w[2] * c / 2 - n[2] * c / 2];
        const ii = Math.round((dot(q, F2.u) + 1) / c - 0.5), jj = Math.round((dot(q, F2.v) + 1) / c - 0.5);
        nb[idx * 4 + d] = f2 * C + jj * G + ii;
        const back = [-n[0], -n[1], -n[2]];
        for (let d2 = 0; d2 < 4; d2++) if (dot(dirVec(f2, d2), back) > 0.5) nd[idx * 4 + d] = d2;
      }
    }
  }
  return (geoCache[G] = { G, C, total, c, nb, nd, center });
}
// клетки от головы по прямой до края грани
function rayCells(geo, idx, d) {
  const { G, C } = geo, f = (idx / C) | 0, k = idx % C;
  let i = k % G + DI[d], j = ((k / G) | 0) + DJ[d];
  const out = [];
  while (i >= 0 && j >= 0 && i < G && j < G) { out.push(f * C + j * G + i); i += DI[d]; j += DJ[d]; }
  return out;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/*
 * Генерация «в обратную сторону».
 * Стрелка-змейка уезжает вперёд по направлению головы, тело ползёт следом,
 * поэтому ей нужен свободный путь от головы до края грани.
 * Змейки ставятся по одной: голова — только туда, где этот путь сейчас свободен.
 * Тогда, убирая змейки в обратном порядке, каждая уедет: всё, что стоит на её
 * пути, поставлено позже и уже убрано. Уровень всегда решаем, а правильный ход
 * только освобождает клетки, поэтому в тупик зайти нельзя.
 */
function genLevel(L) {
  const G = gridOf(L), geo = geometry(G), { total, nb, nd } = geo;
  const g = (L - 1) / (TOTAL - 1);
  const R = mulberry32(Math.imul(L, 2654435761) ^ 0xA11CE5);
  const occ = new Int32Array(total).fill(-1);
  const mark = new Int32Array(total);
  let stamp = 0;
  const snakes = [];
  const order = Array.from({ length: total }, (_, k) => k);
  for (let k = total - 1; k > 0; k--) { const r = Math.floor(R() * (k + 1)); const t = order[k]; order[k] = order[r]; order[r] = t; }

  const bias = 0.8 + 1.6 * g;                    // тяга к длинным путям головы = больше зависимостей
  const passes = [
    { min: 3, max: Math.round(7 + 7 * g), straight: 0.55 },
    { min: 2, max: 6, straight: 0.4 },
    { min: 2, max: 3, straight: 0.3 },
  ];
  for (const ps of passes) {
    for (const h of order) {
      if (occ[h] >= 0) continue;
      const opts = [], w = [];
      let sum = 0;
      for (let d = 0; d < 4; d++) {
        const back = nb[h * 4 + ((d + 2) & 3)];
        if (occ[back] >= 0) continue;
        const ray = rayCells(geo, h, d);
        if (ray.some(x => occ[x] >= 0)) continue;
        const wt = Math.pow(ray.length + 1, bias);
        opts.push([d, ray]); w.push(wt); sum += wt;
      }
      if (!opts.length) continue;
      let r = R() * sum, pick = opts[opts.length - 1];
      for (let q = 0; q < opts.length; q++) { r -= w[q]; if (r <= 0) { pick = opts[q]; break; } }
      const [d, ray] = pick;
      stamp++;
      for (const x of ray) mark[x] = stamp;
      const bd = (d + 2) & 3, back = nb[h * 4 + bd];
      const path = [h, back];
      mark[h] = mark[back] = stamp;
      let cur = back, dir = nd[h * 4 + bd];
      const target = ps.min + Math.floor(R() * (ps.max - ps.min + 1));
      while (path.length < target) {
        const cand = [];
        for (const dd of [dir, (dir + 1) & 3, (dir + 3) & 3]) {
          const nx = nb[cur * 4 + dd];
          if (occ[nx] < 0 && mark[nx] !== stamp) cand.push(dd);
        }
        if (!cand.length) break;
        const dd = cand[0] === dir && R() < ps.straight ? dir : cand[Math.floor(R() * cand.length)];
        const nx = nb[cur * 4 + dd];
        dir = nd[cur * 4 + dd];
        path.push(nx); mark[nx] = stamp; cur = nx;
      }
      if (path.length < ps.min) continue;
      path.reverse();                             // хвост → голова
      const id = snakes.length;
      for (const x of path) occ[x] = id;
      snakes.push({ cells: path, d, ray });
    }
  }
  let filled = 0; for (let k = 0; k < total; k++) if (occ[k] >= 0) filled++;
  return { L, G, geo, snakes, fill: filled / total };
}

/* для тестов: жадно убираем всё, что можно */
function isSolvable(lv) {
  const occ = new Int32Array(lv.geo.total).fill(-1);
  lv.snakes.forEach((s, id) => s.cells.forEach(x => { occ[x] = id; }));
  const alive = lv.snakes.map(() => true);
  let left = lv.snakes.length, moved = true;
  while (left && moved) {
    moved = false;
    lv.snakes.forEach((s, id) => {
      if (alive[id] && s.ray.every(x => occ[x] < 0)) { alive[id] = false; left--; moved = true; s.cells.forEach(x => { occ[x] = -1; }); }
    });
  }
  return left === 0;
}

if (typeof document === 'undefined') {
  if (typeof module !== 'undefined') module.exports = { genLevel, isSolvable, TOTAL, gridOf };
  return;
}

/* ================= Подготовка змеек к отрисовке ================= */
// Путь змейки: центры клеток (с точками на рёбрах при переходе), затем прямая от головы
// до края грани и дальше в воздух — по нему змейка уезжает.
function buildSnake(geo, s, id) {
  const { C, c, center } = geo;
  const pts = [], fs = [];
  const P = idx => [center[idx * 3], center[idx * 3 + 1], center[idx * 3 + 2]];
  for (let m = 0; m < s.cells.length; m++) {
    const a = s.cells[m], fa = (a / C) | 0;
    pts.push(P(a));
    if (m < s.cells.length - 1) {
      const b = s.cells[m + 1], fb = (b / C) | 0;
      if (fa !== fb) {
        const p = P(a), nB = FACES[fb].n;
        pts.push([p[0] + nB[0] * c / 2, p[1] + nB[1] * c / 2, p[2] + nB[2] * c / 2]); fs.push(fa);
        fs.push(fb);
      } else fs.push(fa);
    }
  }
  const head = s.cells[s.cells.length - 1], hf = (head / C) | 0, w = dirVec(hf, s.d), H = P(head);
  const headIdx = pts.length - 1;
  const k = s.ray.length + 0.5;
  pts.push([H[0] + w[0] * c * k, H[1] + w[1] * c * k, H[2] + w[2] * c * k]); fs.push(hf);
  const far = k + s.cells.length + 8;
  pts.push([H[0] + w[0] * c * far, H[1] + w[1] * c * far, H[2] + w[2] * c * far]); fs.push(hf);
  const n = pts.length, P3 = new Float32Array(n * 3), cum = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    P3.set(pts[q], q * 3);
    if (q) cum[q] = cum[q - 1] + Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1], pts[q][2] - pts[q - 1][2]);
  }
  return { id, cells: s.cells, ray: s.ray, d: s.d, hf, w, P: P3, F: Int8Array.from(fs), cum, n, len: cum[headIdx], total: cum[n - 1],
    alive: true, anim: null };
}

/* ================= Кватернионы ================= */
function qmul(a, b) {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}
function qaxis(x, y, z, ang) { const l = Math.hypot(x, y, z) || 1, s = Math.sin(ang / 2) / l; return [Math.cos(ang / 2), x * s, y * s, z * s]; }
function qnorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
function qrot(q, v) {
  const w = q[0], x = q[1], y = q[2], z = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (d < 0) { b = b.map(x => -x); d = -d; }
  if (d > 0.9995) return qnorm(a.map((x, i) => x + (b[i] - x) * t));
  const th = Math.acos(d), s = Math.sin(th), k1 = Math.sin((1 - t) * th) / s, k2 = Math.sin(t * th) / s;
  return a.map((x, i) => x * k1 + b[i] * k2);
}
const initQ = () => qmul(qaxis(1, 0, 0, 0.5), qaxis(0, 1, 0, -0.62));
const easeOut = p => 1 - Math.pow(1 - p, 3);

/* ================= Хранилище ================= */
const KEY = 'arrows3d.v2';
function defStore() { return { stars: {}, best: {}, cur: 1, settings: { theme: 'system', sound: true, vibro: true } }; }
function loadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.stars) { const d = defStore(); return { stars: s.stars, best: s.best || {}, cur: s.cur || 1, settings: Object.assign(d.settings, s.settings) }; }
  } catch (e) { /* нет данных */ }
  return defStore();
}
const store = loadStore();
function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* недоступно */ } }
function unlocked() { let m = 0; for (const k in store.stars) if (store.stars[k] > 0) m = Math.max(m, +k); return Math.min(TOTAL, m + 1); }

/* ================= Тема ================= */
const $ = s => document.querySelector(s);
const mq = matchMedia('(prefers-color-scheme: dark)');
let dark = false;
function applyTheme() {
  const t = store.settings.theme;
  dark = t === 'dark' || (t === 'system' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name="theme-color"]').setAttribute('content', dark ? '#111627' : '#c6d8f4');
  V.dirty = true;
}
if (mq.addEventListener) mq.addEventListener('change', applyTheme);

/* ================= Звук и вибрация ================= */
let ac = null;
function audio() {
  if (!store.settings.sound) return null;
  try { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) { return null; }
  return ac;
}
function tone(freq, dur, type, vol, slide, delay) {
  const a = audio(); if (!a) return;
  const t0 = a.currentTime + (delay || 0), o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
const sfx = {
  fly() { tone(380 + Math.random() * 120, 0.18, 'sine', 0.14, 1200); },
  err() { tone(160, 0.24, 'square', 0.06, 85); },
  click() { tone(700, 0.05, 'triangle', 0.06); },
  hint() { tone(880, 0.12, 'sine', 0.08); tone(1320, 0.18, 'sine', 0.06, 0, 0.08); },
  undo() { tone(900, 0.12, 'sine', 0.08, 450); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.12, 0, i * 0.11)); },
  lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.32, 'sine', 0.12, 0, i * 0.16)); },
};
function vib(p) { if (store.settings.vibro && navigator.vibrate) try { navigator.vibrate(p); } catch (e) { /* нет */ } }

/* ================= Вид и отрисовка ================= */
const canvas = $('#game-canvas'), ctx = canvas.getContext('2d');
const V = { w: 1, h: 1, dpr: 1, q: initQ(), zoom: 1.08, omega: [0, 0, 0], anim: null, dirty: true, F: 1, cx: 0, cy: 0, m: new Float32Array(9), vis: [] };
const CAM = 7;

function resize() {
  const r = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (r.width < 2 || r.height < 2) return;
  if (V.w !== r.width || V.h !== r.height || V.dpr !== dpr) {
    V.w = r.width; V.h = r.height; V.dpr = dpr;
    canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); V.dirty = true;
  }
}
function setupFrame() {
  const [w, x, y, z] = V.q, m = V.m;
  m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - w * z); m[2] = 2 * (x * z + w * y);
  m[3] = 2 * (x * y + w * z); m[4] = 1 - 2 * (x * x + z * z); m[5] = 2 * (y * z - w * x);
  m[6] = 2 * (x * z - w * y); m[7] = 2 * (y * z + w * x); m[8] = 1 - 2 * (x * x + y * y);
  V.F = 2.0 * Math.min(V.w, V.h * 0.78) * V.zoom;
  V.cx = V.w / 2; V.cy = V.h / 2;
  for (let f = 0; f < 6; f++) { const n = FACES[f].n; V.vis[f] = CAM * (m[6] * n[0] + m[7] * n[1] + m[8] * n[2]) - 1 > 0.01; }
}
let PX = 0, PY = 0;
function proj(x, y, z) {
  const m = V.m, rx = m[0] * x + m[1] * y + m[2] * z, ry = m[3] * x + m[4] * y + m[5] * z, rz = m[6] * x + m[7] * y + m[8] * z;
  const s = V.F / (CAM - rz); PX = V.cx + rx * s; PY = V.cy - ry * s;
}

// Рисует часть пути змейки [s0, s1] — только отрезки с нужной видимостью грани (pass: 0 — задние, 1 — передние)
function traceBody(S, s0, s1, pass) {
  const P = S.P, cum = S.cum;
  let pen = false;
  for (let k = 0; k < S.n - 1; k++) {
    const a = cum[k], b = cum[k + 1];
    if (b <= s0) continue;
    if (a >= s1) break;
    if ((V.vis[S.F[k]] ? 1 : 0) !== pass || b === a) { pen = false; continue; }
    const t0 = s0 > a ? (s0 - a) / (b - a) : 0, t1 = s1 < b ? (s1 - a) / (b - a) : 1;
    const i = k * 3, j = i + 3;
    if (!pen || t0 > 0) {
      proj(P[i] + (P[j] - P[i]) * t0, P[i + 1] + (P[j + 1] - P[i + 1]) * t0, P[i + 2] + (P[j + 2] - P[i + 2]) * t0);
      ctx.moveTo(PX, PY);
    }
    proj(P[i] + (P[j] - P[i]) * t1, P[i + 1] + (P[j + 1] - P[i + 1]) * t1, P[i + 2] + (P[j + 2] - P[i + 2]) * t1);
    ctx.lineTo(PX, PY);
    pen = true;
  }
}
// Наконечник стрелки в точке s1
function traceHead(S, s1, pass, c) {
  const P = S.P, cum = S.cum;
  let k = 0;
  while (k < S.n - 2 && cum[k + 1] < s1) k++;
  const f = S.F[k];
  if ((V.vis[f] ? 1 : 0) !== pass) return;
  const a = cum[k], b = cum[k + 1], t = b > a ? (s1 - a) / (b - a) : 1, i = k * 3, j = i + 3;
  const L = (b - a) || 1;
  const tx = (P[j] - P[i]) / L, ty = (P[j + 1] - P[i + 1]) / L, tz = (P[j + 2] - P[i + 2]) / L;
  const ex = P[i] + (P[j] - P[i]) * t, ey = P[i + 1] + (P[j + 1] - P[i + 1]) * t, ez = P[i + 2] + (P[j + 2] - P[i + 2]) * t;
  const n = FACES[f].n, px = n[1] * tz - n[2] * ty, py = n[2] * tx - n[0] * tz, pz = n[0] * ty - n[1] * tx;
  const fw = 0.44 * c, bk = 0.06 * c, wd = 0.3 * c;
  proj(ex + tx * fw, ey + ty * fw, ez + tz * fw); ctx.moveTo(PX, PY);
  proj(ex - tx * bk + px * wd, ey - ty * bk + py * wd, ez - tz * bk + pz * wd); ctx.lineTo(PX, PY);
  proj(ex - tx * bk - px * wd, ey - ty * bk - py * wd, ez - tz * bk - pz * wd); ctx.lineTo(PX, PY);
  ctx.closePath();
}
// смещение змейки вдоль пути (полёт / удар) и её стиль
function animState(S, now) {
  const A = S.anim; if (!A) return null;
  const t = (now - A.t0) / 1000;
  if (A.type === 'fly') {
    const c = G.geo.c;
    const s = c * (t * 14 + t * t * 70);
    return { s, alpha: Math.max(0, Math.min(1, (S.total - S.len - s) / (c * 6))), color: null, done: s >= S.total - S.len };
  }
  if (A.type === 'bump') {
    const p = Math.min(1, t / 0.42);
    return { s: A.dist * Math.sin(Math.PI * p), alpha: 1, color: 'err', done: t > 1.4 };
  }
  if (A.type === 'pop') { return { s: 0, alpha: Math.min(1, t / 0.25), color: 'pop', done: t > 0.25 }; }
  return null;
}

function draw(now) {
  setupFrame();
  ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  ctx.clearRect(0, 0, V.w, V.h);
  const geo = G.geo, c = geo.c, cellPx = V.F / (CAM - 1) * c;
  const lw = Math.max(1.4, cellPx * 0.15);
  const ink = dark ? '#e9eefb' : '#121417';
  const ghost = dark ? 'rgba(200,215,255,0.16)' : 'rgba(110,135,190,0.32)';
  const red = '#ec3b3b', blue = '#2f74f5';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const hintId = G.hint ? G.hint.id : -1;
  const specials = [];

  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1) drawFaces();
    // обычные змейки одним путём
    ctx.beginPath();
    for (const S of G.snakes) {
      if (!S.alive && !S.anim) continue;
      if (S.anim || S.id === hintId) { if (pass === 0) specials.push(S); continue; }
      traceBody(S, 0, S.len, pass);
    }
    ctx.strokeStyle = pass ? ink : ghost; ctx.lineWidth = lw; ctx.stroke();
    ctx.beginPath();
    for (const S of G.snakes) {
      if (!S.alive || S.anim || S.id === hintId) continue;
      traceHead(S, S.len, pass, c);
    }
    ctx.fillStyle = pass ? ink : ghost; ctx.fill();
    // особые: подсказка, ошибка, полёт, возврат
    for (const S of specials) {
      const st = S.anim ? animState(S, now) : { s: 0, alpha: 1, color: null };
      if (!st) continue;
      let col = ink, w = lw;
      if (st.color === 'err') col = red;
      if (S.id === hintId) { col = blue; w = lw * (1.5 + 0.3 * Math.sin(now / 130)); }
      ctx.globalAlpha = st.alpha * (pass ? 1 : 0.35);
      ctx.beginPath(); traceBody(S, st.s, st.s + S.len, pass);
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
      ctx.beginPath(); traceHead(S, st.s + S.len, pass, c * (S.id === hintId ? 1.25 : 1));
      ctx.fillStyle = col; ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}
function drawFaces() {
  for (let f = 0; f < 6; f++) {
    if (!V.vis[f]) continue;
    const { n, u, v } = FACES[f];
    const nz = V.m[6] * n[0] + V.m[7] * n[1] + V.m[8] * n[2];
    ctx.beginPath();
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => {
      proj(n[0] + u[0] * a + v[0] * b, n[1] + u[1] * a + v[1] * b, n[2] + u[2] * a + v[2] * b);
      if (k) ctx.lineTo(PX, PY); else ctx.moveTo(PX, PY);
    });
    ctx.closePath();
    ctx.fillStyle = dark ? `rgba(34,42,66,${0.72 + 0.1 * nz})` : `rgba(255,255,255,${0.62 + 0.25 * nz})`;
    ctx.fill();
    ctx.strokeStyle = dark ? 'rgba(160,180,230,0.25)' : 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 1.5; ctx.stroke();
  }
}

// ближайшая к пальцу змейка на видимых гранях
function pick(x, y) {
  setupFrame();
  const c = G.geo.c, cellPx = V.F / (CAM - 1) * c;
  const lim = Math.max(16, cellPx * 0.75);
  let best = null, bd = lim * lim;
  for (const S of G.snakes) {
    if (!S.alive || (S.anim && S.anim.type !== 'bump' && S.anim.type !== 'pop')) continue;
    let px = 0, py = 0, has = false;
    for (let k = 0; k < S.n; k++) {
      if (S.cum[k] > S.len + 1e-6) break;
      const vis = (k < S.n - 1 && V.vis[S.F[k]]) || (k > 0 && V.vis[S.F[k - 1]]);
      proj(S.P[k * 3], S.P[k * 3 + 1], S.P[k * 3 + 2]);
      if (has && vis && V.vis[S.F[k - 1]]) {
        const dx = PX - px, dy = PY - py, l2 = dx * dx + dy * dy;
        let t = l2 ? ((x - px) * dx + (y - py) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
        const ex = px + dx * t - x, ey = py + dy * t - y, d2 = ex * ex + ey * ey;
        if (d2 < bd) { bd = d2; best = S; }
      }
      px = PX; py = PY; has = true;
    }
    // наконечник
    if (V.vis[S.hf]) {
      const hp = S.P, hk = (S.n - 3) * 3, c4 = 0.3 * c;
      proj(hp[hk] + S.w[0] * c4, hp[hk + 1] + S.w[1] * c4, hp[hk + 2] + S.w[2] * c4);
      const d2 = (PX - x) ** 2 + (PY - y) ** 2;
      if (d2 < bd) { bd = d2; best = S; }
    }
  }
  return best;
}

/* ================= Состояние игры ================= */
const G = { level: 1, geo: null, snakes: [], occ: null, lives: LIVES, left: 0, history: [], hint: null, over: false, elapsed: 0, hints: 0 };

function startLevel(L) {
  const lv = genLevel(L);
  G.level = L; G.geo = lv.geo;
  G.snakes = lv.snakes.map((s, id) => buildSnake(lv.geo, s, id));
  G.occ = new Int32Array(lv.geo.total).fill(-1);
  for (const S of G.snakes) for (const x of S.cells) G.occ[x] = S.id;
  Object.assign(G, { lives: LIVES, left: G.snakes.length, history: [], hint: null, over: false, elapsed: 0, hints: 0 });
  store.cur = L; save();
  V.q = initQ(); V.omega = [0, 0, 0]; V.anim = null; V.zoom = 1.18; V.dirty = true;
  $('#tip').style.opacity = L <= 2 ? 1 : 0;
  updateHud();
}

const STAR = on => `<svg class="${on ? '' : 'off'}" viewBox="0 0 48 48" fill="${on ? 'var(--star)' : 'var(--star-off)'}"><use href="#star"/></svg>`;
function updateHud() {
  $('#lvl-btn').textContent = `УРОВЕНЬ ${G.level}`;
  $('#stars').innerHTML = [0, 1, 2].map(k => STAR(k < G.lives)).join('');
  $('#left').textContent = G.left;
  $('#btn-undo').disabled = !G.history.length || G.over;
}

function tap(S, now) {
  if (G.over || !S) return;
  $('#tip').style.opacity = 0;
  let free = 0, blocked = false;
  for (const x of S.ray) { if (G.occ[x] >= 0) { blocked = true; break; } free++; }
  if (!blocked) {
    S.alive = false; S.anim = { type: 'fly', t0: now };
    for (const x of S.cells) G.occ[x] = -1;
    G.left--; G.history.push(S.id);
    if (G.hint && G.hint.id === S.id) G.hint = null;
    sfx.fly(); vib(12);
    if (G.left === 0) win();
  } else {
    G.lives--;
    S.anim = { type: 'bump', t0: now, dist: Math.max(0.12, free + 0.08) * G.geo.c };
    sfx.err(); vib([60, 40, 60]);
    const el = $('#stars'); el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
    if (G.lives <= 0) lose();
  }
  updateHud(); V.dirty = true;
}

function undo() {
  if (G.over || !G.history.length) return;
  const S = G.snakes[G.history.pop()];
  S.alive = true; S.anim = { type: 'pop', t0: performance.now() };
  for (const x of S.cells) G.occ[x] = S.id;
  G.left++; sfx.undo(); vib(8); updateHud(); V.dirty = true;
}

function hint() {
  if (G.over) return;
  let best = null, bz = -9;
  for (const S of G.snakes) {
    if (!S.alive || !S.ray.every(x => G.occ[x] < 0)) continue;
    const z = qrot(V.q, FACES[S.hf].n)[2];
    if (z > bz + 1e-6) { bz = z; best = S; }
  }
  if (!best) return;
  const now = performance.now();
  G.hint = { id: best.id, t0: now }; G.hints++;
  sfx.hint(); vib(10);
  if (bz < 0.6) rotateToFace(best.hf, now, 0.85);
  V.dirty = true;
}
function rotateToFace(f, now, k) {
  const n = qrot(V.q, FACES[f].n);
  let ax = [n[1], -n[0], 0];
  if (Math.hypot(ax[0], ax[1]) < 1e-4) ax = [0, 1, 0];
  const ang = Math.acos(Math.max(-1, Math.min(1, n[2]))) * k;
  V.omega = [0, 0, 0];
  V.anim = { from: V.q, to: qnorm(qmul(qaxis(ax[0], ax[1], ax[2], ang), V.q)), t0: now, dur: 550 };
}
function resetView() {
  V.omega = [0, 0, 0];
  V.anim = { from: V.q, to: initQ(), t0: performance.now(), dur: 450 };
  V.zoom = 1.18; V.dirty = true;
}

const fmt = s => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function win() {
  G.over = true; G.hint = null;
  const L = G.level, st = Math.max(1, G.lives), t = Math.round(G.elapsed);
  const prevBest = store.best[L];
  if (st > (store.stars[L] || 0)) store.stars[L] = st;
  const record = !prevBest || t < prevBest;
  if (record) store.best[L] = t;
  if (L < TOTAL) store.cur = L + 1;
  save();
  setTimeout(() => {
    if (G.level !== L) return;
    sfx.win(); vib([30, 50, 30, 50, 80]);
    const last = L >= TOTAL, btns = [];
    if (!last) btns.push({ text: 'Дальше', cls: 'primary', act: () => { hideModal(); startLevel(L + 1); } });
    btns.push({ text: 'Сыграть ещё раз', act: () => { hideModal(); startLevel(L); } });
    showModal({
      title: last ? 'Все уровни пройдены!' : 'Уровень пройден!',
      html: `<div class="bigstars">${[1, 2, 3].map(k => STAR(k <= st)).join('')}</div>Время ${fmt(t)}${record ? ' — рекорд!' : ` · лучшее ${fmt(prevBest)}`}`,
      buttons: btns, sticky: true,
    });
  }, 900);
}
function lose() {
  G.over = true; G.hint = null;
  const L = G.level;
  setTimeout(() => {
    if (G.level !== L) return;
    sfx.lose(); vib(200);
    showModal({
      title: 'Звёзды закончились',
      html: `Осталось стрелок: ${G.left}.<br>Попробуй ещё раз — уровень тот же.`,
      buttons: [
        { text: 'Начать заново', cls: 'primary', act: () => { hideModal(); startLevel(L); } },
        { text: 'Выбрать уровень', act: () => { hideModal(); openLevels(); } },
      ], sticky: true,
    });
  }, 700);
}

/* ================= Карточки ================= */
let modalState = null;
function showModal({ title, html, buttons, sticky, custom }) {
  const card = $('#modal-card');
  card.innerHTML = `<h3>${title}</h3><div class="body"></div><div class="btns"></div>`;
  if (custom) card.querySelector('.body').appendChild(custom); else card.querySelector('.body').innerHTML = html || '';
  for (const b of buttons || []) {
    const el = document.createElement('button');
    el.className = 'big ' + (b.cls || ''); el.textContent = b.text;
    el.onclick = () => { sfx.click(); b.act(); };
    card.querySelector('.btns').appendChild(el);
  }
  $('#modal').classList.add('show');
  modalState = { sticky: !!sticky };
}
function hideModal() { $('#modal').classList.remove('show'); modalState = null; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && modalState && !modalState.sticky) hideModal(); });

function openSettings() {
  const s = store.settings, wrap = document.createElement('div');
  const row = (label, el) => { const r = document.createElement('div'); r.className = 'setting'; r.innerHTML = `<span>${label}</span>`; r.appendChild(el); wrap.appendChild(r); };
  const sw = key => {
    const b = document.createElement('button'); b.className = 'switch' + (s[key] ? ' on' : '');
    b.onclick = () => { s[key] = !s[key]; b.classList.toggle('on', s[key]); save(); if (key === 'sound' && s.sound) sfx.click(); if (key === 'vibro') vib(30); };
    return b;
  };
  const seg = document.createElement('div'); seg.className = 'seg';
  [['light', 'Светлая'], ['dark', 'Тёмная'], ['system', 'Авто']].forEach(([v, t]) => {
    const b = document.createElement('button'); b.textContent = t; if (s.theme === v) b.className = 'on';
    b.onclick = () => { s.theme = v; save(); applyTheme(); seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
    seg.appendChild(b);
  });
  row('Тема', seg); row('Звуки', sw('sound')); row('Вибрация', sw('vibro'));
  const reset = document.createElement('button'); reset.className = 'link'; reset.textContent = 'Сбросить прогресс';
  reset.onclick = () => showModal({
    title: 'Сбросить прогресс?', html: 'Пройденные уровни, звёзды и рекорды будут удалены. Это нельзя отменить.',
    buttons: [
      { text: 'Сбросить', act: () => { store.stars = {}; store.best = {}; save(); hideModal(); startLevel(1); } },
      { text: 'Отмена', cls: 'primary', act: openSettings },
    ],
  });
  wrap.appendChild(reset);
  showModal({ title: 'Настройки', custom: wrap, buttons: [
    { text: 'Выбрать уровень', act: () => { hideModal(); openLevels(); } },
    { text: 'Продолжить', cls: 'primary', act: hideModal },
  ] });
}

/* ================= Уровни и навигация («Назад» на Android) ================= */
let levelsOpen = false;
function openLevels() {
  renderLevels();
  $('#scr-levels').classList.add('active'); $('#scr-game').classList.remove('active');
  if (!levelsOpen) history.pushState({ lv: 1 }, '');
  levelsOpen = true;
}
function closeLevels(fromPop) {
  if (!levelsOpen) return;
  levelsOpen = false;
  $('#scr-levels').classList.remove('active'); $('#scr-game').classList.add('active');
  V.dirty = true;
  if (!fromPop) history.back();
}
window.addEventListener('popstate', () => {
  if (modalState && !modalState.sticky) { hideModal(); if (!levelsOpen) history.pushState({ m: 1 }, ''); }
  if (levelsOpen) closeLevels(true);
});
document.querySelector('[data-back]').onclick = () => { sfx.click(); closeLevels(false); };

function renderLevels() {
  const box = $('#levels-list'); box.innerHTML = '';
  const open = unlocked();
  let nextEl = null;
  const groups = {};
  for (let L = 1; L <= TOTAL; L++) (groups[gridOf(L)] = groups[gridOf(L)] || []).push(L);
  for (const gsz in groups) {
    const list = groups[gsz], sec = document.createElement('div'); sec.className = 'tier';
    sec.innerHTML = `<h3>Сетка ${gsz}×${gsz} · уровни ${list[0]}–${list[list.length - 1]}</h3>`;
    const grid = document.createElement('div'); grid.className = 'grid';
    for (const L of list) {
      const b = document.createElement('button'); b.className = 'lvl';
      const st = store.stars[L] || 0;
      if (st) b.innerHTML = `<b>${L}</b><span class="st">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span>`;
      else if (L === open) { b.classList.add('next'); b.innerHTML = `<b>${L}</b><span class="st"></span>`; nextEl = b; }
      else if (L > open) { b.classList.add('locked'); b.innerHTML = `<b>🔒</b><span class="st" style="color:inherit">${L}</span>`; b.disabled = true; }
      else b.innerHTML = `<b>${L}</b><span class="st"></span>`;
      if (L === G.level && !b.classList.contains('next')) b.style.outline = '3px solid var(--tile1)';
      if (L <= open) b.onclick = () => { sfx.click(); hideModal(); startLevel(L); closeLevels(false); };
      grid.appendChild(b);
    }
    sec.appendChild(grid); box.appendChild(sec);
  }
  if (nextEl) requestAnimationFrame(() => nextEl.scrollIntoView({ block: 'center' }));
}

$('#btn-settings').onclick = () => { sfx.click(); openSettings(); };
$('#lvl-btn').onclick = () => { sfx.click(); openLevels(); };
$('#hint-pill').onclick = hint;
$('#btn-undo').onclick = undo;
$('#btn-restart').onclick = () => { sfx.click(); startLevel(G.level); };
$('#btn-view').onclick = () => { sfx.click(); resetView(); };

/* ================= Управление: вращение, инерция, тап, щипок ================= */
const ROT_K = 0.0085, ptrs = new Map();
let drag = null, pinch = null;
const pos = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

canvas.addEventListener('pointerdown', e => {
  audio();
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* нет */ }
  const [x, y] = pos(e), now = performance.now();
  ptrs.set(e.pointerId, [x, y]);
  if (ptrs.size === 1) { drag = { x0: x, y0: y, x, y, t0: now, lt: now, moved: false, vx: 0, vy: 0 }; V.omega = [0, 0, 0]; V.anim = null; }
  else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    pinch = { d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z0: V.zoom };
    if (drag) drag.moved = true;
  }
});
canvas.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  const [x, y] = pos(e); ptrs.set(e.pointerId, [x, y]);
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    V.zoom = Math.max(0.6, Math.min(3, pinch.z0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d0));
    V.dirty = true; return;
  }
  if (!drag) return;
  const now = performance.now(), dx = x - drag.x, dy = y - drag.y;
  if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) > 9) drag.moved = true;
  if (drag.moved && (dx || dy)) {
    const k = ROT_K / Math.sqrt(V.zoom);
    V.q = qnorm(qmul(qaxis(dy, dx, 0, Math.hypot(dx, dy) * k), V.q));
    const dt = Math.max(1, now - drag.lt) / 1000;
    drag.vx = drag.vx * 0.6 + (dx / dt) * 0.4; drag.vy = drag.vy * 0.6 + (dy / dt) * 0.4;
    drag.lt = now; V.dirty = true;
  }
  drag.x = x; drag.y = y;
});
function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  const now = performance.now();
  if (ptrs.size === 0) {
    if (drag && !drag.moved && now - drag.t0 < 600 && e.type === 'pointerup') tap(pick(drag.x, drag.y), now);
    else if (drag && drag.moved && !pinch && now - drag.lt < 90) {
      const k = ROT_K / Math.sqrt(V.zoom);
      let wx = drag.vy * k, wy = drag.vx * k;
      const m = Math.hypot(wx, wy); if (m > 14) { wx *= 14 / m; wy *= 14 / m; }
      V.omega = [wx, wy, 0];
    }
    drag = null; pinch = null;
  } else if (ptrs.size === 1) {
    const [p] = [...ptrs.values()];
    pinch = null; drag = { x0: p[0], y0: p[1], x: p[0], y: p[1], t0: now, lt: now, moved: true, vx: 0, vy: 0 };
  }
}
canvas.addEventListener('pointerup', endPtr);
canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('contextmenu', e => e.preventDefault());

/* ================= Главный цикл ================= */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!levelsOpen) {
    resize();
    if (V.anim) {
      const p = Math.min(1, (now - V.anim.t0) / V.anim.dur);
      V.q = slerp(V.anim.from, V.anim.to, easeOut(p));
      if (p >= 1) V.anim = null;
      V.dirty = true;
    } else {
      const w = Math.hypot(V.omega[0], V.omega[1]);
      if (w > 0.02) {
        V.q = qnorm(qmul(qaxis(V.omega[0], V.omega[1], 0, w * dt), V.q));
        const k = Math.exp(-3.2 * dt); V.omega = [V.omega[0] * k, V.omega[1] * k, 0]; V.dirty = true;
      } else if (w) V.omega = [0, 0, 0];
    }
    if (!G.over && !modalState && !document.hidden) G.elapsed += dt;
    for (const S of G.snakes) if (S.anim) {
      const st = animState(S, now);
      if (!st || st.done) S.anim = null;
      V.dirty = true;
    }
    if (G.hint) { if (now - G.hint.t0 > 4000) G.hint = null; V.dirty = true; }
    if (V.dirty) { V.dirty = false; draw(now); }
  }
  requestAnimationFrame(frame);
}
window.addEventListener('resize', () => { V.dirty = true; });
document.addEventListener('visibilitychange', () => { last = performance.now(); V.dirty = true; });

applyTheme();
startLevel(Math.min(store.cur || 1, unlocked()));
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
