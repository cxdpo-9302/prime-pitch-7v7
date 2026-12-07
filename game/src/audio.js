// Procedural WebAudio synthesizer (zero audio assets).
// Lazily creates AudioContext on first user gesture to comply with browser autoplay policies.

export function createAudio() {
  let ctx = null;
  let muted = false;
  let noiseBuffer = null;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      // Pre-build 2 seconds of white noise for crowd cheers and slide swooshes
      const len = Math.floor(ctx.sampleRate * 2.0);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      // Deterministic LCG noise so even audio buffers avoid Math.random
      let s = 0x12345678;
      for (let i = 0; i < len; i += 1) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        data[i] = (s / 2147483648) - 1;
      }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function setMuted(value) {
    muted = Boolean(value);
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  /** Referee pea-whistle: dual close-frequency sines with rapid trill modulation. */
  function playWhistle(kind = 'short') {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const bursts = kind === 'fulltime'
      ? [[0, 0.22], [0.3, 0.22], [0.62, 0.52]]
      : kind === 'halftime'
        ? [[0, 0.2], [0.28, 0.42]]
        : [[0, 0.34]];

    for (const [offset, dur] of bursts) {
      const t0 = now + offset;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
      gain.gain.setValueAtTime(0.1, t0 + dur - 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      const osc1 = c.createOscillator();
      const osc2 = c.createOscillator();
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(2860, t0);
      osc2.frequency.setValueAtTime(2915, t0);

      // Pea trill LFO
      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      lfo.frequency.setValueAtTime(34, t0);
      lfoGain.gain.setValueAtTime(55, t0);
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(c.destination);

      osc1.start(t0);
      osc2.start(t0);
      lfo.start(t0);
      osc1.stop(t0 + dur + 0.02);
      osc2.stop(t0 + dur + 0.02);
      lfo.stop(t0 + dur + 0.02);
    }
  }

  /** Ball kick thump: fast low-frequency pitch drop + brief crisp impact transient. */
  function playKick(power = 0.6) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const p = Math.min(1, Math.max(0.2, power));

    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140 + p * 65, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15 * p, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** Woodwork clang: bright metallic inharmonic partials when hitting crossbar or post. */
  function playPost() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const freqs = [620, 1185, 1940];
    for (let i = 0; i < freqs.length; i += 1) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], now);
      gain.gain.setValueAtTime(0.085 / (i + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42 - i * 0.08);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.45);
    }
  }

  /** Stadium goal roar: bandpass-swept crowd noise burst + warm stadium horn swell. */
  function playGoalCheer() {
    const c = ensureContext();
    if (!c || !noiseBuffer) return;
    const now = c.currentTime;

    const src = c.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1450, now + 0.45);
    filter.frequency.exponentialRampToValueAtTime(680, now + 1.85);
    filter.Q.setValueAtTime(1.1, now);

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.16);
    gain.gain.setValueAtTime(0.14, now + 0.9);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.95);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
    src.stop(now + 2.0);
  }

  /** Slide tackle turf swoosh. */
  function playTackle() {
    const c = ensureContext();
    if (!c || !noiseBuffer) return;
    const now = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.18);
    filter.Q.setValueAtTime(1.4, now);

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
    src.stop(now + 0.22);
  }

  return {
    unlock,
    setMuted,
    toggleMute,
    isMuted: () => muted,
    playWhistle,
    playKick,
    playPost,
    playGoalCheer,
    playTackle,
  };
}
