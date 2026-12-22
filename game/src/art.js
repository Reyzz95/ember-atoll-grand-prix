// All painting for Ember Atoll: the island circuit is pre-rendered once onto
// an offscreen canvas (sea, sand, grass, kerbs, asphalt, palms, volcano,
// lighthouse, grandstand), then karts, item boxes and effects are drawn live
// each frame. No images, no fonts beyond the system stack, no network.

import { WORLD, TRACK, TRACK_HALF, KERB, pointAt, nearestOnTrack, makeRng } from "./track.js";

function tracePath(ctx, lat = 0) {
  ctx.beginPath();
  const pts = TRACK.pts;
  for (let i = 0; i <= pts.length; i += 2) {
    const p = pts[i % pts.length];
    const x = p.x + p.nx * lat, y = p.y + p.ny * lat;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function strokeTrack(ctx, width, style, lat = 0) {
  tracePath(ctx, lat);
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();
}

function palm(ctx, x, y, s, rng, lean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath(); ctx.ellipse(10 * s, 8 * s, 30 * s, 10 * s, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#8a5a33";
  ctx.lineWidth = 7 * s; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(lean * 14 * s, -34 * s, lean * 30 * s, -62 * s);
  ctx.stroke();
  ctx.strokeStyle = "rgba(90,55,25,0.55)"; ctx.lineWidth = 2 * s;
  for (let i = 1; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(lean * i * 6 * s - 4 * s, -i * 13 * s);
    ctx.lineTo(lean * i * 6 * s + 4 * s, -i * 13 * s - 3 * s);
    ctx.stroke();
  }
  const tx = lean * 30 * s, ty = -62 * s;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rng() * 0.4;
    const len = (44 + rng() * 16) * s;
    const ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.55 + 16 * s;
    ctx.strokeStyle = i % 2 ? "#1e8a4c" : "#27a85c";
    ctx.lineWidth = 6 * s;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(tx + Math.cos(a) * len * 0.6, ty + Math.sin(a) * len * 0.4 - 14 * s, ex, ey);
    ctx.stroke();
  }
  ctx.fillStyle = "#6b4423";
  for (const [dx, dy] of [[-6, 4], [6, 5], [0, 9]]) {
    ctx.beginPath(); ctx.arc(tx + dx * s, ty + dy * s, 5 * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function roundTree(ctx, x, y, s, rng) {
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.beginPath(); ctx.ellipse(x + 8 * s, y + 8 * s, 34 * s, 12 * s, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#7a4a28";
  ctx.fillRect(x - 4 * s, y - 6 * s, 8 * s, 16 * s);
  const greens = ["#177245", "#1e8a4c", "#2aa35e", "#35b96b"];
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2, r = rng() * 22 * s;
    ctx.fillStyle = greens[i % greens.length];
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * r, y - 18 * s + Math.sin(a) * r * 0.7, (20 + rng() * 12) * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,214,90,0.9)";
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(x + (rng() - 0.5) * 56 * s, y - 18 * s + (rng() - 0.5) * 36 * s, 3 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

function rock(ctx, x, y, s, rng) {
  ctx.fillStyle = "rgba(0,0,0,0.15)";
  ctx.beginPath(); ctx.ellipse(x + 5 * s, y + 7 * s, 26 * s, 9 * s, 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#8d9299";
  ctx.beginPath();
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = (16 + rng() * 12) * s;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.72 - 4 * s;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath(); ctx.ellipse(x - 6 * s, y - 10 * s, 12 * s, 6 * s, -0.4, 0, Math.PI * 2); ctx.fill();
}

function tent(ctx, x, y, s, color, rng) {
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath(); ctx.ellipse(x + 6 * s, y + 26 * s, 52 * s, 14 * s, 0, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? "#fff7e8" : color;
    ctx.beginPath();
    ctx.moveTo(x, y - 46 * s);
    ctx.lineTo(x - 52 * s + i * 13 * s, y + 24 * s);
    ctx.lineTo(x - 52 * s + (i + 1) * 13 * s, y + 24 * s);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = "#5b4632"; ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.moveTo(x, y - 46 * s); ctx.lineTo(x, y - 62 * s); ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - 62 * s); ctx.lineTo(x + 24 * s, y - 55 * s); ctx.lineTo(x, y - 48 * s);
  ctx.closePath(); ctx.fill();
  void rng;
}

function grandstand(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(-258, 58, 530, 26);
  const rng = makeRng(4242);
  const crowd = ["#ef476f", "#ffd166", "#06d6a0", "#118ab2", "#f78c6b", "#c77dff", "#ffffff"];
  for (let row = 0; row < 5; row++) {
    ctx.fillStyle = row % 2 ? "#31597a" : "#3a6a90";
    ctx.fillRect(-260, -row * 24, 520, 26);
    for (let i = 0; i < 52; i++) {
      if (rng() < 0.14) continue;
      ctx.fillStyle = crowd[Math.floor(rng() * crowd.length)];
      const cx = -248 + i * 9.7 + rng() * 3, cy = 12 - row * 24;
      ctx.beginPath(); ctx.arc(cx, cy, 4.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(cx - 3.6, cy + 3, 7.2, 7);
    }
  }
  ctx.fillStyle = "#173f5c";
  ctx.fillRect(-272, -138, 544, 16);
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = i % 2 ? "#14181f" : "#ffffff";
    ctx.fillRect(-260 + i * 20, -160, 20, 20);
  }
  for (const px of [-262, 262]) {
    ctx.fillStyle = "#24455e";
    ctx.fillRect(px - 6, -138, 12, 196);
  }
  ctx.restore();
}

function lighthouse(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.beginPath(); ctx.ellipse(16, 66, 58, 16, 0.2, 0, Math.PI * 2); ctx.fill();
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? "#e63946" : "#fff7e8";
    const wTop = 30 - i * 3, wBot = 33 - i * 3;
    ctx.beginPath();
    ctx.moveTo(-wBot, 64 - i * 30); ctx.lineTo(wBot, 64 - i * 30);
    ctx.lineTo(wTop, 34 - i * 30); ctx.lineTo(-wTop, 34 - i * 30);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#22303c";
  ctx.fillRect(-26, -102, 52, 18);
  ctx.fillStyle = "#ffe9a3";
  ctx.fillRect(-16, -128, 32, 28);
  ctx.strokeStyle = "#22303c"; ctx.lineWidth = 4;
  ctx.strokeRect(-16, -128, 32, 28);
  ctx.fillStyle = "#e63946";
  ctx.beginPath();
  ctx.moveTo(-24, -128); ctx.lineTo(0, -158); ctx.lineTo(24, -128);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,233,163,0.20)";
  ctx.beginPath();
  ctx.moveTo(16, -114); ctx.lineTo(330, -190); ctx.lineTo(330, -40);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function volcano(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  const rng = makeRng(777);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath(); ctx.ellipse(26, 128, 300, 66, 0, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createLinearGradient(0, -210, 0, 150);
  grad.addColorStop(0, "#7d6a5e");
  grad.addColorStop(0.55, "#5d4c42");
  grad.addColorStop(1, "#43362f");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-300, 140);
  ctx.quadraticCurveTo(-170, -60, -78, -196);
  ctx.lineTo(78, -196);
  ctx.quadraticCurveTo(180, -50, 300, 140);
  ctx.closePath(); ctx.fill();
  // lava ribs running down the cone
  for (let i = 0; i < 7; i++) {
    const sx = -60 + i * 20 + rng() * 8;
    ctx.strokeStyle = i % 2 ? "rgba(255,107,53,0.85)" : "rgba(247,127,0,0.8)";
    ctx.lineWidth = 7 - Math.abs(i - 3);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sx, -188);
    ctx.quadraticCurveTo(sx * 1.9 + (rng() - 0.5) * 40, -40, sx * 3.1, 128);
    ctx.stroke();
  }
  ctx.fillStyle = "#3a2c26";
  ctx.beginPath(); ctx.ellipse(0, -196, 82, 24, 0, 0, Math.PI * 2); ctx.fill();
  const lava = ctx.createRadialGradient(0, -198, 4, 0, -196, 74);
  lava.addColorStop(0, "#ffe66d");
  lava.addColorStop(0.5, "#ff8500");
  lava.addColorStop(1, "#dc2f02");
  ctx.fillStyle = lava;
  ctx.beginPath(); ctx.ellipse(0, -196, 70, 19, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  for (let i = 0; i < 9; i++) {
    const px = (rng() - 0.5) * 90, py = -228 - rng() * 66;
    ctx.beginPath(); ctx.arc(px, py, 12 + rng() * 20, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function boat(ctx, x, y, ang, hull, sail) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath(); ctx.ellipse(-46, 0, 44, 12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(-38, -13); ctx.lineTo(42, 0); ctx.lineTo(-38, 13); ctx.lineTo(-26, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#4a3521"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(2, -52); ctx.stroke();
  ctx.fillStyle = sail;
  ctx.beginPath();
  ctx.moveTo(4, -50); ctx.lineTo(34, -4); ctx.lineTo(4, -4);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.beginPath();
  ctx.moveTo(0, -46); ctx.lineTo(-26, -4); ctx.lineTo(0, -4);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

export function paintIsland() {
  const c = document.createElement("canvas");
  c.width = WORLD.w; c.height = WORLD.h;
  const ctx = c.getContext("2d");
  const rng = makeRng(20261222);

  // Sea, deepening away from the atoll, with drifting wave strokes.
  const sea = ctx.createRadialGradient(1400, 1025, 500, 1400, 1025, 1900);
  sea.addColorStop(0, "#12809b");
  sea.addColorStop(0.55, "#0b6484");
  sea.addColorStop(1, "#063d5c");
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, WORLD.w, WORLD.h);
  ctx.strokeStyle = "rgba(255,255,255,0.13)";
  ctx.lineWidth = 3; ctx.lineCap = "round";
  for (let i = 0; i < 260; i++) {
    const x = rng() * WORLD.w, y = rng() * WORLD.h, w = 26 + rng() * 54;
    ctx.beginPath();
    ctx.arc(x, y, w, Math.PI * 1.08, Math.PI * 1.52);
    ctx.stroke();
  }

  // Island body: sand rim, then grass, both following the circuit so the
  // whole lap sits on land with beach on the outside.
  strokeTrack(ctx, (TRACK_HALF + 235) * 2, "#f2d492");
  strokeTrack(ctx, (TRACK_HALF + 205) * 2, "#e8c87e");
  strokeTrack(ctx, (TRACK_HALF + 168) * 2, "#3f9e4d");
  strokeTrack(ctx, (TRACK_HALF + 150) * 2, "#46ab54");
  // Mown grass bands hugging the road.
  for (let i = 0; i < TRACK.count; i += 8) {
    if ((i / 8) % 2) continue;
    const p = TRACK.pts[i], q = TRACK.pts[(i + 8) % TRACK.count];
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = (TRACK_HALF + 150) * 2;
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
  }
  // Foam where sand meets sea.
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 7;
  ctx.setLineDash([46, 34]);
  tracePath(ctx, 0);
  ctx.lineWidth = (TRACK_HALF + 238) * 2;
  ctx.strokeStyle = "rgba(255,255,255,0.0)";
  ctx.stroke();
  ctx.setLineDash([]);

  // Infield lake and the ember cone at the island's heart.
  ctx.fillStyle = "#1b9aaa";
  ctx.beginPath(); ctx.ellipse(930, 1170, 215, 128, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#25b6c4";
  ctx.beginPath(); ctx.ellipse(905, 1145, 168, 92, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 4;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(820 + rng() * 220, 1100 + rng() * 130, 20 + rng() * 26, Math.PI * 1.1, Math.PI * 1.55);
    ctx.stroke();
  }
  volcano(ctx, 1580, 1120);

  // Kerbs: alternating red/white blocks along both edges.
  for (const side of [-1, 1]) {
    for (let i = 0; i < TRACK.count; i += 3) {
      const p = TRACK.pts[i], q = TRACK.pts[(i + 3) % TRACK.count];
      ctx.strokeStyle = ((i / 3) | 0) % 2 ? "#e63946" : "#fff7e8";
      ctx.lineWidth = KERB * 2;
      ctx.beginPath();
      ctx.moveTo(p.x + p.nx * side * (TRACK_HALF + KERB / 2), p.y + p.ny * side * (TRACK_HALF + KERB / 2));
      ctx.lineTo(q.x + q.nx * side * (TRACK_HALF + KERB / 2), q.y + q.ny * side * (TRACK_HALF + KERB / 2));
      ctx.stroke();
    }
  }

  // Asphalt with a worn racing line and speckle.
  strokeTrack(ctx, TRACK_HALF * 2, "#3c4450");
  strokeTrack(ctx, TRACK_HALF * 2 - 26, "#454f5c");
  strokeTrack(ctx, 150, "rgba(255,255,255,0.045)");
  for (let i = 0; i < 2600; i++) {
    const p = pointAt(rng() * TRACK.length, (rng() - 0.5) * (TRACK_HALF * 2 - 16));
    ctx.fillStyle = rng() < 0.5 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.12)";
    ctx.fillRect(p.x, p.y, 3, 3);
  }
  // Edge lines and centre dashes.
  for (const side of [-1, 1]) strokeTrack(ctx, 6, "rgba(255,247,232,0.92)", side * (TRACK_HALF - 9));
  ctx.strokeStyle = "rgba(255,209,102,0.85)";
  ctx.lineWidth = 7;
  ctx.setLineDash([44, 40]);
  tracePath(ctx, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish checker band across the road at arc 0.
  const start = pointAt(0, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.ang);
  const rows = 3, cols = 12, cw = (TRACK_HALF * 2) / cols, ch = 15;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 ? "#14181f" : "#ffffff";
      ctx.fillRect(-ch * rows / 2 + r * ch, -TRACK_HALF + col * cw, ch, cw);
    }
  }
  ctx.restore();

  // Painted grid slots behind the line, two columns staggered.
  for (let i = 0; i < 8; i++) {
    const arc = -95 - Math.floor(i / 2) * 92;
    const lat = i % 2 === 0 ? -52 : 52;
    const p = pointAt(arc, lat);
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(p.ang);
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 5;
    ctx.strokeRect(-34, -27, 68, 54);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "900 26px system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), 0, 1);
    ctx.restore();
  }

  // Corner chevron boards on the outside of the sharpest bends.
  let lastBoard = -999;
  for (let i = 0; i < TRACK.count; i++) {
    const p = TRACK.pts[i];
    if (Math.abs(p.curve) < 0.52 || i - lastBoard < 26) continue;
    lastBoard = i;
    const side = p.curve > 0 ? -1 : 1;   // outside of the turn
    const bx = p.x + p.nx * side * (TRACK_HALF + 62);
    const by = p.y + p.ny * side * (TRACK_HALF + 62);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(p.ang);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(-40, 14, 84, 10);
    ctx.fillStyle = "#173f5c";
    ctx.fillRect(-44, -26, 88, 44);
    ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 4;
    ctx.strokeRect(-44, -26, 88, 44);
    ctx.fillStyle = "#ffd166";
    for (let k = 0; k < 3; k++) {
      const cx = -26 + k * 26;
      ctx.beginPath();
      ctx.moveTo(cx - 9, -14); ctx.lineTo(cx + 7, -4); ctx.lineTo(cx - 9, 6);
      ctx.lineTo(cx - 9, -2); ctx.lineTo(cx - 1, -4); ctx.lineTo(cx - 9, -6);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // Grandstand inside the start straight, tents and lighthouse outside.
  grandstand(ctx, 1180, 1478);
  tent(ctx, 620, 1470, 1.05, "#e63946", rng);
  tent(ctx, 1900, 1490, 0.95, "#118ab2", rng);
  tent(ctx, 2050, 1470, 0.8, "#f4a259", rng);
  lighthouse(ctx, 268, 1030);
  boat(ctx, 620, 1935, -0.15, "#e63946", "#ffd166");
  boat(ctx, 2280, 1850, 2.7, "#118ab2", "#ffffff");
  boat(ctx, 2620, 620, 1.9, "#f4a259", "#ffffff");

  // Scattered palms, trees, rocks and flowers wherever land is clear of the
  // road (checked against the centerline, so nothing grows on the asphalt).
  let placed = 0, guard = 0;
  while (placed < 150 && guard++ < 2600) {
    const x = 120 + rng() * (WORLD.w - 240);
    const y = 120 + rng() * (WORLD.h - 240);
    const near = nearestOnTrack(x, y);
    if (near.dist < TRACK_HALF + 74 || near.dist > TRACK_HALF + 330) continue;
    if (Math.hypot(x - 1580, y - 1120) < 350) continue;
    if (Math.hypot((x - 930) / 240, (y - 1170) / 150) < 1.15) continue;
    if (Math.abs(x - 1180) < 330 && Math.abs(y - 1478) < 190) continue;
    const roll = rng();
    if (roll < 0.46) palm(ctx, x, y, 0.8 + rng() * 0.55, rng, rng() < 0.5 ? -1 : 1);
    else if (roll < 0.78) roundTree(ctx, x, y, 0.8 + rng() * 0.6, rng);
    else rock(ctx, x, y, 0.7 + rng() * 0.8, rng);
    placed++;
  }
  const petals = ["#ef476f", "#ffd166", "#ffffff", "#c77dff", "#ff8fa3"];
  for (let i = 0; i < 420; i++) {
    const p = pointAt(rng() * TRACK.length, (rng() < 0.5 ? -1 : 1) * (TRACK_HALF + 34 + rng() * 110));
    ctx.fillStyle = petals[Math.floor(rng() * petals.length)];
    ctx.beginPath(); ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  return c;
}

// The start gantry, drawn live so karts pass under its banner.
export function drawGantry(ctx, time) {
  const p = pointAt(46, 0);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.ang);
  for (const side of [-1, 1]) {
    const y = side * (TRACK_HALF + 34);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(-8, y - 8 + 10, 26, 26);
    ctx.fillStyle = "#24455e";
    ctx.fillRect(-11, y - 11, 22, 22);
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(-11, y - 11, 22, 6);
  }
  const sway = Math.sin(time * 1.7) * 3;
  ctx.fillStyle = "#173f5c";
  ctx.beginPath();
  ctx.moveTo(-16, -TRACK_HALF - 34);
  ctx.quadraticCurveTo(sway, 0, -16, TRACK_HALF + 34);
  ctx.lineTo(20, TRACK_HALF + 34);
  ctx.quadraticCurveTo(36 + sway, 0, 20, -TRACK_HALF - 34);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 4; ctx.stroke();
  ctx.save();
  ctx.translate(2 + sway * 0.5, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 34px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText("START · FINISH", 0, 1);
  ctx.restore();
  // Checkered pennants along the banner.
  for (let i = 0; i < 10; i++) {
    const y = -TRACK_HALF - 20 + i * ((TRACK_HALF * 2 + 40) / 9);
    ctx.fillStyle = i % 2 ? "#14181f" : "#ffffff";
    ctx.beginPath();
    ctx.moveTo(20, y - 11); ctx.lineTo(20, y + 11); ctx.lineTo(42, y);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// One kart, drawn facing +x in local space: chunky tyres, nose cone, side
// pods, seat, helmet with visor stripe, rear wing and exhausts.
export function drawKart(ctx, kart, time) {
  const { x, y, ang, scheme } = kart;
  ctx.save();
  ctx.translate(x, y);
  // Shadow stays on the ground even when the kart hops.
  const hop = kart.hop || 0;
  ctx.fillStyle = "rgba(0,0,0,0.30)";
  ctx.beginPath();
  ctx.ellipse(3, 7, 30 - hop * 6, 19 - hop * 4, ang, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(0, -hop * 16);
  ctx.rotate(ang + (kart.spinVisual || 0));
  const squash = 1 + Math.sin(time * 22 + kart.wobble) * 0.012 * Math.min(1, Math.abs(kart.speed) / 300);
  ctx.scale(squash, 2 - squash > 1.02 ? 1 : 1 / squash);

  // Boost flames behind the exhausts.
  if (kart.boostT > 0) {
    for (const ey of [-9, 9]) {
      const fl = 30 + Math.sin(time * 46 + ey) * 9 + kart.boostT * 8;
      const grad = ctx.createLinearGradient(-24, ey, -24 - fl, ey);
      grad.addColorStop(0, "rgba(255,230,109,0.95)");
      grad.addColorStop(0.45, "rgba(255,133,0,0.85)");
      grad.addColorStop(1, "rgba(220,47,2,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-23, ey - 6); ctx.lineTo(-24 - fl, ey); ctx.lineTo(-23, ey + 6);
      ctx.closePath(); ctx.fill();
    }
  }

  // Wheels: rears fat, fronts steer with the driver's input.
  const wheel = (wx, wy, w, h, steer) => {
    ctx.save();
    ctx.translate(wx, wy); ctx.rotate(steer || 0);
    ctx.fillStyle = "#171b21";
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 5); ctx.fill();
    ctx.fillStyle = "#2c333d";
    ctx.beginPath(); ctx.roundRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 4); ctx.fill();
    ctx.fillStyle = scheme.trim;
    ctx.beginPath(); ctx.arc(0, 0, Math.min(w, h) * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };
  wheel(17, -19, 15, 10, kart.steerVis * 0.5);
  wheel(17, 19, 15, 10, kart.steerVis * 0.5);
  wheel(-17, -20, 17, 12, 0);
  wheel(-17, 20, 17, 12, 0);

  // Chassis and nose.
  ctx.fillStyle = scheme.body;
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.quadraticCurveTo(28, -13, 12, -15);
  ctx.lineTo(-14, -16);
  ctx.quadraticCurveTo(-26, -15, -26, -6);
  ctx.lineTo(-26, 6);
  ctx.quadraticCurveTo(-26, 15, -14, 16);
  ctx.lineTo(12, 15);
  ctx.quadraticCurveTo(28, 13, 30, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.28)"; ctx.lineWidth = 2; ctx.stroke();
  // Racing stripe down the nose.
  ctx.fillStyle = scheme.trim;
  ctx.beginPath();
  ctx.moveTo(29, 0); ctx.quadraticCurveTo(24, -6, 8, -6);
  ctx.lineTo(8, 6); ctx.quadraticCurveTo(24, 6, 29, 0);
  ctx.closePath(); ctx.fill();
  // Side pods.
  ctx.fillStyle = scheme.trim;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(-12, side * 13 - (side > 0 ? 0 : 7), 24, 7, 3.5);
    ctx.fill();
  }
  // Seat and driver torso.
  ctx.fillStyle = "#22303c";
  ctx.beginPath(); ctx.roundRect(-20, -11, 17, 22, 6); ctx.fill();
  ctx.fillStyle = scheme.suit;
  ctx.beginPath(); ctx.ellipse(-6, 0, 11, 10, 0, 0, Math.PI * 2); ctx.fill();
  // Arms to the wheel.
  ctx.strokeStyle = scheme.suit; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-4, -8); ctx.lineTo(7, -7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-4, 8); ctx.lineTo(7, 7); ctx.stroke();
  ctx.strokeStyle = "#14181f"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(9, 0, 4.5, 8, 0, 0, Math.PI * 2); ctx.stroke();
  // Helmet with visor and stripe.
  ctx.fillStyle = scheme.helmet;
  ctx.beginPath(); ctx.arc(-6, 0, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.25)"; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = scheme.trim;
  ctx.beginPath(); ctx.ellipse(-6, 0, 10.5, 3.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#bfe9ff";
  ctx.beginPath(); ctx.ellipse(0.5, 0, 4.6, 6.4, 0, -Math.PI / 2, Math.PI / 2); ctx.fill();
  // Rear wing and exhausts.
  ctx.fillStyle = scheme.body;
  ctx.beginPath(); ctx.roundRect(-31, -19, 8, 38, 3); ctx.fill();
  ctx.fillStyle = scheme.trim;
  ctx.beginPath(); ctx.roundRect(-31, -19, 8, 7, 3); ctx.fill();
  ctx.beginPath(); ctx.roundRect(-31, 12, 8, 7, 3); ctx.fill();
  ctx.fillStyle = "#9aa3ad";
  for (const ey of [-9, 9]) {
    ctx.beginPath(); ctx.arc(-25, ey, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#4b5560";
    ctx.beginPath(); ctx.arc(-25.8, ey, 2.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#9aa3ad";
  }
  // Number roundel on the nose.
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(17, 0, 7.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#173f5c";
  ctx.font = "900 10px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(String(kart.number), 17, 0.5);
  ctx.restore();

  // Tide-bubble shield, drawn unrotated around the kart.
  if (kart.shieldT > 0) {
    ctx.save();
    ctx.translate(x, y - hop * 16);
    const r = 40 + Math.sin(time * 5 + kart.wobble) * 2.5;
    const grad = ctx.createRadialGradient(-12, -14, 6, 0, 0, r);
    grad.addColorStop(0, "rgba(191,233,255,0.10)");
    grad.addColorStop(0.8, "rgba(72,202,228,0.20)");
    grad.addColorStop(1, "rgba(0,150,199,0.45)");
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(202,240,248,0.9)"; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 3; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(0, 0, r - 7, Math.PI * 1.05, Math.PI * 1.45); ctx.stroke();
    ctx.restore();
  }
  // Spin-out stars.
  if (kart.spinT > 0) {
    ctx.save();
    ctx.translate(x, y - 30);
    ctx.fillStyle = "#ffd166";
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + (i / 3) * Math.PI * 2;
      const sx = Math.cos(a) * 20, sy = Math.sin(a) * 7;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const rr = k % 2 ? 3.2 : 7.4;
        const aa = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const px = sx + Math.cos(aa) * rr, py = sy + Math.sin(aa) * rr;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

// A floating item crate: striped box with a glowing "?" and a soft ring.
export function drawItemBox(ctx, box, time) {
  if (box.respawn > 0) return;
  const bob = Math.sin(time * 3.2 + box.phase) * 5;
  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.beginPath(); ctx.ellipse(0, 20, 24, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,209,102,0.75)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 16, 27 + Math.sin(time * 4 + box.phase) * 3, 10, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.translate(0, bob - 8);
  ctx.rotate(Math.sin(time * 2.1 + box.phase) * 0.10);
  const s = 21;
  const grad = ctx.createLinearGradient(-s, -s, s, s);
  grad.addColorStop(0, "#ffe66d");
  grad.addColorStop(0.55, "#ffb703");
  grad.addColorStop(1, "#fb8500");
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(-s, -s, s * 2, s * 2, 7); ctx.fill();
  ctx.strokeStyle = "#9c5700"; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(-s, -s, s * 2, s * 2, 7); ctx.clip();
  ctx.fillStyle = "rgba(230,57,70,0.9)";
  for (const off of [-30, 2]) {
    ctx.save(); ctx.rotate(-0.7); ctx.fillRect(off, -34, 13, 68); ctx.restore();
  }
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(-s, -s, s * 2, 11);
  ctx.restore();
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(120,60,0,0.65)"; ctx.lineWidth = 4;
  ctx.font = "900 30px system-ui, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.strokeText("?", 0, 1);
  ctx.fillText("?", 0, 1);
  ctx.restore();
}

// Boost pad: glowing chevrons pointing along the road.
export function drawBoostPad(ctx, pad, time) {
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.rotate(pad.ang);
  const pulse = 0.72 + Math.sin(time * 6 + pad.phase) * 0.28;
  ctx.fillStyle = "rgba(20,60,80,0.72)";
  ctx.beginPath(); ctx.roundRect(-46, -34, 92, 68, 10); ctx.fill();
  ctx.strokeStyle = `rgba(72,202,228,${pulse})`;
  ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const cx = -28 + i * 28;
    const lit = ((time * 3 + i * 0.33 + pad.phase) % 1) < 0.62;
    ctx.fillStyle = lit ? `rgba(255,209,102,${pulse})` : "rgba(255,209,102,0.28)";
    ctx.beginPath();
    ctx.moveTo(cx - 11, -22); ctx.lineTo(cx + 13, 0); ctx.lineTo(cx - 11, 22);
    ctx.lineTo(cx - 11, 9); ctx.lineTo(cx + 1, 0); ctx.lineTo(cx - 11, -9);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// Dropped coconut mine.
export function drawCoconut(ctx, mine, time) {
  ctx.save();
  ctx.translate(mine.x, mine.y);
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath(); ctx.ellipse(2, 8, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
  const armed = mine.age > 0.7;
  ctx.fillStyle = "#6b4423";
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#8a5a33";
  ctx.beginPath(); ctx.arc(-4, -4, 8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#3d2716";
  for (const [dx, dy] of [[-4, -3], [4, -3], [0, 3]]) {
    ctx.beginPath(); ctx.arc(dx, dy, 2.4, 0, Math.PI * 2); ctx.fill();
  }
  if (armed && Math.sin(time * 9) > 0.2) {
    ctx.fillStyle = "#ef476f";
    ctx.beginPath(); ctx.arc(0, -12, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Homing seagull seeker: white body, flapping wings, orange beak.
export function drawSeagull(ctx, gull, time) {
  ctx.save();
  ctx.translate(gull.x, gull.y);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath(); ctx.ellipse(3, 16, 18, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.translate(0, -18 - Math.sin(time * 9) * 3);
  ctx.rotate(gull.ang);
  const flap = Math.sin(time * 26) * 0.75;
  ctx.fillStyle = "#e8eef2";
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * flap * 0.55);
    ctx.beginPath();
    ctx.moveTo(2, side * 4);
    ctx.quadraticCurveTo(-8, side * 30, -22, side * 34);
    ctx.quadraticCurveTo(-12, side * 12, -4, side * 5);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.ellipse(0, 0, 17, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(14, 0, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fb8500";
  ctx.beginPath();
  ctx.moveTo(20, -3); ctx.lineTo(31, 0); ctx.lineTo(20, 3);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#14181f";
  ctx.beginPath(); ctx.arc(16, -2.5, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(16, 2.5, 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#cfd8de";
  ctx.beginPath();
  ctx.moveTo(-15, 0); ctx.lineTo(-27, -7); ctx.lineTo(-27, 7);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
