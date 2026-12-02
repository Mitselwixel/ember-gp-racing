// Synthesised sound — WebAudio oscillators and noise, no audio files.
// Everything is lazy: nothing is created until the first gesture, so the
// autoplay rules and the screenshot scenes (no gesture) stay silent.
let ctx = null;
let master = null;
let engineOsc = null;
let engineGain = null;
let noiseBuf = null;
let muted = false;
let musicTimer = null;

export function isMuted() {
  return muted;
}

export function ensureAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
    }
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    // Sound is decoration; a failure must never break the game.
  }
}

export function toggleMute() {
  muted = !muted;
  if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.05);
  return muted;
}

export function engine(speedPercent, racing) {
  if (!ctx || !engineOsc || !engineGain) return;
  const target = racing ? 0.05 + speedPercent * 0.11 : 0;
  engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
  engineOsc.frequency.setTargetAtTime(55 + speedPercent * 165, ctx.currentTime, 0.08);
}

function blip(freq, dur, type, vol, when = 0) {
  if (!ctx || !master) return;
  try {
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  } catch { /* ignore */ }
}

function noiseBurst(dur, vol, filterFreq) {
  if (!ctx || !master || !noiseBuf) return;
  try {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start();
    src.stop(ctx.currentTime + dur);
  } catch { /* ignore */ }
}

export function sfx(name) {
  if (!ctx) return;
  if (name === 'count') blip(440, 0.14, 'square', 0.25);
  else if (name === 'go') { blip(660, 0.12, 'square', 0.3); blip(880, 0.35, 'square', 0.3, 0.12); }
  else if (name === 'bump') noiseBurst(0.18, 0.5, 300);
  else if (name === 'boost') { blip(300, 0.5, 'sawtooth', 0.22); blip(900, 0.4, 'sawtooth', 0.14, 0.1); }
  else if (name === 'nitro') noiseBurst(0.6, 0.35, 2400);
  else if (name === 'lap') { blip(523, 0.12, 'triangle', 0.3); blip(784, 0.3, 'triangle', 0.3, 0.12); }
  else if (name === 'finish') {
    [523, 659, 784, 1047].forEach((f, i) => blip(f, 0.35, 'triangle', 0.28, i * 0.13));
  }
}

export function startMusic() {
  if (!ctx || musicTimer) return;
  const bass = [55, 55, 65.41, 49];
  let step = 0;
  musicTimer = setInterval(() => {
    if (muted) return;
    blip(bass[step % bass.length], 0.5, 'triangle', 0.05);
    if (step % 2 === 0) blip(bass[step % bass.length] * 4, 0.18, 'sine', 0.03);
    step += 1;
  }, 480);
}

export function stopMusic() {
  if (musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
}
