// Sound: every effect is a few synthesised notes from data/sounds.json. No audio files.
//   wave: a WebAudio oscillator type, or "noise" (from/to then sweep a low-pass filter)
//   from, to: Hz · secs · gain 0-1 · at: start delay · wobble: Hz of vibrato
export const WAVES = ['sine', 'square', 'sawtooth', 'triangle', 'noise'];

export function createSound(sounds, tun, isOn) {
  let ctx = null, out = null, noise = null;
  const lastAt = {};

  // Browsers only allow sound after a tap or a key.
  const wake = () => {
    if (!isOn()) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!ctx) {
      ctx = new Ctx();
      out = ctx.createDynamicsCompressor(); // several bangs at once stay bearable
      const master = ctx.createGain(); master.gain.value = tun.sound_volume;
      out.connect(master).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  };
  for (const ev of ['pointerdown', 'pointerup', 'keydown']) addEventListener(ev, wake, { capture: true, passive: true });

  return {
    play(id) {
      if (!ctx || ctx.state !== 'running' || !isOn() || !sounds[id]) return;
      const now = ctx.currentTime;
      if (now - (lastAt[id] ?? -1) < tun.sound_gap_s) return;
      lastAt[id] = now;
      for (const n of sounds[id]) note(n, now + (n.at || 0));
    },
  };

  function note(n, t) {
    const end = t + n.secs, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(n.gain, t + Math.min(0.008, n.secs / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    g.connect(out);
    let src, pitch;
    if (n.wave === 'noise') {
      src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; pitch = f.frequency;
      src.connect(f).connect(g);
    } else { src = ctx.createOscillator(); src.type = n.wave; pitch = src.frequency; src.connect(g); }
    pitch.setValueAtTime(n.from, t);
    pitch.exponentialRampToValueAtTime(n.to, end);
    if (n.wobble) {
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.frequency.value = n.wobble; depth.gain.value = n.from * 0.08;
      lfo.connect(depth).connect(pitch); lfo.start(t); lfo.stop(end);
    }
    src.start(t); src.stop(end + 0.02);
  }
}
