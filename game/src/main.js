// Ember Atoll Grand Prix — an original kart racer on a volcanic island
// circuit. Eight karts, three laps, item crates, drift boosts, boost pads
// and a finish line under the gantry. You start last on the grid; cross the
// line first to take the Ember Cup.
//
// Controls: arrows / WASD drive, SPACE uses your item, SHIFT drifts (hold
// through a corner, release for a boost), P pauses, M mutes, mouse works on
// every menu button.

import {
  WORLD, TRACK, TRACK_HALF, KERB, TOTAL_LAPS,
  ITEM_ROWS, BOOST_PADS, pointAt, nearestOnTrack, makeRng, fmtTime,
} from "./track.js";
import {
  paintIsland, drawGantry, drawKart, drawItemBox, drawBoostPad,
  drawCoconut, drawSeagull,
} from "./art.js";
import { KartAudio } from "./audio.js";

const VIEW_W = 1280, VIEW_H = 720;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const audio = new KartAudio();
const island = paintIsland();

const params = new URLSearchParams(location.search);
const SHOT = params.get("shot");
const seed = Number(params.get("seed") || 1);
let rng = makeRng(seed * 7919 + 13);

// ---------------------------------------------------------------- racers
const RACERS = [
  { name: "YOU", number: 7, scheme: { body: "#e63946", trim: "#ffd166", helmet: "#e63946", suit: "#173f5c" } },
  { name: "MIRA", number: 3, scheme: { body: "#118ab2", trim: "#ffffff", helmet: "#ffd166", suit: "#0b3d5c" } },
  { name: "SOL", number: 9, scheme: { body: "#ffb703", trim: "#e63946", helmet: "#fb8500", suit: "#7a3b00" } },
  { name: "JUNIPER", number: 5, scheme: { body: "#2a9d5c", trim: "#ffe66d", helmet: "#1e8a4c", suit: "#14532d" } },
  { name: "VIOLET", number: 8, scheme: { body: "#7b2cbf", trim: "#ff8fa3", helmet: "#c77dff", suit: "#3c096c" } },
  { name: "BRINE", number: 2, scheme: { body: "#06d6a0", trim: "#073b4c", helmet: "#ffffff", suit: "#065f46" } },
  { name: "EMBER", number: 1, scheme: { body: "#f15a29", trim: "#14181f", helmet: "#14181f", suit: "#5c1a00" } },
  { name: "PEARL", number: 4, scheme: { body: "#f1fa8c", trim: "#ef476f", helmet: "#ffffff", suit: "#9d4edd" } },
];
const AI_SKILL = [0, 0.975, 0.955, 0.94, 0.925, 0.91, 0.985, 0.90];

const ITEMS = {
  boost: { label: "EMBER BOOST", icon: "▲", color: "#fb8500" },
  shield: { label: "TIDE BUBBLE", icon: "●", color: "#48cae4" },
  coconut: { label: "COCONUT MINE", icon: "✿", color: "#b08968" },
  gull: { label: "SEAGULL SEEKER", icon: "➤", color: "#ffffff" },
};
const ITEM_KEYS = Object.keys(ITEMS);

// ---------------------------------------------------------------- state
const G = {
  mode: "title",            // title | help | countdown | race | pause | finish
  time: 0,                  // animation clock
  raceTime: 0,
  countdown: 0,
  countShown: 4,
  karts: [],
  boxes: [],
  pads: [],
  mines: [],
  gulls: [],
  particles: [],
  skids: [],
  message: "",
  messageT: 0,
  cam: { x: 1100, y: 1650, zoom: 0.85 },
  shake: 0,
  buttons: [],
  mouse: { x: 0, y: 0 },
  bestTotal: Number(localStorage.getItem("ember-atoll-best") || 0) || null,
  results: [],
  playerFinishPos: 0,
  shotFrozen: false,
};
const player = () => G.karts[0];

function makeKart(def, i) {
  return {
    ...def, index: i, isPlayer: i === 0,
    x: 0, y: 0, vx: 0, vy: 0, ang: 0, speed: 0, steerVis: 0,
    idx: 0, arc: 0, lat: 0, dist: 0, totalArc: 0, lastArc: 0,
    lap: 1, lapStart: null, lapTimes: [], bestLap: null,
    finished: false, finishTime: null, position: i + 1,
    item: null, roulette: 0, rouletteItem: null, rouletteTick: 0,
    boostT: 0, shieldT: 0, spinT: 0, spinVisual: 0, hop: 0,
    drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
    offroad: false, padCooldown: 0, itemTimer: 0, lane: 0, lanePhase: rng() * 9,
    skill: AI_SKILL[i], wobble: rng() * 9, wrongWay: 0, skidSide: 0,
  };
}

function placeOnGrid(kart, slot) {
  const arc = -95 - Math.floor(slot / 2) * 92;
  const lat = slot % 2 === 0 ? -52 : 52;
  const p = pointAt(arc, lat);
  kart.x = p.x; kart.y = p.y; kart.ang = p.ang;
  kart.vx = 0; kart.vy = 0; kart.speed = 0;
  const near = nearestOnTrack(p.x, p.y);
  kart.idx = near.index; kart.arc = near.arc; kart.lat = near.lat; kart.dist = near.dist;
  kart.totalArc = arc - (slot % 2) * 3;
  kart.lastArc = near.arc;
  kart.lap = 1;
}

// Grid order: rivals fill the front rows, you start last and hunt them down.
const GRID_ORDER = [6, 1, 2, 3, 4, 5, 7, 0];

function setupRace() {
  rng = makeRng(seed * 7919 + 13 + Math.floor(Math.random() * 0));
  G.karts = RACERS.map(makeKart);
  GRID_ORDER.forEach((kartIdx, slot) => placeOnGrid(G.karts[kartIdx], slot));
  G.boxes = [];
  for (const frac of ITEM_ROWS) {
    for (const lat of [-84, -42, 0, 42, 84]) {
      const p = pointAt(frac * TRACK.length, lat);
      G.boxes.push({ x: p.x, y: p.y, respawn: 0, phase: rng() * 9 });
    }
  }
  G.pads = BOOST_PADS.map((pad) => {
    const p = pointAt(pad.frac * TRACK.length, pad.lat);
    return { x: p.x, y: p.y, ang: p.ang, phase: rng() * 9 };
  });
  G.mines = []; G.gulls = []; G.particles = []; G.skids = [];
  G.raceTime = 0;
  G.message = ""; G.messageT = 0;
  G.results = [];
  updatePositions();
  snapCamera();
}

function startCountdown() {
  setupRace();
  G.mode = "countdown";
  G.countdown = 3.6;
  G.countShown = 4;
  announce("On the grid at Ember Atoll. Three laps, eight karts. Good luck!");
}

function announce(text) { statusEl.textContent = text; }
function banner(text, dur = 2.4) { G.message = text; G.messageT = dur; }

// ---------------------------------------------------------------- input
const keys = new Set();
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  audio.ensure();
  if (k === "m") { audio.setMuted(!audio.muted); banner(audio.muted ? "SOUND OFF" : "SOUND ON", 1.1); }
  if (k === "p" || k === "escape") {
    if (G.mode === "race" || G.mode === "countdown") G.mode = "pause";
    else if (G.mode === "pause") G.mode = G.raceTime > 0 || G.countdown <= 0 ? "race" : "countdown";
    else if (G.mode === "help") G.mode = "title";
  }
  if (k === " " && G.mode === "race") useItem(player());
  if (k === "enter") {
    if (G.mode === "title") startCountdown();
    else if (G.mode === "finish") startCountdown();
    else if (G.mode === "help") G.mode = "title";
  }
  if (k === "h" && G.mode === "title") G.mode = "help";
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());

