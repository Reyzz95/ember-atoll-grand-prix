// WebAudio synth for Ember Atoll: a puttering kart engine whose pitch follows
// speed, skid noise while drifting, item jingles, countdown beeps, a finish
// fanfare, and a breezy island marimba loop. Everything is oscillators and
// filtered noise; nothing is loaded.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.skid = null;
    this.musicTimer = 0;
    this.step = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startEngine();
    this.startSkid();
    return true;
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  }

  startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = "square";
    sub.frequency.value = 28;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter); sub.connect(filter);
    filter.connect(gain); gain.connect(this.master);
    osc.start(); sub.start();
    this.engine = { osc, sub, filter, gain };
  }

  startSkid() {
    const ctx = this.ctx;
    const len = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1400;
    filter.Q.value = 1.1;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start();
    this.skid = { filter, gain };
  }

  // Called every frame while racing: engine pitch/growl and tyre squeal.
  update(dt, speedRatio, drifting, boosting, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const e = this.engine;
    const base = 52 + speedRatio * 165 + (boosting ? 34 : 0);
    e.osc.frequency.setTargetAtTime(base, t, 0.05);
    e.sub.frequency.setTargetAtTime(base * 0.5, t, 0.05);
    e.filter.frequency.setTargetAtTime(360 + speedRatio * 1500, t, 0.08);
    e.gain.gain.setTargetAtTime(racing ? 0.028 + speedRatio * 0.035 : 0, t, 0.1);
    this.skid.gain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, t, 0.05);
    if (drifting) this.skid.filter.frequency.setTargetAtTime(1200 + speedRatio * 700, t, 0.05);
    this.musicTimer -= dt;
    if (racing && this.musicTimer <= 0) {
      this.musicTimer = 0.235;
      this.playStep(this.step++);
    }
  }

  tone(freq, dur, { type = "sine", vol = 0.16, slide = 0, delay = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise(dur, { freq = 900, vol = 0.16, delay = 0, slideTo = 0 } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const len = Math.ceil(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass"; filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(freq, t0);
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t0);
  }

  // Island marimba: a sunny pentatonic riff over a soft bass pulse.
  playStep(step) {
    const riff = [523.25, 0, 587.33, 659.25, 0, 783.99, 659.25, 587.33,
      523.25, 0, 440, 523.25, 587.33, 0, 659.25, 0,
      783.99, 0, 659.25, 587.33, 523.25, 587.33, 440, 0,
      392, 440, 523.25, 0, 587.33, 523.25, 0, 0];
    const bass = [130.81, 196, 146.83, 196];
    const note = riff[step % riff.length];
    if (note) this.tone(note, 0.34, { type: "triangle", vol: 0.055 });
    if (step % 8 === 0) this.tone(bass[(step / 8 | 0) % bass.length], 0.9, { type: "sine", vol: 0.075 });
    if (step % 4 === 2) this.noise(0.05, { freq: 5200, vol: 0.012 });
  }

  countBeep(final) {
    this.tone(final ? 880 : 440, final ? 0.55 : 0.22, { type: "square", vol: 0.11 });
  }
  pickup() {
    [659.25, 783.99, 1046.5].forEach((f, i) =>
      this.tone(f, 0.22, { type: "triangle", vol: 0.14, delay: i * 0.07 }));
  }
  rouletteTick() { this.tone(1180, 0.05, { type: "square", vol: 0.045 }); }
  itemReady() { this.tone(1318.5, 0.3, { type: "triangle", vol: 0.15 }); }
  boost() {
    this.noise(0.65, { freq: 500, slideTo: 2600, vol: 0.20 });
    this.tone(392, 0.5, { type: "sawtooth", vol: 0.05, slide: 520 });
  }
  shield() {
    this.tone(523.25, 0.5, { type: "sine", vol: 0.13, slide: 420 });
    this.tone(1046.5, 0.6, { type: "sine", vol: 0.07, delay: 0.08 });
  }
  drop() { this.tone(330, 0.18, { type: "sine", vol: 0.13, slide: -170 }); }
  gull() {
    this.tone(1560, 0.16, { type: "sawtooth", vol: 0.07, slide: -720 });
    this.tone(1720, 0.2, { type: "sawtooth", vol: 0.06, slide: -840, delay: 0.14 });
  }
  bonk() {
    this.noise(0.22, { freq: 320, vol: 0.24 });
    this.tone(160, 0.3, { type: "sine", vol: 0.2, slide: -80 });
  }
  spinOut() {
    this.tone(880, 0.7, { type: "triangle", vol: 0.14, slide: -620 });
    this.noise(0.5, { freq: 1800, slideTo: 500, vol: 0.08 });
  }
  shieldBlock() {
    this.tone(1567.98, 0.4, { type: "sine", vol: 0.15 });
    this.tone(2093, 0.5, { type: "sine", vol: 0.09, delay: 0.05 });
  }
  lap(finalLap) {
    const notes = finalLap ? [783.99, 987.77, 1174.66, 1567.98] : [659.25, 987.77];
    notes.forEach((f, i) => this.tone(f, 0.34, { type: "triangle", vol: 0.15, delay: i * 0.11 }));
  }
  driftCharge(level) {
    this.tone(700 + level * 260, 0.16, { type: "square", vol: 0.06 });
  }
  fanfare(won) {
    const notes = won
      ? [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5]
      : [392, 523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      this.tone(f, 0.55, { type: "triangle", vol: 0.17, delay: i * 0.16 });
      this.tone(f / 2, 0.55, { type: "sine", vol: 0.08, delay: i * 0.16 });
    });
  }
  click() { this.tone(740, 0.07, { type: "triangle", vol: 0.09 }); }
}
