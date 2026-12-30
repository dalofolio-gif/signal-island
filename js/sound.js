// 시그널 아일랜드 2036 — Web Audio API 신스 효과음 (외부 음원 파일 0, 웨일북 즉시 재생)
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, duration = 0.14, type = 'sine', volume = 0.12, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  move() {
    this.tone(420, 0.09, 'triangle', 0.1);
    this.tone(560, 0.11, 'sine', 0.08, 0.05);
  }

  gather() {
    this.tone(523.25, 0.12, 'sine', 0.11);
    this.tone(659.25, 0.16, 'sine', 0.11, 0.07);
  }

  fire() {
    this.tone(330, 0.14, 'triangle', 0.13);
    this.tone(440, 0.16, 'triangle', 0.12, 0.06);
    this.tone(659.25, 0.24, 'sine', 0.14, 0.12);
  }

  piano() {
    // Warm Seymour's Hill arpeggio (C - E - G - B)
    [523.25, 659.25, 783.99, 987.77].forEach((f, i) => {
      this.tone(f, 0.42, 'sine', 0.09, i * 0.08);
    });
  }

  coop() {
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      this.tone(f, 0.26, 'triangle', 0.11, i * 0.06);
    });
  }

  sabotage() {
    this.tone(220, 0.18, 'sawtooth', 0.07);
    this.tone(174.6, 0.26, 'sawtooth', 0.07, 0.1);
  }

  alert() {
    this.tone(660, 0.12, 'square', 0.05);
    this.tone(520, 0.18, 'square', 0.05, 0.12);
  }

  victory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.38, 'triangle', 0.13, i * 0.1);
    });
  }
}

export const sound = new SoundEngine();