function viewTransform() {
  const scale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
  return {
    scale,
    ox: (canvas.width - VIEW_W * scale) / 2,
    oy: (canvas.height - VIEW_H * scale) / 2,
  };
}
canvas.addEventListener("pointermove", (e) => {
  const r = canvas.getBoundingClientRect();
  const { scale, ox, oy } = viewTransform();
  G.mouse.x = ((e.clientX - r.left) * (canvas.width / r.width) - ox) / scale;
  G.mouse.y = ((e.clientY - r.top) * (canvas.height / r.height) - oy) / scale;
});
canvas.addEventListener("pointerdown", (e) => {
  audio.ensure();
  canvas.dispatchEvent(new PointerEvent("pointermove", e));
  for (const b of G.buttons) {
    if (G.mouse.x >= b.x && G.mouse.x <= b.x + b.w && G.mouse.y >= b.y && G.mouse.y <= b.y + b.h) {
      audio.click();
      b.action();
      return;
    }
  }
  if (G.mode === "race") useItem(player());
});

function playerInput() {
  const up = keys.has("arrowup") || keys.has("w");
  const down = keys.has("arrowdown") || keys.has("s");
  const left = keys.has("arrowleft") || keys.has("a");
  const right = keys.has("arrowright") || keys.has("d");
  return {
    throttle: up ? 1 : down ? -1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    drift: keys.has("shift"),
  };
}

// ---------------------------------------------------------------- items
function grantItem(kart) {
  // Racers further back draw stronger items.
  const pos = kart.position;
  const table = pos <= 2
    ? [["boost", 30], ["shield", 30], ["coconut", 32], ["gull", 8]]
    : pos <= 5
      ? [["boost", 34], ["shield", 24], ["coconut", 24], ["gull", 18]]
      : [["boost", 42], ["shield", 16], ["coconut", 14], ["gull", 28]];
  let roll = rng() * 100;
  for (const [key, w] of table) {
    if ((roll -= w) <= 0) return key;
  }
  return "boost";
}

function useItem(kart) {
  if (!kart.item || kart.spinT > 0 || kart.finished) return;
  const item = kart.item;
  kart.item = null;
  if (item === "boost") {
    kart.boostT = Math.max(kart.boostT, 1.7);
    burst(kart.x, kart.y, "#ffb703", 16, 190);
    if (kart.isPlayer) audio.boost();
  } else if (item === "shield") {
    kart.shieldT = 9;
    burst(kart.x, kart.y, "#48cae4", 18, 150);
    if (kart.isPlayer) audio.shield();
  } else if (item === "coconut") {
    const bx = kart.x - Math.cos(kart.ang) * 44;
    const by = kart.y - Math.sin(kart.ang) * 44;
    G.mines.push({ x: bx, y: by, age: 0, owner: kart });
    if (kart.isPlayer) audio.drop();
  } else if (item === "gull") {
    // Seeks the kart directly ahead in the standings.
    const ahead = G.karts
      .filter((k) => k !== kart && !k.finished && k.totalArc > kart.totalArc)
      .sort((a, b) => a.totalArc - b.totalArc)[0] || null;
    G.gulls.push({
      x: kart.x + Math.cos(kart.ang) * 40, y: kart.y + Math.sin(kart.ang) * 40,
      ang: kart.ang, speed: 560, target: ahead, owner: kart, life: 9,
    });
    if (kart.isPlayer) audio.gull();
  }
}

function hitKart(kart, source) {
  if (kart.finished) return;
  if (kart.shieldT > 0) {
    kart.shieldT = 0;
    burst(kart.x, kart.y, "#caf0f8", 22, 220);
    if (kart.isPlayer) { audio.shieldBlock(); banner("TIDE BUBBLE SAVED YOU!", 1.6); }
    return;
  }
  kart.spinT = 1.15;
  kart.hop = 1;
  kart.boostT = 0;
  kart.drifting = false;
  kart.driftCharge = 0;
  burst(kart.x, kart.y, "#ffd166", 20, 240);
  if (kart.isPlayer) {
    audio.spinOut();
    G.shake = 9;
    banner(source === "gull" ? "SEAGULL STRIKE!" : "COCONUT CRASH!", 1.8);
  }
}

function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = speed * (0.3 + rng() * 0.7);
    G.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.45 + rng() * 0.5, age: 0, color, size: 2.5 + rng() * 4, grav: 0,
    });
  }
}

function confetti(x, y, n) {
  const colors = ["#ef476f", "#ffd166", "#06d6a0", "#118ab2", "#c77dff", "#ffffff"];
  for (let i = 0; i < n; i++) {
    G.particles.push({
      x: x + (rng() - 0.5) * 260, y: y - 40 - rng() * 120,
      vx: (rng() - 0.5) * 130, vy: 40 + rng() * 130,
      life: 1.6 + rng() * 1.4, age: 0,
      color: colors[Math.floor(rng() * colors.length)],
      size: 4 + rng() * 5, grav: 55, spin: rng() * 9,
    });
  }
}

// ---------------------------------------------------------------- driving
const PLAYER_TOP = 472;

