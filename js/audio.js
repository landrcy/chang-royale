/* ==========================================================================
   Chang Royale — Procedural Tactile Web Audio
   Woody paper-snap UI, crisp clashes, ink-stamp thuds, overtime bell
   ========================================================================== */

(function (global) {
  'use strict';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuf = null;
      this.lastHitAt = 0;
    }

    setMuted(m) {
      this.muted = Boolean(m);
    }

    unlock() {
      if (this.muted) return;
      try {
        if (!this.ctx) {
          const AC = global.AudioContext || global.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
        }
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        if (!this.noiseBuf && this.ctx) {
          const len = this.ctx.sampleRate * 0.6;
          const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < len; i++) {
            data[i] = Math.random() * 2 - 1;
          }
          this.noiseBuf = buf;
        }
      } catch (_) {}
    }

    _ready() {
      if (this.muted) return false;
      if (!this.ctx) this.unlock();
      return Boolean(this.ctx && this.ctx.state === 'running');
    }

    _tone(freq, endFreq, dur, type, gainPeak, delay = 0) {
      if (!this._ready()) return;
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
      }
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gainPeak, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    _noise(dur, filterFreq, q, gainPeak, delay = 0, filterType = 'bandpass') {
      if (!this._ready() || !this.noiseBuf) return;
      const t = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const flt = this.ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(filterFreq, t);
      flt.Q.setValueAtTime(q, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gainPeak, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.ctx.destination);
      src.start(t);
      src.stop(t + dur + 0.02);
    }

    playSelect() {
      this._tone(420, 560, 0.055, 'triangle', 0.06);
      this._noise(0.035, 1800, 1.5, 0.035);
    }

    playInvalid() {
      this._tone(160, 120, 0.09, 'sine', 0.07);
    }

    playDeploy(isSignature) {
      // Crisp paper card snap + woody thud
      this._noise(0.06, 1500, 1.2, 0.07);
      this._tone(210, 115, 0.11, 'triangle', 0.11);
      if (isSignature) {
        this._tone(440, 660, 0.14, 'triangle', 0.07, 0.03);
      }
    }

    playElixirTick(level) {
      const base = 360 + Math.min(10, level) * 18;
      this._tone(base, base * 1.12, 0.045, 'sine', 0.022);
    }

    playHit(heavy) {
      const now = performance.now();
      if (now - this.lastHitAt < 48) return;
      this.lastHitAt = now;
      if (heavy) {
        this._tone(135, 62, 0.1, 'triangle', 0.085);
        this._noise(0.05, 650, 1.0, 0.05);
      } else {
        this._tone(310, 175, 0.045, 'triangle', 0.032);
      }
    }

    playArrow() {
      const now = performance.now();
      if (now - this.lastHitAt < 55) return;
      this.lastHitAt = now;
      this._noise(0.05, 2800, 2.2, 0.03);
      this._tone(540, 320, 0.04, 'sine', 0.02);
    }

    playCannon() {
      this._tone(145, 48, 0.18, 'triangle', 0.12);
      this._noise(0.14, 420, 0.9, 0.09, 0, 'lowpass');
    }

    playFireball() {
      this._tone(160, 38, 0.34, 'sawtooth', 0.09);
      this._noise(0.32, 520, 0.7, 0.14, 0, 'lowpass');
      this._noise(0.18, 1200, 1.2, 0.06, 0.03);
    }

    playInkStamp() {
      // Heavy rubber/wood seal slam + crisp resonant ring
      this._tone(120, 42, 0.22, 'triangle', 0.16);
      this._noise(0.11, 700, 1.1, 0.11, 0, 'lowpass');
      this._tone(520, 390, 0.16, 'sine', 0.06, 0.02);
    }

    playChargeImpact() {
      this._tone(190, 70, 0.2, 'sawtooth', 0.1);
      this._tone(380, 240, 0.14, 'triangle', 0.08, 0.02);
      this._noise(0.14, 900, 1.0, 0.09);
    }

    playArrowsVolley() {
      for (let i = 0; i < 4; i++) {
        this._noise(0.08, 2400 + i * 250, 2.0, 0.045, i * 0.045);
      }
    }

    playTowerWake() {
      this._tone(220, 330, 0.14, 'triangle', 0.09);
      this._tone(330, 440, 0.18, 'triangle', 0.08, 0.09);
    }

    playTowerFall(isPlayerLoss) {
      this._tone(110, 34, 0.45, 'triangle', 0.16);
      this._noise(0.42, 380, 0.6, 0.15, 0, 'lowpass');
      if (isPlayerLoss) {
        this._tone(293.7, 220, 0.26, 'triangle', 0.09, 0.12);
      } else {
        // Crisp 2-note crown chime
        this._tone(523.25, 523.25, 0.16, 'triangle', 0.09, 0.12);
        this._tone(659.25, 659.25, 0.26, 'triangle', 0.09, 0.22);
      }
    }

    playDoubleElixir() {
      this._tone(440, 440, 0.12, 'sine', 0.08);
      this._tone(587.3, 587.3, 0.22, 'sine', 0.09, 0.11);
    }

    playOvertime() {
      this._tone(392, 392, 0.16, 'triangle', 0.09);
      this._tone(523.25, 523.25, 0.28, 'triangle', 0.1, 0.14);
    }

    playMatchEnd(result) {
      if (result === 'win') {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, i) => this._tone(n, n, 0.24, 'triangle', 0.09, i * 0.09));
      } else if (result === 'loss') {
        const notes = [392, 349.23, 293.66];
        notes.forEach((n, i) => this._tone(n, n, 0.28, 'triangle', 0.08, i * 0.13));
      } else {
        this._tone(440, 440, 0.2, 'triangle', 0.07);
        this._tone(440, 440, 0.24, 'triangle', 0.07, 0.18);
      }
    }
  }

  global.CRAudio = new SoundEngine();
})(window);
