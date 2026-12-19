// audio.js — fully synthesised WebAudio sound: engine note follows throttle
// and airspeed, wind rush rises with speed, and every objective has its own
// chime. No audio files, nothing loaded over the network.

export function createAudio() {
  let ctx = null;
  let engineOsc = null, engineGain = null, windGain = null, propOsc = null;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume();
      return true;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    ctx = new AudioCtor();

    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();

    propOsc = ctx.createOscillator();
    propOsc.type = "square";
    const propGain = ctx.createGain();
    propGain.gain.value = 0.012;
    propOsc.connect(propGain).connect(ctx.destination);
    propOsc.start();
    engineOsc.propGain = propGain;

    // Looping filtered noise for wind over the canopy.
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 900;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(windFilter).connect(windGain).connect(ctx.destination);
    noise.start();
    return true;
  }

  function updateEngine(throttle, speedMs, kind, flying) {
    if (!ctx) return;
    const base = kind === "jet" ? 190 : 62;
    engineOsc.frequency.setTargetAtTime(base + throttle * (kind === "jet" ? 520 : 150), ctx.currentTime, 0.08);
    engineGain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.05 : 0, ctx.currentTime, 0.1);
    propOsc.frequency.setTargetAtTime(28 + throttle * 88, ctx.currentTime, 0.08);
    engineOsc.propGain.gain.setTargetAtTime(kind === "jet" ? 0 : 0.014, ctx.currentTime, 0.1);
    windGain.gain.setTargetAtTime(flying ? Math.min(0.09, speedMs * 0.00055) : 0, ctx.currentTime, 0.15);
  }

  function tone(freq, delay, length, type = "sine", volume = 0.16) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + delay;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + length + 0.02);
  }

  function playEvent(event) {
    if (!ctx) return;
    if (event === "ring") { tone(880, 0, 0.22); tone(1318, 0.09, 0.3); }
    else if (event === "cargo") { tone(523, 0, 0.18, "triangle"); tone(784, 0.1, 0.26, "triangle"); }
    else if (event === "photo") { tone(1568, 0, 0.07, "square", 0.07); tone(2093, 0.07, 0.12, "square", 0.06); }
    else if (event === "miss") { tone(220, 0, 0.28, "sawtooth", 0.08); }
    else if (event === "stall") { tone(1175, 0, 0.16, "square", 0.07); tone(1175, 0.2, 0.16, "square", 0.07); }
    else if (event === "hard-impact") { tone(72, 0, 0.5, "sine", 0.3); }
    else if (event === "landed") { tone(659, 0, 0.25); tone(880, 0.14, 0.25); tone(1175, 0.28, 0.45); }
    else if (event === "crash") { tone(55, 0, 0.9, "sawtooth", 0.26); tone(41, 0.1, 1.1, "sine", 0.3); }
  }

  return { ensureStarted, updateEngine, playEvent };
}