function driveKart(kart, input, dt) {
  const fx = Math.cos(kart.ang), fy = Math.sin(kart.ang);
  let fwd = kart.vx * fx + kart.vy * fy;
  let lat = -kart.vx * fy + kart.vy * fx;
  kart.speed = fwd;

  const onAsphalt = kart.dist <= TRACK_HALF + KERB;
  const onGrass = !onAsphalt && kart.dist <= TRACK_HALF + 155;
  kart.offroad = !onAsphalt;

  let top = (kart.isPlayer ? PLAYER_TOP : PLAYER_TOP * kart.skill);
  if (!kart.isPlayer) {
    // Gentle rubber-banding keeps the pack honest but beatable.
    const gap = player().totalArc - kart.totalArc;
    if (gap > 700) top *= 1.045;
    else if (gap < -900) top *= 0.965;
  }
  if (kart.boostT > 0) top = Math.max(top, 628);
  if (onGrass) top = Math.min(top, 248);
  else if (!onAsphalt) top = Math.min(top, 196);

  const canDrive = kart.spinT <= 0 && !kart.finished;
  const throttle = canDrive ? input.throttle : 0;
  const steer = canDrive ? input.steer : 0;
  kart.steerVis += (steer - kart.steerVis) * Math.min(1, dt * 12);

  // Drift: hold shift and steer at speed; charge builds, release to boost.
  const wantDrift = canDrive && input.drift && steer !== 0 && fwd > 250 && onAsphalt;
  if (wantDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftDir = steer;
    kart.driftCharge = 0;
    kart.driftTier = 0;
  }
  if (kart.drifting) {
    if (!input.drift || fwd < 170 || kart.spinT > 0) {
      if (kart.driftTier > 0 && canDrive) {
        kart.boostT = Math.max(kart.boostT, kart.driftTier === 2 ? 1.35 : 0.75);
        if (kart.isPlayer) audio.boost();
        burst(kart.x, kart.y, kart.driftTier === 2 ? "#ff8fa3" : "#48cae4", 14, 170);
      }
      kart.drifting = false;
      kart.driftCharge = 0;
      kart.driftTier = 0;
    } else {
      kart.driftCharge += dt * (steer === kart.driftDir ? 1 : 0.45);
      const tier = kart.driftCharge > 1.35 ? 2 : kart.driftCharge > 0.65 ? 1 : 0;
      if (tier > kart.driftTier) {
        kart.driftTier = tier;
        if (kart.isPlayer) audio.driftCharge(tier);
      }
      // Coloured sparks off the rear tyres.
      const sparkColor = kart.driftTier === 2 ? "#ff8fa3" : kart.driftTier === 1 ? "#48cae4" : "#ffe66d";
      for (const side of [-1, 1]) {
        G.particles.push({
          x: kart.x - fx * 18 - fy * side * 18, y: kart.y - fy * 18 + fx * side * 18,
          vx: -fx * 90 + (rng() - 0.5) * 120, vy: -fy * 90 + (rng() - 0.5) * 120,
          life: 0.32, age: 0, color: sparkColor, size: 3.2, grav: 0,
        });
      }
    }
  }

  // Steering: sharper while drifting, gentle at a crawl, reversed in reverse.
  const speedFactor = Math.min(1, Math.abs(fwd) / 190);
  let turn = steer * 2.55 * speedFactor;
  if (kart.drifting) turn = kart.driftDir * 2.35 * speedFactor + steer * 0.85 * speedFactor;
  if (fwd < -8) turn = -turn;
  kart.ang += turn * dt;

  // Engine, brake/reverse and drag along the facing.
  const accel = kart.boostT > 0 ? 560 : 385;
  if (throttle > 0) fwd += accel * dt * (fwd < top ? 1 : 0.12);
  else if (throttle < 0) fwd += (fwd > 24 ? -640 : -300) * dt;
  else fwd -= fwd * 0.55 * dt;
  if (fwd > top) fwd -= (fwd - top) * Math.min(1, dt * (kart.boostT > 0 ? 0.7 : 2.4));
  if (fwd < -168) fwd = -168;
  if (kart.spinT > 0) fwd -= fwd * 2.6 * dt;
  if (kart.finished) fwd -= fwd * 0.8 * dt;

  // Lateral grip: low while drifting, so the kart slides through corners.
  const grip = kart.drifting ? 2.1 : 9.5;
  lat -= lat * Math.min(1, grip * dt);

  const nfx = Math.cos(kart.ang), nfy = Math.sin(kart.ang);
  kart.vx = nfx * fwd - nfy * lat;
  kart.vy = nfy * fwd + nfx * lat;
  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.speed = fwd;

  // The sea is a wall of splash: never let a kart leave the island.
  const near = nearestOnTrack(kart.x, kart.y, kart.idx);
  kart.idx = near.index; kart.arc = near.arc; kart.lat = near.lat; kart.dist = near.dist;
  if (near.dist > TRACK_HALF + 218) {
    const p = TRACK.pts[near.index];
    const dx = kart.x - p.x, dy = kart.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    kart.x = p.x + (dx / d) * (TRACK_HALF + 218);
    kart.y = p.y + (dy / d) * (TRACK_HALF + 218);
    kart.vx *= 0.4; kart.vy *= 0.4;
    if (kart.isPlayer && Math.abs(fwd) > 120) burst(kart.x, kart.y, "#caf0f8", 12, 190);
  }

  // Lap progress from unwrapped arc movement.
  let delta = near.arc - kart.lastArc;
  if (delta > TRACK.length / 2) delta -= TRACK.length;
  if (delta < -TRACK.length / 2) delta += TRACK.length;
  kart.lastArc = near.arc;
  const before = kart.totalArc;
  kart.totalArc += delta;
  handleLapCrossing(kart, before);

  // Skid marks and offroad dust.
  if ((kart.drifting || Math.abs(lat) > 150) && Math.abs(fwd) > 200) {
    G.skids.push({
      x: kart.x - nfx * 17, y: kart.y - nfy * 17, ang: kart.ang, age: 0,
    });
    if (G.skids.length > 900) G.skids.splice(0, G.skids.length - 900);
  }
  if (kart.offroad && Math.abs(fwd) > 150 && rng() < 0.55) {
    G.particles.push({
      x: kart.x - nfx * 20, y: kart.y - nfy * 20,
      vx: -nfx * 60 + (rng() - 0.5) * 70, vy: -nfy * 60 + (rng() - 0.5) * 70,
      life: 0.55, age: 0, color: onGrass ? "#8fce6e" : "#e8c87e", size: 4.4, grav: 0,
    });
  }
  if (kart.boostT > 0 && rng() < 0.8) {
    G.particles.push({
      x: kart.x - nfx * 30, y: kart.y - nfy * 30,
      vx: -nfx * 210 + (rng() - 0.5) * 60, vy: -nfy * 210 + (rng() - 0.5) * 60,
      life: 0.3, age: 0, color: rng() < 0.5 ? "#ffb703" : "#fb8500", size: 4.6, grav: 0,
    });
  }
}

function handleLapCrossing(kart, before) {
  const L = TRACK.length;
  for (let lapLine = 0; lapLine <= TOTAL_LAPS; lapLine++) {
    const at = lapLine * L;
    if (before < at && kart.totalArc >= at) {
      if (lapLine === 0) {
        kart.lapStart = G.raceTime;
        kart.lap = 1;
      } else if (lapLine < TOTAL_LAPS) {
        const lapTime = G.raceTime - (kart.lapStart ?? G.raceTime);
        kart.lapTimes.push(lapTime);
        if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
        kart.lapStart = G.raceTime;
        kart.lap = lapLine + 1;
        if (kart.isPlayer) {
          if (kart.lap === TOTAL_LAPS) {
            banner("FINAL LAP!", 2.6);
            audio.lap(true);
          } else {
            banner(`LAP ${kart.lap} / ${TOTAL_LAPS}   ·   ${fmtTime(lapTime)}`, 2.2);
            audio.lap(false);
          }
          announce(`Lap ${kart.lap} of ${TOTAL_LAPS}. Position ${kart.position} of 8.`);
        }
      } else if (!kart.finished) {
        const lapTime = G.raceTime - (kart.lapStart ?? G.raceTime);
        kart.lapTimes.push(lapTime);
        if (!kart.bestLap || lapTime < kart.bestLap) kart.bestLap = lapTime;
        kart.finished = true;
        kart.finishTime = G.raceTime;
        kart.lap = TOTAL_LAPS;
        if (kart.isPlayer) finishRace();
      }
    }
  }
}

function aiInput(kart, dt) {
  const lookahead = 130 + Math.max(0, kart.speed) * 0.62;
  // Racing line: drift toward the inside of the coming bend, wander a little,
  // and swerve around coconut mines sitting on the road ahead.
  const aheadPt = pointAt(kart.arc + lookahead * 1.5, 0);
  let lane = Math.sin(G.raceTime * 0.35 + kart.lanePhase) * 30
    - Math.sign(aheadPt.curve) * Math.min(56, Math.abs(aheadPt.curve) * 70);
  for (const mine of G.mines) {
    const dx = mine.x - kart.x, dy = mine.y - kart.y;
    const along = dx * Math.cos(kart.ang) + dy * Math.sin(kart.ang);
    const side = -dx * Math.sin(kart.ang) + dy * Math.cos(kart.ang);
    if (along > 30 && along < 210 && Math.abs(side) < 52) lane += side > 0 ? -74 : 74;
  }
  lane = Math.max(-82, Math.min(82, lane));
  kart.lane += (lane - kart.lane) * Math.min(1, dt * 2.2);
  const target = pointAt(kart.arc + lookahead, kart.lane);
  let diff = Math.atan2(target.y - kart.y, target.x - kart.x) - kart.ang;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  const steer = Math.max(-1, Math.min(1, diff * 2.6));

  // Brake for the sharpest bend in the next stretch of road.
  let worst = 0;
  for (let d = 90; d < 560; d += 70) {
    const c = Math.abs(pointAt(kart.arc + d, 0).curve);
    if (c > worst) worst = c;
  }
  const cornerSpeed = PLAYER_TOP * kart.skill * Math.max(0.40, 1.12 - worst * 0.78);
  const throttle = kart.speed < cornerSpeed + 26 ? 1 : kart.speed > cornerSpeed + 95 ? -1 : 0;
  const drift = Math.abs(diff) > 0.42 && kart.speed > 320 && kart.dist <= TRACK_HALF + KERB;

  // Spend items with a little showmanship.
  if (kart.item && kart.spinT <= 0 && !kart.finished) {
    kart.itemTimer -= dt;
    const straight = worst < 0.30;
    if (kart.itemTimer <= 0 && (kart.item !== "boost" || straight)) {
      useItem(kart);
      kart.itemTimer = 2.5 + rng() * 3;
    }
  }
  return { throttle, steer, drift };
}

