// Sound, synthesised with WebAudio: an engine hum that follows the speed, a
// beep for the countdown and the lap, and a whoosh for nitro. No audio files,
// no network. Everything is guarded: if the browser has no AudioContext (or
// the player has muted with M) the game plays silent and never throws.

export function createAudio() {
  let context = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return context !== null;
    started = true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      return true;
    } catch {
      context = null;
      return false;
    }
  }

  function beep(freq, duration, volume) {
    if (muted || !ensure() || context.state === 'suspended') return;
    try {
      if (context.state === 'suspended') void context.resume();
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start();
      osc.stop(context.currentTime + duration);
    } catch {
      // Sound is decoration: a failure here must never stop the race.
    }
  }

  return {
    /** Unlock audio on the first user gesture; call from the start handler. */
    unlock() {
      ensure();
    },
    /** The engine follows the car's speed; silent on the title screen. */
    engine(speed, racing) {
      if (muted || !ensure()) return;
      try {
        if (context.state === 'suspended') return;
        const target = racing ? 0.035 + Math.min(0.05, Math.abs(speed) * 0.00012) : 0;
        engineGain.gain.setTargetAtTime(target, context.currentTime, 0.1);
        engineOsc.frequency.setTargetAtTime(52 + Math.abs(speed) * 0.55, context.currentTime, 0.08);
      } catch {
        // Never let sound stop the race.
      }
    },
    countdownBeep(final) {
      beep(final ? 880 : 440, final ? 0.35 : 0.16, 0.16);
    },
    lapBeep() {
      beep(660, 0.14, 0.14);
      setTimeout(() => beep(880, 0.2, 0.14), 130);
    },
    boostWhoosh() {
      if (muted || !ensure()) return;
      try {
        const buffer = context.createBuffer(1, context.sampleRate * 0.3, context.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
        const source = context.createBufferSource();
        source.buffer = buffer;
        const gain = context.createGain();
        gain.gain.value = 0.12;
        const filter = context.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 1200;
        source.connect(filter);
        filter.connect(gain);
        gain.connect(context.destination);
        source.start();
      } catch {
        // Sound is decoration.
      }
    },
    toggleMute() {
      muted = !muted;
      if (engineGain && context) {
        try {
          engineGain.gain.setTargetAtTime(muted ? 0 : 0.04, context.currentTime, 0.05);
        } catch {
          // Ignore.
        }
      }
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
