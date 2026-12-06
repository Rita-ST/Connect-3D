// All sound is generated live with the Web Audio API (no audio files needed).
export class Sound {
  constructor() {
    this.ctx = null;
    this.mode = 'calm';
    this.muted = false;
    this.fire = 0;
    this.water = 0;
  }

  start(mode) {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(ctx.destination);

    // white noise buffer, reused by wind, water, fire, drums
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    const loopNoise = (type, freq, q = 0.7) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start();
      return { g, f };
    };
    this.wind = loopNoise('lowpass', 420);
    this.waterN = loopNoise('bandpass', 700, 0.4);
    this.hiss = loopNoise('highpass', 2500);

    // Calm pad: a soft D major chord that breathes slowly
    this.pad = ctx.createGain();
    this.pad.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    this.pad.connect(lp).connect(this.master);
    [146.83, 220, 293.66, 369.99].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 4;
      const g = ctx.createGain();
      g.gain.value = 0.25;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.03;
      const lg = ctx.createGain();
      lg.gain.value = 0.15;
      lfo.connect(lg).connect(g.gain);
      o.connect(g).connect(this.pad);
      o.start(); lfo.start();
    });

    // Energy music bus
    this.music = ctx.createGain();
    this.music.gain.value = 0;
    this.music.connect(this.master);
    this.step = 0;
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
    this.birdTimer = setTimeout(() => this.birdLoop(), 1500);
    this.crackleLoop();
    this.setMode(mode);
  }

  setMode(mode) {
    this.mode = mode;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const calm = mode === 'calm';
    this.pad.gain.setTargetAtTime(calm ? 0.05 : 0, t, 1.2);
    this.music.gain.setTargetAtTime(calm ? 0 : 0.42, t, 0.8);
    this.wind.g.gain.setTargetAtTime(calm ? 0.035 : 0.015, t, 1);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.1);
    return this.muted;
  }

  setAmbience(fire, water) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.fire = fire;
    this.hiss.g.gain.setTargetAtTime(fire * 0.03, t, 0.3);
    this.waterN.g.gain.setTargetAtTime(water * 0.05, t, 0.5);
  }

  env(g, t, a, peak, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
  }

  tone(freq, type, t, dur, vol, dest = this.master, slideTo = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, 0.005, vol, dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noiseHit(t, dur, vol, type, freq, dest = this.master) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    const g = this.ctx.createGain();
    this.env(g, t, 0.002, vol, dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  // A gentle 110 bpm groove for energy mode
  schedule() {
    if (!this.ctx || this.mode !== 'energy') { if (this.ctx) this.nextTime = this.ctx.currentTime + 0.05; return; }
    const spb = 60 / 110 / 4;
    const bass = [110, 87.31, 130.81, 98];
    const lead = [440, 523.25, 587.33, 659.25, 783.99];
    while (this.nextTime < this.ctx.currentTime + 0.12) {
      const s = this.step % 16, bar = Math.floor(this.step / 16) % 4, t = this.nextTime;
      if (s % 4 === 0) this.tone(130, 'sine', t, 0.3, 0.9, this.music, 42);
      if (s % 4 === 2) this.noiseHit(t, 0.05, 0.25, 'highpass', 7000, this.music);
      if (s === 4 || s === 12) this.noiseHit(t, 0.16, 0.3, 'bandpass', 1800, this.music);
      if (s % 2 === 0) this.tone(bass[bar] * (s % 8 === 6 ? 2 : 1), 'sawtooth', t, 0.18, 0.12, this.music);
      if ((s === 3 || s === 7 || s === 10 || s === 14) && Math.random() < 0.7)
        this.tone(lead[Math.floor(Math.random() * lead.length)], 'triangle', t, 0.25, 0.12, this.music);
      this.nextTime += spb;
      this.step++;
    }
  }

  chirp() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 2600 + Math.random() * 1400;
    const n = 2 + Math.floor(Math.random() * 3);
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.master);
    for (let i = 0; i < n; i++) this.tone(base, 'sine', t + i * 0.11, 0.07, 0.045, pan, base * 1.35);
  }

  birdLoop() {
    if (this.mode === 'calm' || Math.random() < 0.3) this.chirp();
    this.birdTimer = setTimeout(() => this.birdLoop(), (this.mode === 'calm' ? 1200 : 3500) + Math.random() * 3500);
  }

  crackleLoop() {
    if (this.ctx && this.fire > 0.02) this.noiseHit(this.ctx.currentTime, 0.02 + Math.random() * 0.03, this.fire * 0.35, 'bandpass', 1200 + Math.random() * 2000);
    setTimeout(() => this.crackleLoop(), 40 + Math.random() * 160);
  }

  chime() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [1046.5, 1318.5, 1568].forEach((f, i) => this.tone(f, 'sine', t + i * 0.12, 1.2, 0.08));
  }

  pop() {
    if (!this.ctx) return;
    this.tone(520, 'sine', this.ctx.currentTime, 0.18, 0.12, this.master, 880);
  }

  splash() {
    if (!this.ctx) return;
    this.noiseHit(this.ctx.currentTime, 0.35, 0.18, 'lowpass', 1400);
  }
}