function updatePositions() {
  const sorted = [...G.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalArc - a.totalArc;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  return sorted;
}

function finishRace() {
  const p = player();
  updatePositions();
  G.playerFinishPos = p.position;
  // Project the rest of the field home by pace so the table is complete.
  G.results = updatePositions().map((kart) => {
    let total = kart.finishTime;
    if (total == null) {
      const remaining = TOTAL_LAPS * TRACK.length - kart.totalArc;
      const pace = Math.max(240, kart.totalArc / Math.max(1, G.raceTime));
      total = G.raceTime + remaining / pace;
    }
    return { kart, total, projected: kart.finishTime == null };
  }).sort((a, b) => a.total - b.total);
  G.results.forEach((r, i) => { r.kart.position = i + 1; });
  G.playerFinishPos = p.position;
  if (!G.bestTotal || p.finishTime < G.bestTotal) {
    G.bestTotal = p.finishTime;
    localStorage.setItem("ember-atoll-best", String(p.finishTime));
  }
  G.mode = "finish";
  confetti(p.x, p.y, 130);
  audio.fanfare(p.position === 1);
  announce(`Finished ${ordinal(p.position)} of 8 in ${fmtTime(p.finishTime)}.`);
}

function ordinal(n) {
  return n + (["th", "st", "nd", "rd"][n % 10 > 3 || (n % 100 >= 11 && n % 100 <= 13) ? 0 : n % 10] || "th");
}

// ---------------------------------------------------------------- update
function update(dt) {
  G.time += dt;
  if (G.messageT > 0) G.messageT -= dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 26);
  for (const part of G.particles) {
    part.age += dt;
    part.x += part.vx * dt;
    part.y += part.vy * dt + (part.grav || 0) * part.age * dt;
    part.vx *= 1 - dt * 1.6;
    part.vy *= 1 - dt * 1.6;
  }
  G.particles = G.particles.filter((p) => p.age < p.life);
  for (const skid of G.skids) skid.age += dt;
  G.skids = G.skids.filter((s) => s.age < 7);
  for (const box of G.boxes) if (box.respawn > 0) box.respawn -= dt;

  if (G.mode === "countdown") {
    G.countdown -= dt;
    const shown = Math.ceil(G.countdown - 0.6);
    if (shown !== G.countShown && shown >= 0 && shown <= 3) {
      G.countShown = shown;
      audio.countBeep(shown === 0);
      if (shown === 0) {
        G.mode = "race";
        banner("GO!", 1.1);
        announce("Go! Race started.");
      }
    }
    // Revving on the grid: little hops while the lights count down.
    for (const kart of G.karts) kart.hop = Math.max(0, Math.sin(G.time * 17 + kart.wobble)) * 0.12;
    updateCamera(dt);
    audio.update(dt, 0.06, false, false, true);
    return;
  }
  if (G.mode !== "race" && G.mode !== "finish") {
    audio.update(dt, 0, false, false, false);
    return;
  }

  if (G.mode === "race") G.raceTime += dt;
  const input = playerInput();
  for (const kart of G.karts) {
    if (kart.boostT > 0) kart.boostT -= dt;
    if (kart.shieldT > 0) kart.shieldT -= dt;
    if (kart.padCooldown > 0) kart.padCooldown -= dt;
    if (kart.spinT > 0) {
      kart.spinT -= dt;
      kart.spinVisual += dt * 11;
      if (kart.spinT <= 0) kart.spinVisual = 0;
    }
    kart.hop = Math.max(0, kart.hop - dt * 2.4);
    // Item roulette spins, then lands.
    if (kart.roulette > 0) {
      kart.roulette -= dt;
      kart.rouletteTick -= dt;
      if (kart.rouletteTick <= 0) {
        kart.rouletteTick = 0.09;
        kart.rouletteItem = ITEM_KEYS[Math.floor(rng() * ITEM_KEYS.length)];
        if (kart.isPlayer) audio.rouletteTick();
      }
      if (kart.roulette <= 0) {
        kart.item = grantItem(kart);
        kart.itemTimer = 1.2 + rng() * 2.6;
        if (kart.isPlayer) {
          audio.itemReady();
          banner(ITEMS[kart.item].label + "  —  SPACE TO USE", 1.5);
        }
      }
    }
    const controls = kart.isPlayer
      ? (G.mode === "finish" ? { throttle: 0, steer: 0, drift: false } : input)
      : aiInput(kart, dt);
    driveKart(kart, controls, dt);
  }

  // Kart-on-kart contact: shove apart, boosted karts bully through.
  for (let i = 0; i < G.karts.length; i++) {
    for (let j = i + 1; j < G.karts.length; j++) {
      const a = G.karts[i], b = G.karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.01 && d < 52) {
        const push = (52 - d) / 2;
        const nx = dx / d, ny = dy / d;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          a.vx += nx * rel * 0.55; a.vy += ny * rel * 0.55;
          b.vx -= nx * rel * 0.55; b.vy -= ny * rel * 0.55;
          if (a.isPlayer || b.isPlayer) { audio.bonk(); G.shake = Math.max(G.shake, 3.5); }
        }
        if (a.boostT > 0 && b.boostT <= 0 && b.spinT <= 0 && a.speed > 430) hitKart(b, "bump");
        if (b.boostT > 0 && a.boostT <= 0 && a.spinT <= 0 && b.speed > 430) hitKart(a, "bump");
      }
    }
  }

  // Item crates and boost pads.
  for (const kart of G.karts) {
    if (kart.finished) continue;
    if (!kart.item && kart.roulette <= 0) {
      for (const box of G.boxes) {
        if (box.respawn > 0) continue;
        if (Math.hypot(kart.x - box.x, kart.y - box.y) < 40) {
          box.respawn = 6;
          kart.roulette = 0.95;
          kart.rouletteItem = "boost";
          burst(box.x, box.y, "#ffd166", 16, 200);
          if (kart.isPlayer) audio.pickup();
          break;
        }
      }
    }
    if (kart.padCooldown <= 0 && kart.spinT <= 0) {
      for (const pad of G.pads) {
        if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < 48) {
          kart.boostT = Math.max(kart.boostT, 1.05);
          kart.padCooldown = 1.6;
          if (kart.isPlayer) audio.boost();
          break;
        }
      }
    }
  }

  // Coconut mines.
  for (const mine of G.mines) mine.age += dt;
  G.mines = G.mines.filter((mine) => {
    if (mine.age > 45) return false;
    for (const kart of G.karts) {
      if (kart === mine.owner && mine.age < 1.4) continue;
      if (Math.hypot(kart.x - mine.x, kart.y - mine.y) < 36) {
        hitKart(kart, "coconut");
        burst(mine.x, mine.y, "#b08968", 18, 220);
        return false;
      }
    }
    return true;
  });

  // Seagull seekers home in on their target.
  G.gulls = G.gulls.filter((gull) => {
    gull.life -= dt;
    if (gull.life <= 0) return false;
    if (!gull.target || gull.target.finished) {
      gull.target = G.karts
        .filter((k) => k !== gull.owner && !k.finished && k.totalArc > gull.owner.totalArc)
        .sort((a, b) => a.totalArc - b.totalArc)[0] || null;
      if (!gull.target) return false;
    }
    const t = gull.target;
    const want = Math.atan2(t.y - gull.y, t.x - gull.x);
    let diff = want - gull.ang;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    gull.ang += Math.max(-2.9 * dt, Math.min(2.9 * dt, diff));
    gull.x += Math.cos(gull.ang) * gull.speed * dt;
    gull.y += Math.sin(gull.ang) * gull.speed * dt;
    if (rng() < 0.5) {
      G.particles.push({
        x: gull.x, y: gull.y, vx: (rng() - 0.5) * 40, vy: 24,
        life: 0.5, age: 0, color: "#ffffff", size: 3, grav: 30,
      });
    }
    if (Math.hypot(t.x - gull.x, t.y - gull.y) < 40) {
      hitKart(t, "gull");
      burst(gull.x, gull.y, "#ffffff", 18, 210);
      return false;
    }
    return true;
  });

  updatePositions();
  const p = player();
  if (G.mode === "race" && p.speed < -40 && p.totalArc > 60) {
    p.wrongWay += dt;
    if (p.wrongWay > 1.2 && G.messageT <= 0) banner("WRONG WAY!", 1.2);
  } else p.wrongWay = 0;

  updateCamera(dt);
  audio.update(
    dt,
    Math.min(1, Math.abs(p.speed) / 628),
    p.drifting,
    p.boostT > 0,
    G.mode === "race",
  );
}

