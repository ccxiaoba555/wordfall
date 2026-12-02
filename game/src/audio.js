// Wordfall's sound: every effect is synthesized with WebAudio — no audio files,
// nothing to load. A tiny helper builds short tones; each named sound is one
// small phrase of them. The context is created lazily on the first user gesture,
// so browsers never block it.

export function createAudio() {
  let context = null;
  let muted = false;
  let master = null;

  function ensure() {
    if (!context) {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    }
    if (context.state === 'suspended') void context.resume();
    return context;
  }

  /** One tone: a sine/triangle blip that slides from `from` Hz to `to` Hz. */
  function tone({ from, to = from, at = 0, length = 0.12, type = 'sine', volume = 0.25 }) {
    if (muted) return;
    const ctx = ensure();
    if (!ctx) return;
    const start = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), start + length);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  /** A soft noise burst (for the flood and the shuffle). */
  function noise({ at = 0, length = 0.2, volume = 0.2 }) {
    if (muted) return;
    const ctx = ensure();
    if (!ctx) return;
    const start = ctx.currentTime + at;
    const size = Math.floor(ctx.sampleRate * length);
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / size);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
  }

  return {
    /** The player picked another tile: the pitch climbs with the word's length. */
    select(step) {
      tone({ from: 420 + step * 45, length: 0.07, type: 'triangle', volume: 0.18 });
    },
    /** A letter just rained in: a quiet high plip. */
    drip() {
      tone({ from: 880, to: 660, length: 0.06, type: 'sine', volume: 0.07 });
    },
    /** A word scored: a rising three-note arpeggio, brighter for longer words. */
    score(wordLength) {
      const base = 523;
      tone({ from: base, length: 0.1, type: 'triangle', volume: 0.22 });
      tone({ from: base * 1.25, at: 0.07, length: 0.1, type: 'triangle', volume: 0.22 });
      tone({ from: base * 1.5, at: 0.14, length: 0.16, type: 'triangle', volume: 0.24 });
      if (wordLength >= 5) tone({ from: base * 2, at: 0.21, length: 0.2, type: 'triangle', volume: 0.22 });
    },
    /** FLOW bonus: a quick golden sparkle on top of the score sound. */
    flow() {
      tone({ from: 1046, length: 0.12, type: 'sine', volume: 0.18 });
      tone({ from: 1318, at: 0.08, length: 0.18, type: 'sine', volume: 0.18 });
    },
    /** Not a word: a low two-note buzz. */
    invalid() {
      tone({ from: 180, to: 120, length: 0.16, type: 'sawtooth', volume: 0.12 });
      tone({ from: 140, to: 90, at: 0.1, length: 0.18, type: 'sawtooth', volume: 0.1 });
    },
    /** A column flooded: a crash of noise and a falling tone. */
    flood() {
      noise({ length: 0.35, volume: 0.3 });
      tone({ from: 320, to: 70, length: 0.4, type: 'sawtooth', volume: 0.16 });
    },
    /** Level up: a four-note fanfare. */
    level() {
      [523, 659, 784, 1046].forEach((freq, i) => {
        tone({ from: freq, at: i * 0.09, length: 0.16, type: 'triangle', volume: 0.22 });
      });
    },
    /** Hint: a soft chime. */
    hint() {
      tone({ from: 987, length: 0.1, type: 'sine', volume: 0.16 });
      tone({ from: 1318, at: 0.09, length: 0.18, type: 'sine', volume: 0.16 });
    },
    /** Shuffle: a quick swish. */
    shuffle() {
      noise({ length: 0.15, volume: 0.15 });
      tone({ from: 500, to: 900, length: 0.12, type: 'triangle', volume: 0.1 });
    },
    /** Game over: three slow descending notes. */
    over() {
      [392, 330, 262].forEach((freq, i) => {
        tone({ from: freq, at: i * 0.22, length: 0.3, type: 'triangle', volume: 0.2 });
      });
    },
    /** The title screen's start: a bright two-note welcome. */
    start() {
      tone({ from: 523, length: 0.12, type: 'triangle', volume: 0.2 });
      tone({ from: 784, at: 0.1, length: 0.2, type: 'triangle', volume: 0.2 });
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
