// sound.js — synthesised audio for Senja Express (WebAudio, no assets).
// Engine hum follows throttle, wind follows airspeed, plus chimes for gates,
// a thud for touchdown and radio blips for stage changes. All guarded by
// the autoplay policy: the context resumes on the first user gesture.

export function buildSound() {
  let ctx = null, master = null, engine = null, engineGain = null, engineFilter = null;
  let wind = null, windGain = null, windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    // Engine: two detuned saws through a low-pass.
    engine = ctx.createOscillator();
    engine.type = 'sawtooth';
    engine.frequency.value = 55;
    const engine2 = ctx.createOscillator();
    engine2.type = 'sawtooth';
    engine2.frequency.value = 55 * 1.007;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engine.connect(engineFilter); engine2.connect(engineFilter);
    engineFilter.connect(engineGain); engineGain.connect(master);
    engine.start(); engine2.start();
    engine._second = engine2;
    // Wind: looped noise buffer through a band-pass.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    wind = ctx.createBufferSource();
    wind.buffer = buf; wind.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 500;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    wind.connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    wind.start();
    started = true;
  }

  function blip(freq, dur, type = 'sine', gain = 0.25, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  return {
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
    },
    isMuted() { return muted; },
    update(flight) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const target = flight.onGround ? 0.02 + flight.throttle * 0.05 : 0.05 + flight.throttle * 0.10;
      engineGain.gain.setTargetAtTime(target, t, 0.1);
      engine.frequency.setTargetAtTime(48 + flight.throttle * 65 + flight.speed * 0.25, t, 0.1);
      engine._second.frequency.setTargetAtTime((48 + flight.throttle * 65 + flight.speed * 0.25) * 1.007, t, 0.1);
      engineFilter.frequency.setTargetAtTime(280 + flight.throttle * 700, t, 0.1);
      const windTarget = flight.onGround ? 0 : Math.min(0.16, flight.speed * 0.0022);
      windGain.gain.setTargetAtTime(windTarget, t, 0.15);
      windFilter.frequency.setTargetAtTime(400 + flight.speed * 9, t, 0.15);
    },
    chime() { blip(880, 0.35); blip(1318, 0.5, 'sine', 0.22, 0.08); },
    drop() { blip(520, 0.2, 'triangle', 0.25); },
    thud() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = 'sine'; o.frequency.setValueAtTime(90, t);
      o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t + 0.35);
    },
    crash() { blip(160, 0.7, 'sawtooth', 0.3); blip(90, 0.9, 'square', 0.2, 0.1); },
    fanfare() {
      [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.5, 'sine', 0.22, i * 0.12));
    },
  };
}