function snapCamera() {
  const p = player();
  if (!p) return;
  G.cam.x = p.x + Math.cos(p.ang) * 90;
  G.cam.y = p.y + Math.sin(p.ang) * 90;
  G.cam.zoom = 0.86;
}

function updateCamera(dt) {
  const p = player();
  if (!p) return;
  const look = 90 + Math.abs(p.speed) * 0.16;
  const tx = p.x + Math.cos(p.ang) * look + p.vx * 0.14;
  const ty = p.y + Math.sin(p.ang) * look + p.vy * 0.14;
  const k = Math.min(1, dt * 4.2);
  G.cam.x += (tx - G.cam.x) * k;
  G.cam.y += (ty - G.cam.y) * k;
  const targetZoom = G.mode === "countdown" ? 0.80 : 0.90 - Math.min(0.13, Math.abs(p.speed) / 628 * 0.13);
  G.cam.zoom += (targetZoom - G.cam.zoom) * Math.min(1, dt * 2.4);
}

// ---------------------------------------------------------------- drawing
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function panel(x, y, w, h, fill = "rgba(10,38,54,0.82)") {
  ctx.fillStyle = fill;
  roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = "rgba(255,209,102,0.55)";
  ctx.lineWidth = 2; ctx.stroke();
}
function text(str, x, y, size, color = "#ffffff", align = "left", weight = 800) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(str, x, y);
}
function outlinedText(str, x, y, size, color, align = "center") {
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(4, size / 9);
  ctx.strokeStyle = "rgba(8,32,46,0.88)";
  ctx.lineJoin = "round";
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function drawWorld() {
  const { cam } = G;
  const shakeX = G.shake ? (rng() - 0.5) * G.shake : 0;
  const shakeY = G.shake ? (rng() - 0.5) * G.shake : 0;
  ctx.save();
  ctx.translate(VIEW_W / 2 + shakeX, VIEW_H / 2 + shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  // Only the visible slice of the pre-painted island.
  const vw = VIEW_W / cam.zoom + 80, vh = VIEW_H / cam.zoom + 80;
  const sx = Math.max(0, cam.x - vw / 2), sy = Math.max(0, cam.y - vh / 2);
  const sw = Math.min(WORLD.w - sx, vw), sh = Math.min(WORLD.h - sy, vh);
  ctx.fillStyle = "#063d5c";
  ctx.fillRect(cam.x - vw / 2, cam.y - vh / 2, vw, vh);
  if (sw > 0 && sh > 0) ctx.drawImage(island, sx, sy, sw, sh, sx, sy, sw, sh);

  // Skid marks under everything that moves.
  for (const skid of G.skids) {
    ctx.save();
    ctx.translate(skid.x, skid.y);
    ctx.rotate(skid.ang);
    ctx.fillStyle = `rgba(16,20,26,${0.34 * (1 - skid.age / 7)})`;
    ctx.fillRect(-13, -21, 26, 7);
    ctx.fillRect(-13, 14, 26, 7);
    ctx.restore();
  }
  for (const pad of G.pads) drawBoostPad(ctx, pad, G.time);
  for (const mine of G.mines) drawCoconut(ctx, mine, G.time);
  for (const box of G.boxes) drawItemBox(ctx, box, G.time);

  // Karts sorted by y so overlaps read naturally; name tags for rivals.
  const sorted = [...G.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) {
    drawKart(ctx, kart, G.time);
    if (!kart.isPlayer && (G.mode === "race" || G.mode === "countdown" || G.shotFrozen)) {
      ctx.font = "800 15px system-ui, sans-serif";
      const w = ctx.measureText(kart.name).width + 16;
      ctx.fillStyle = "rgba(8,32,46,0.62)";
      roundRect(kart.x - w / 2, kart.y - 58, w, 21, 10); ctx.fill();
      text(kart.name, kart.x, kart.y - 47, 14, "#ffffff", "center", 800);
    }
  }
  // Bouncing marker over your kart so you never lose yourself in the pack.
  const p = player();
  if (p && (G.mode === "race" || G.mode === "countdown" || G.shotFrozen)) {
    const bob = Math.sin(G.time * 5) * 5;
    ctx.fillStyle = "#ffd166";
    ctx.strokeStyle = "rgba(8,32,46,0.8)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 52 + bob);
    ctx.lineTo(p.x - 13, p.y - 76 + bob);
    ctx.lineTo(p.x + 13, p.y - 76 + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  for (const gull of G.gulls) drawSeagull(ctx, gull, G.time);
  drawGantry(ctx, G.time);

  for (const part of G.particles) {
    const fade = 1 - part.age / part.life;
    ctx.save();
    ctx.globalAlpha = Math.max(0, fade);
    ctx.translate(part.x, part.y);
    if (part.spin) ctx.rotate(part.spin + part.age * 7);
    ctx.fillStyle = part.color;
    ctx.fillRect(-part.size / 2, -part.size / 2, part.size, part.size * 0.72);
    ctx.restore();
  }
  ctx.restore();

  // Soft vignette to seat the HUD.
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.52, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.98);
  vig.addColorStop(0, "rgba(4,24,36,0)");
  vig.addColorStop(1, "rgba(4,24,36,0.34)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawMinimap(x, y, w, h) {
  panel(x, y, w, h, "rgba(8,38,54,0.78)");
  const pad = 16;
  const sx = (w - pad * 2) / WORLD.w, sy = (h - pad * 2) / WORLD.h;
  const s = Math.min(sx, sy);
  const ox = x + (w - WORLD.w * s) / 2, oy = y + (h - WORLD.h * s) / 2;
  ctx.beginPath();
  TRACK.pts.forEach((pt, i) => {
    const px = ox + pt.x * s, py = oy + pt.y * s;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 9; ctx.lineJoin = "round"; ctx.stroke();
  ctx.strokeStyle = "#e8f6ff";
  ctx.lineWidth = 3.4; ctx.stroke();
  const start = pointAt(0, 0);
  ctx.fillStyle = "#ffd166";
  ctx.fillRect(ox + start.x * s - 4, oy + start.y * s - 4, 8, 8);
  for (const kart of G.karts) {
    ctx.fillStyle = kart.scheme.body;
    ctx.beginPath();
    ctx.arc(ox + kart.x * s, oy + kart.y * s, kart.isPlayer ? 6.4 : 4.6, 0, Math.PI * 2);
    ctx.fill();
    if (kart.isPlayer) {
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.4; ctx.stroke();
    }
  }
}

function drawItemSlot(x, y) {
  const p = player();
  panel(x, y, 108, 108, "rgba(8,38,54,0.85)");
  text("ITEM", x + 54, y + 17, 14, "#ffd166", "center", 900);
  const key = p.roulette > 0 ? p.rouletteItem : p.item;
  if (key) {
    const item = ITEMS[key];
    const pulse = p.roulette > 0 ? 1 + Math.sin(G.time * 26) * 0.08 : 1 + Math.sin(G.time * 4) * 0.04;
    ctx.save();
    ctx.translate(x + 54, y + 56);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = item.color;
    ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = 3; ctx.stroke();
    text(item.icon, 0, 1, 30, key === "gull" || key === "shield" ? "#173f5c" : "#ffffff", "center", 900);
    ctx.restore();
    text(p.roulette > 0 ? "···" : item.label, x + 54, y + 95, 12.5, "#ffffff", "center", 800);
  } else {
    text("?", x + 54, y + 58, 40, "rgba(255,255,255,0.35)", "center", 900);
    text("GRAB A CRATE", x + 54, y + 95, 11.5, "rgba(255,255,255,0.6)", "center", 700);
  }
}

function drawSpeedo(x, y) {
  const p = player();
  const kmh = Math.round(Math.abs(p.speed) * 0.32);
  panel(x, y, 196, 108, "rgba(8,38,54,0.85)");
  // Arc gauge.
  const cx = x + 58, cy = y + 62, r = 40;
  const frac = Math.min(1, Math.abs(p.speed) / 628);
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 10; ctx.lineCap = "round";
  ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * 2.22); ctx.stroke();
  ctx.strokeStyle = p.boostT > 0 ? "#fb8500" : frac > 0.78 ? "#ffd166" : "#06d6a0";
  ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * frac)); ctx.stroke();
  const na = Math.PI * (0.78 + 1.44 * frac);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 8), cy + Math.sin(na) * (r - 8));
  ctx.stroke();
  text(String(kmh), x + 138, y + 44, 42, "#ffffff", "center", 900);
  text("km/h", x + 138, y + 76, 15, "#9fd8e8", "center", 700);
  if (p.drifting || p.driftTier > 0) {
    text(p.driftTier === 2 ? "DRIFT MAX!" : p.driftTier === 1 ? "DRIFT READY" : "DRIFTING…",
      x + 98, y + 96, 13, p.driftTier === 2 ? "#ff8fa3" : "#48cae4", "center", 900);
  } else if (p.offroad && Math.abs(p.speed) > 60) {
    text("OFF TRACK!", x + 98, y + 96, 13, "#ffd166", "center", 900);
  }
}

function drawHud() {
  const p = player();
  if (!p) return;
  // Lap + position, top left — the two numbers a racer lives by.
  panel(18, 16, 252, 104);
  text("LAP", 38, 44, 19, "#ffd166", "left", 900);
  text(`${p.lap} / ${TOTAL_LAPS}`, 150, 46, 44, "#ffffff", "center", 900);
  text("POS", 38, 92, 19, "#ffd166", "left", 900);
  text(`${p.position}`, 118, 92, 40, p.position === 1 ? "#ffd166" : "#ffffff", "center", 900);
  text("/ 8", 168, 96, 22, "#9fd8e8", "left", 800);
  if (p.position === 1) text("★ LEADING", 196, 92, 15, "#ffd166", "left", 900);

  // Race clock, top centre.
  panel(VIEW_W / 2 - 132, 16, 264, 72);
  text(fmtTime(G.raceTime), VIEW_W / 2, 42, 34, "#ffffff", "center", 900);
  const lapInfo = p.bestLap
    ? `BEST LAP  ${fmtTime(p.bestLap)}`
    : p.lapStart != null ? `LAP TIME  ${fmtTime(G.raceTime - p.lapStart)}` : "EMBER ATOLL · 3 LAPS";
  text(lapInfo, VIEW_W / 2, 72, 14.5, "#9fd8e8", "center", 700);

  drawMinimap(VIEW_W - 252, 16, 234, 176);
  drawItemSlot(VIEW_W - 252, VIEW_H - 252);
  drawSpeedo(VIEW_W - 214, VIEW_H - 124);

  // Live standings, bottom left.
  const sorted = updatePositions();
  panel(18, VIEW_H - 262, 218, 244, "rgba(8,38,54,0.74)");
  text("STANDINGS", 36, VIEW_H - 238, 14, "#ffd166", "left", 900);
  sorted.forEach((kart, i) => {
    const y = VIEW_H - 210 + i * 24.5;
    if (kart.isPlayer) {
      ctx.fillStyle = "rgba(255,209,102,0.20)";
      roundRect(28, y - 11, 198, 22, 8); ctx.fill();
    }
    text(String(i + 1), 44, y, 16, "#9fd8e8", "center", 900);
    ctx.fillStyle = kart.scheme.body;
    ctx.beginPath(); ctx.arc(66, y, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.7)"; ctx.lineWidth = 1.6; ctx.stroke();
    text(kart.name, 82, y, 16, kart.isPlayer ? "#ffd166" : "#ffffff", "left", 800);
    const note = kart.finished ? "FIN" : kart.lap > 1 ? `L${kart.lap}` : "";
    if (note) text(note, 222, y, 13, "#9fd8e8", "right", 700);
  });

  if (G.raceTime < 14 && G.mode === "race") {
    panel(VIEW_W / 2 - 330, VIEW_H - 52, 660, 38, "rgba(8,38,54,0.66)");
    text("↑ drive · ←→ steer · SHIFT drift · SPACE item · P pause",
      VIEW_W / 2, VIEW_H - 33, 17, "#e8f6ff", "center", 700);
  }

  if (G.messageT > 0 && G.message) {
    const scaleIn = Math.min(1, (2.6 - G.messageT) * 5 + 0.4);
    ctx.save();
    ctx.translate(VIEW_W / 2, 152);
    ctx.scale(scaleIn, scaleIn);
    outlinedText(G.message, 0, 0, 46, "#ffd166");
    ctx.restore();
  }
}

function drawButton(x, y, w, h, label, action, primary = false) {
  const hover = G.mouse.x >= x && G.mouse.x <= x + w && G.mouse.y >= y && G.mouse.y <= y + h;
  ctx.fillStyle = primary ? (hover ? "#ffb703" : "#fb8500") : (hover ? "rgba(23,90,124,0.95)" : "rgba(10,52,74,0.92)");
  roundRect(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = primary ? "#ffe66d" : "rgba(255,209,102,0.65)";
  ctx.lineWidth = 2.4; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, 23, primary ? "#3d1e00" : "#ffffff", "center", 900);
  G.buttons.push({ x, y, w, h, action });
}

function drawTitle() {
  // The grid waits behind the title panel.
  const grad = ctx.createLinearGradient(0, 0, 620, 0);
  grad.addColorStop(0, "rgba(6,36,54,0.90)");
  grad.addColorStop(0.72, "rgba(6,36,54,0.78)");
  grad.addColorStop(1, "rgba(6,36,54,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 700, VIEW_H);
  text("EMBER ATOLL", 64, 108, 27, "#ffd166", "left", 900);
  outlinedText("GRAND PRIX", 62, 172, 84, "#ffffff", "left");
  text("Eight karts. Three laps. One volcano.", 66, 232, 24, "#caf0f8", "left", 700);
  text("You start last on the grid — drift the palm esses,", 66, 282, 20, "#e8f6ff", "left", 600);
  text("grab item crates, dodge coconut mines, and cross", 66, 310, 20, "#e8f6ff", "left", 600);
  text("the finish line first to take the Ember Cup.", 66, 338, 20, "#e8f6ff", "left", 600);
  if (G.bestTotal) {
    text(`★ Your best finish: ${fmtTime(G.bestTotal)}`, 66, 384, 20, "#ffd166", "left", 800);
  }
  drawButton(66, 424, 300, 64, "🏁  START RACE", () => startCountdown(), true);
  drawButton(66, 504, 300, 56, "HOW TO PLAY", () => { G.mode = "help"; });
  drawButton(66, 574, 300, 56, audio.muted ? "SOUND: OFF" : "SOUND: ON", () => {
    audio.ensure();
    audio.setMuted(!audio.muted);
  });
  text("ENTER to race · H for help · M for sound", 66, 672, 16, "rgba(232,246,255,0.75)", "left", 600);
}

function drawHelp() {
  ctx.fillStyle = "rgba(5,28,42,0.72)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(VIEW_W / 2 - 420, 56, 840, 608, "rgba(8,42,62,0.96)");
  outlinedText("HOW TO PLAY", VIEW_W / 2, 116, 48, "#ffd166");
  const lines = [
    ["↑ / W", "Accelerate"],
    ["↓ / S", "Brake, then reverse"],
    ["← → / A D", "Steer"],
    ["SHIFT (hold)", "Drift — hold through corners to charge, release for a boost"],
    ["SPACE / click", "Use your item"],
    ["P / ESC", "Pause        M — mute"],
  ];
  lines.forEach(([key, desc], i) => {
    const y = 182 + i * 40;
    ctx.fillStyle = "rgba(255,209,102,0.16)";
    roundRect(VIEW_W / 2 - 372, y - 17, 196, 34, 9); ctx.fill();
    text(key, VIEW_W / 2 - 274, y, 18, "#ffd166", "center", 900);
    text(desc, VIEW_W / 2 - 156, y, 19, "#ffffff", "left", 600);
  });
  text("ITEM CRATES", VIEW_W / 2 - 372, 448, 20, "#ffd166", "left", 900);
  const items = [
    ["▲", "#fb8500", "Ember Boost — a burst of flame speed"],
    ["●", "#48cae4", "Tide Bubble — a shield that blocks one hit"],
    ["✿", "#b08968", "Coconut Mine — dropped behind you, spins out rivals"],
    ["➤", "#ffffff", "Seagull Seeker — homes in on the kart ahead"],
  ];
  items.forEach(([icon, color, desc], i) => {
    const y = 486 + i * 38;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 346, y, 14, 0, Math.PI * 2); ctx.fill();
    text(icon, VIEW_W / 2 - 346, y + 1, 16, "#173f5c", "center", 900);
    text(desc, VIEW_W / 2 - 318, y, 19, "#e8f6ff", "left", 600);
  });
  text("Blue chevron pads boost you. Grass and sand slow you down. Three laps — first home wins.",
    VIEW_W / 2, 652 - 22, 17, "#9fd8e8", "center", 600);
  drawButton(VIEW_W - 240, 76, 150, 48, "← BACK", () => { G.mode = "title"; });
}

function drawPause() {
  ctx.fillStyle = "rgba(5,28,42,0.62)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(VIEW_W / 2 - 240, 170, 480, 380, "rgba(8,42,62,0.96)");
  outlinedText("PAUSED", VIEW_W / 2, 244, 56, "#ffffff");
  text(`Lap ${player().lap} / ${TOTAL_LAPS} · Position ${player().position} / 8 · ${fmtTime(G.raceTime)}`,
    VIEW_W / 2, 300, 20, "#caf0f8", "center", 700);
  drawButton(VIEW_W / 2 - 160, 340, 320, 60, "▶  RESUME", () => {
    G.mode = G.raceTime > 0 ? "race" : "countdown";
  }, true);
  drawButton(VIEW_W / 2 - 160, 416, 320, 56, "RESTART RACE", () => startCountdown());
  drawButton(VIEW_W / 2 - 160, 486, 320, 56, "QUIT TO TITLE", () => {
    setupRace();
    G.mode = "title";
  });
}

function drawFinish() {
  const p = player();
  ctx.fillStyle = "rgba(5,28,42,0.45)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(VIEW_W / 2 - 360, 44, 720, 632, "rgba(8,42,62,0.96)");
  const won = G.playerFinishPos === 1;
  outlinedText(won ? "🏆 EMBER CUP CHAMPION!" : `FINISHED ${ordinal(G.playerFinishPos).toUpperCase()}`,
    VIEW_W / 2, 108, won ? 50 : 56, won ? "#ffd166" : "#ffffff");
  text(won
    ? "First across the line — the atoll is yours."
    : `${G.results[0].kart.name} takes the cup. The grid awaits your revenge.`,
    VIEW_W / 2, 152, 20, "#caf0f8", "center", 700);
  text(`Your time ${fmtTime(p.finishTime)}   ·   Best lap ${fmtTime(p.bestLap)}` +
    (G.bestTotal ? `   ·   Best finish ${fmtTime(G.bestTotal)}` : ""),
    VIEW_W / 2, 186, 19, "#ffd166", "center", 800);
  G.results.forEach((r, i) => {
    const y = 238 + i * 42;
    if (r.kart.isPlayer) {
      ctx.fillStyle = "rgba(255,209,102,0.20)";
      roundRect(VIEW_W / 2 - 316, y - 19, 632, 38, 10); ctx.fill();
    }
    text(ordinal(i + 1), VIEW_W / 2 - 282, y, 21, i === 0 ? "#ffd166" : "#9fd8e8", "center", 900);
    ctx.fillStyle = r.kart.scheme.body;
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 228, y, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.75)"; ctx.lineWidth = 2; ctx.stroke();
    text(r.kart.name, VIEW_W / 2 - 204, y, 22, r.kart.isPlayer ? "#ffd166" : "#ffffff", "left", 800);
    text(fmtTime(r.total) + (r.projected ? "  (proj.)" : ""), VIEW_W / 2 + 300, y, 20, "#e8f6ff", "right", 700);
  });
  drawButton(VIEW_W / 2 - 330, 592, 310, 60, "🏁  RACE AGAIN", () => startCountdown(), true);
  drawButton(VIEW_W / 2 + 20, 592, 310, 60, "TITLE SCREEN", () => {
    setupRace();
    G.mode = "title";
  });
}

