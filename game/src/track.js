// Ember Atoll circuit geometry: a closed Catmull-Rom centerline sampled into
// arc-length steps, with helpers every other system (physics, AI, art,
// minimap, lap timing) reads from. World units are pixels on the island.

export const WORLD = { w: 2800, h: 2050 };
export const TRACK_HALF = 118;          // half the asphalt width
export const KERB = 16;                 // red/white kerb band outside the asphalt
export const TOTAL_LAPS = 3;

// Hand-laid control points, clockwise from the start/finish straight on the
// south shore: a fast opening sweeper, the lighthouse hairpin in the west,
// a climb through the palm esses, the volcano esses in the north-east, and a
// long harbour straight home.
const CONTROL = [
  [900, 1720], [1450, 1720], [1920, 1680], [2260, 1500], [2400, 1210],
  [2240, 980], [2380, 760], [2110, 600], [1830, 705], [1600, 540],
  [1360, 685], [1140, 520], [920, 660], [700, 540], [500, 720],
  [430, 1010], [565, 1260], [460, 1500], [650, 1685],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Dense polyline first, then resample to even arc-length steps so "progress"
// is a simple index and AI lookahead is in honest pixels.
function buildSamples() {
  const dense = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n], p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n], p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < 40; s++) dense.push(catmull(p0, p1, p2, p3, s / 40));
  }
  const cum = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[cum.length - 1];
  const step = 14;
  const count = Math.floor(total / step);
  const pts = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const d = i * step;
    while (j < dense.length - 1 && cum[j + 1] < d) j++;
    const a = dense[j % dense.length], b = dense[(j + 1) % dense.length];
    const seg = Math.max(1e-6, cum[j + 1] - cum[j]);
    const f = Math.min(1, Math.max(0, (d - cum[j]) / seg));
    pts.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f });
  }
  for (let i = 0; i < count; i++) {
    const prev = pts[(i - 1 + count) % count], next = pts[(i + 1) % count];
    const dx = next.x - prev.x, dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    pts[i].tx = dx / len; pts[i].ty = dy / len;         // tangent (direction of travel)
    pts[i].nx = -pts[i].ty; pts[i].ny = pts[i].tx;     // left normal
    pts[i].ang = Math.atan2(pts[i].ty, pts[i].tx);
  }
  // Signed curvature per sample (angle change over a window), for AI braking
  // and for placing corner boards.
  for (let i = 0; i < count; i++) {
    const a = pts[(i - 6 + count) % count].ang, b = pts[(i + 6) % count].ang;
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    pts[i].curve = d;
  }
  return { pts, step, length: count * step, count };
}

export const TRACK = buildSamples();

// Point at arc distance `arc` (wraps), shifted sideways by `lat` pixels
// (positive = left of travel direction).
export function pointAt(arc, lat = 0) {
  const { pts, step, count } = TRACK;
  const f = (((arc / step) % count) + count) % count;
  const i = Math.floor(f), g = f - i;
  const a = pts[i], b = pts[(i + 1) % count];
  const x = a.x + (b.x - a.x) * g, y = a.y + (b.y - a.y) * g;
  const nx = a.nx + (b.nx - a.nx) * g, ny = a.ny + (b.ny - a.ny) * g;
  return { x: x + nx * lat, y: y + ny * lat, ang: a.ang, nx, ny, tx: a.tx, ty: a.ty, curve: a.curve };
}

// Nearest sample to (x,y), searching a window around `hint` (a kart's last
// index) so progress can never teleport across the island. Returns the
// sample index, signed lateral offset and distance from the centerline.
export function nearestOnTrack(x, y, hint = -1) {
  const { pts, count } = TRACK;
  let best = 0, bestD = Infinity;
  if (hint >= 0) {
    for (let k = -70; k <= 70; k++) {
      const i = (((hint + k) % count) + count) % count;
      const dx = x - pts[i].x, dy = y - pts[i].y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  } else {
    for (let i = 0; i < count; i++) {
      const dx = x - pts[i].x, dy = y - pts[i].y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  const p = pts[best];
  const lat = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return { index: best, lat, dist: Math.sqrt(bestD), arc: best * TRACK.step };
}

// Item-box rows and boost pads, as fractions of the lap. Rows span the road
// so a driver must choose a line; pads sit on corner exits.
export const ITEM_ROWS = [0.055, 0.21, 0.37, 0.52, 0.68, 0.83, 0.885];
export const BOOST_PADS = [
  { frac: 0.145, lat: 34 }, { frac: 0.30, lat: -40 }, { frac: 0.455, lat: 30 },
  { frac: 0.60, lat: -34 }, { frac: 0.755, lat: 38 }, { frac: 0.90, lat: -30 },
];

// Deterministic RNG (mulberry32) so scenery and shot poses are stable.
export function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fmtTime(sec) {
  if (!isFinite(sec) || sec == null) return "--:--.---";
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, "0")}`;
}