function drawCountdown() {
  const n = Math.ceil(G.countdown - 0.6);
  // Start lights.
  panel(VIEW_W / 2 - 150, 108, 300, 74, "rgba(8,32,46,0.88)");
  for (let i = 0; i < 3; i++) {
    const lit = n <= 3 - i;
    ctx.fillStyle = lit ? "#e63946" : "rgba(255,255,255,0.16)";
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 84 + i * 84, 145, 27, 0, Math.PI * 2); ctx.fill();
    if (lit) {
      ctx.strokeStyle = "rgba(255,120,130,0.8)"; ctx.lineWidth = 4; ctx.stroke();
    }
  }
  if (n >= 1 && n <= 3) {
    const frac = (G.countdown - 0.6) % 1;
    ctx.save();
    ctx.translate(VIEW_W / 2, 288);
    const s = 1.25 - frac * 0.25;
    ctx.scale(s, s);
    outlinedText(String(n), 0, 0, 150, "#ffffff");
    ctx.restore();
    text("GET READY…", VIEW_W / 2, 402, 30, "#ffd166", "center", 900);
  }
}

function draw() {
  const { scale, ox, oy } = viewTransform();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#04222f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
  G.buttons = [];
  drawWorld();
  if (G.mode === "title") drawTitle();
  else if (G.mode === "help") drawHelp();
  else {
    drawHud();
    if (G.mode === "countdown") drawCountdown();
    if (G.mode === "pause") drawPause();
    if (G.mode === "finish") drawFinish();
  }
}

// ---------------------------------------------------------------- shots
// Staged poses for screenshots (?shot=cover|grid|items|title&seed=1): real
// game state, frozen mid-action, so every screenshot is an honest render.
function placeKart(kart, arc, lat, speed, lap, totalArc) {
  const p = pointAt(arc, lat);
  kart.x = p.x; kart.y = p.y; kart.ang = p.ang;
  kart.vx = Math.cos(p.ang) * speed;
  kart.vy = Math.sin(p.ang) * speed;
  kart.speed = speed;
  const near = nearestOnTrack(p.x, p.y);
  kart.idx = near.index; kart.arc = near.arc; kart.lat = near.lat; kart.dist = near.dist;
  kart.lastArc = near.arc;
  kart.totalArc = totalArc;
  kart.lap = lap;
  kart.lapStart = 0;
}

function stageShot(name) {
  setupRace();
  G.shotFrozen = true;
  const L = TRACK.length;
  const byName = Object.fromEntries(G.karts.map((k) => [k.name, k]));
  if (name === "grid") {
    G.mode = "countdown";
    G.countdown = 2.55;   // shows "2" with two lights lit
    G.raceTime = 0;
    G.cam.x = 1010; G.cam.y = 1668; G.cam.zoom = 0.74;
  } else if (name === "cover") {
    // Lap 2, charging at the gantry in 3rd: finish line, item crates ahead,
    // a shielded rival, boost flames on your kart.
    G.mode = "race";
    G.raceTime = 47.382;
    placeKart(byName.EMBER, 305, -38, 452, 2, L + 305);
    placeKart(byName.MIRA, 165, 50, 448, 2, L + 165);
    placeKart(byName.YOU, -118, -30, 540, 2, L - 118);
    placeKart(byName.SOL, -238, 48, 455, 2, L - 238);
    placeKart(byName.VIOLET, -330, -58, 440, 2, L - 330);
    placeKart(byName.JUNIPER, -420, 30, 432, 2, L - 420);
    placeKart(byName.BRINE, -505, -20, 428, 2, L - 505);
    placeKart(byName.PEARL, -590, 56, 420, 2, L - 590);
    byName.YOU.boostT = 1.2;
    byName.YOU.item = "gull";
    byName.YOU.bestLap = 31.204;
    byName.MIRA.shieldT = 6;
    byName.SOL.steerVis = 0.5;
    G.message = "LAP 2 / 3";
    G.messageT = 2.4;
    G.cam.x = byName.YOU.x + 210; G.cam.y = byName.YOU.y - 26; G.cam.zoom = 0.80;
    for (let i = 0; i < 26; i++) {
      G.particles.push({
        x: byName.YOU.x - 40 - rng() * 130, y: byName.YOU.y + (rng() - 0.5) * 44,
        vx: -160, vy: (rng() - 0.5) * 40, life: 0.6, age: rng() * 0.4,
        color: rng() < 0.5 ? "#ffb703" : "#fb8500", size: 5, grav: 0,
      });
    }
    updatePositions();
  } else if (name === "items") {
    // Final lap in the palm esses: item crates across the road, your tide
    // bubble up, a seagull hunting the leader, coconut mines astern.
    G.mode = "race";
    G.raceTime = 83.917;
    const rowArc = ITEM_ROWS[3] * L;
    placeKart(byName.EMBER, rowArc + 330, -30, 446, 3, 2 * L + rowArc + 330);
    placeKart(byName.YOU, rowArc - 120, 26, 468, 3, 2 * L + rowArc - 120);
    placeKart(byName.MIRA, rowArc - 265, -52, 452, 3, 2 * L + rowArc - 265);
    placeKart(byName.SOL, rowArc - 390, 44, 438, 3, 2 * L + rowArc - 390);
    placeKart(byName.JUNIPER, rowArc - 520, -26, 430, 3, 2 * L + rowArc - 520);
    placeKart(byName.VIOLET, rowArc - 650, 58, 424, 3, 2 * L + rowArc - 650);
    placeKart(byName.BRINE, rowArc - 770, -44, 418, 3, 2 * L + rowArc - 770);
    placeKart(byName.PEARL, rowArc - 890, 18, 410, 3, 2 * L + rowArc - 890);
    byName.YOU.shieldT = 7;
    byName.YOU.item = "boost";
    byName.YOU.bestLap = 30.486;
    byName.MIRA.drifting = true;
    byName.MIRA.driftTier = 2;
    const gullAt = pointAt(rowArc + 150, -6);
    G.gulls.push({
      x: gullAt.x, y: gullAt.y, ang: gullAt.ang, speed: 560,
      target: byName.EMBER, owner: byName.YOU, life: 9,
    });
    for (const [arcOff, lat] of [[-210, 58], [-320, -64], [60, 70]]) {
      const mp = pointAt(rowArc + arcOff, lat);
      G.mines.push({ x: mp.x, y: mp.y, age: 2, owner: byName.MIRA });
    }
    G.message = "FINAL LAP!";
    G.messageT = 2.4;
    const you = byName.YOU;
    G.cam.x = you.x + Math.cos(you.ang) * 150;
    G.cam.y = you.y + Math.sin(you.ang) * 150;
    G.cam.zoom = 0.82;
    updatePositions();
  } else {
    // title
    G.mode = "title";
    G.cam.x = 920; G.cam.y = 1686; G.cam.zoom = 0.78;
  }
  G.time = 12.34;
  draw();
  window.__shotReady = true;
}

// ---------------------------------------------------------------- loop
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener("resize", resize);
resize();

setupRace();
G.mode = "title";
G.cam.x = 920; G.cam.y = 1686; G.cam.zoom = 0.78;

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (G.shotFrozen) { draw(); return; }
  // Fixed substeps keep kart physics stable at any refresh rate.
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const sub = dt / steps;
  for (let i = 0; i < steps; i++) update(sub);
  if (G.mode === "title" || G.mode === "help") {
    // Slow pan across the waiting grid behind the menus.
    G.cam.x = 980 + Math.sin(G.time * 0.11) * 150;
    G.cam.y = 1686 + Math.cos(G.time * 0.09) * 36;
    G.cam.zoom = 0.78;
  }
  draw();
}

if (SHOT) stageShot(SHOT);
requestAnimationFrame(frame);

// Small handle for automated playtests (read-only state + menu actions).
window.__ember = {
  get mode() { return G.mode; },
  get raceTime() { return G.raceTime; },
  player: () => {
    const p = player();
    return {
      x: p.x, y: p.y, ang: p.ang, speed: p.speed, lap: p.lap, position: p.position,
      item: p.item, totalArc: p.totalArc, finished: p.finished,
      finishTime: p.finishTime, bestLap: p.bestLap, dist: p.dist,
    };
  },
  karts: () => G.karts.map((k) => ({
    name: k.name, lap: k.lap, position: k.position, totalArc: k.totalArc,
    finished: k.finished, item: k.item,
  })),
  start: () => startCountdown(),
  useItem: () => useItem(player()),
  trackLength: TRACK.length,
};
