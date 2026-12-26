/**
 * Web Audio API synthesizer for Infinite Nebula.
 * Pure native audio synthesis with zero external audio assets/dependencies.
 */

class SoundManager {
  constructor() {
    this.audioCtx = null;
    this.isEnabled = true; // Enabled by default; resumes on first interaction
    this.noiseBuffer = null;
  }

  initContext() {
    if (!this.audioCtx && typeof window !== 'undefined') {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
  }

  enable() {
    this.isEnabled = true;
    this.initContext();
    this.updateUI();
  }

  updateUI() {
    const soundBtn = document.getElementById('sound-toggle-btn');
    if (soundBtn) {
      soundBtn.textContent = this.isEnabled ? '🔊 Sound: ON' : '🔇 Sound: OFF';
      soundBtn.classList.toggle('active', this.isEnabled);
    }
  }

  toggle() {
    this.isEnabled = !this.isEnabled;
    if (this.isEnabled) {
      this.initContext();
      this.playClick();
    }
    this.updateUI();
    return this.isEnabled;
  }

  getNoiseBuffer() {
    if (!this.noiseBuffer && this.audioCtx) {
      const bufferSize = this.audioCtx.sampleRate * 2; // 2 seconds of noise
      const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  /**
   * 1. Footsteps of Astronaut walking on Martian sand & regolith
   */
  playFootstep() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      const now = this.audioCtx.currentTime;
      const noise = this.getNoiseBuffer();
      if (!noise) return;

      // Soft sand crunch noise burst
      const noiseNode = this.audioCtx.createBufferSource();
      noiseNode.buffer = noise;
      noiseNode.playbackRate.value = 0.85 + Math.random() * 0.35; // Organic variation

      const filter = this.audioCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(750 + Math.random() * 200, now);
      filter.Q.value = 1.6;

      const gain = this.audioCtx.createGain();
      gain.gain.setValueAtTime(0.048, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

      noiseNode.connect(filter);
      filter.connect(gain);
      gain.connect(this.audioCtx.destination);

      // Subtle low boot heel tap
      const osc = this.audioCtx.createOscillator();
      const oscGain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(90 + Math.random() * 20, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.055);

      oscGain.gain.setValueAtTime(0.038, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

      osc.connect(oscGain);
      oscGain.connect(this.audioCtx.destination);

      noiseNode.start(now);
      noiseNode.stop(now + 0.08);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {
      // Audio context might be restricted
    }
  }

  playClick() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(750, this.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(350, this.audioCtx.currentTime + 0.06);

      gain.gain.setValueAtTime(0.12, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.06);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.06);
    } catch {
      // Audio context might be restricted
    }
  }

  playWhooshWarp() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, this.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(920, this.audioCtx.currentTime + 0.28);
      osc.frequency.exponentialRampToValueAtTime(110, this.audioCtx.currentTime + 0.65);

      gain.gain.setValueAtTime(0.01, this.audioCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0.24, this.audioCtx.currentTime + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.65);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.65);
    } catch {
      // Audio context might be restricted
    }
  }

  playComicFlip() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(450, this.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(980, this.audioCtx.currentTime + 0.09);

      gain.gain.setValueAtTime(0.18, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.09);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.09);
    } catch {
      // Audio context might be restricted
    }
  }

  /**
   * 2. Rewarding sound on completing an answer correctly
   */
  playRewardingAnswer() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      // Shimmering, joyful 4-note bell arpeggio (C5 -> E5 -> G5 -> C6) with sparkle harmonics
      const chords = [523.25, 659.25, 783.99, 1046.50];
      chords.forEach((freq, idx) => {
        const startTime = this.audioCtx.currentTime + (idx * 0.075);
        
        // Main bell chime
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(0.14, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.35);

        osc.connect(gain);
        gain.connect(this.audioCtx.destination);

        osc.start(startTime);
        osc.stop(startTime + 0.38);

        // Harmonic overtone sparkle
        const overtone = this.audioCtx.createOscillator();
        const overGain = this.audioCtx.createGain();
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, startTime);

        overGain.gain.setValueAtTime(0.06, startTime);
        overGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.22);

        overtone.connect(overGain);
        overGain.connect(this.audioCtx.destination);

        overtone.start(startTime);
        overtone.stop(startTime + 0.25);
      });
    } catch {
      // Silent catch
    }
  }

  playSuccess() {
    this.playRewardingAnswer();
  }

  /**
   * 3. Thruster sound when rocket blasts off to Earth
   */
  playRocketLaunch() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      const now = this.audioCtx.currentTime;
      const noise = this.getNoiseBuffer();

      // Heavy low-frequency rocket rumble (fire roar)
      if (noise) {
        const noiseNode = this.audioCtx.createBufferSource();
        noiseNode.buffer = noise;
        noiseNode.loop = true;

        const noiseFilter = this.audioCtx.createBiquadFilter();
        noiseFilter.type = 'lowpass';
        noiseFilter.frequency.setValueAtTime(110, now);
        noiseFilter.frequency.exponentialRampToValueAtTime(620, now + 2.2);

        const noiseGain = this.audioCtx.createGain();
        noiseGain.gain.setValueAtTime(0.03, now);
        noiseGain.gain.linearRampToValueAtTime(0.26, now + 1.1);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 4.0);

        noiseNode.connect(noiseFilter);
        noiseFilter.connect(noiseGain);
        noiseGain.connect(this.audioCtx.destination);

        noiseNode.start(now);
        noiseNode.stop(now + 4.0);
      }

      // Sub-bass engine booster oscillator (accelerating pitch)
      const subOsc = this.audioCtx.createOscillator();
      const subGain = this.audioCtx.createGain();
      subOsc.type = 'sawtooth';
      subOsc.frequency.setValueAtTime(55, now);
      subOsc.frequency.exponentialRampToValueAtTime(280, now + 2.5);

      subGain.gain.setValueAtTime(0.03, now);
      subGain.gain.linearRampToValueAtTime(0.22, now + 0.9);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 3.4);

      subOsc.connect(subGain);
      subGain.connect(this.audioCtx.destination);

      subOsc.start(now);
      subOsc.stop(now + 3.4);

      // Victorious orbital fanfare chime as rocket breaks orbit
      setTimeout(() => {
        this.playSuccess();
      }, 2000);
    } catch {
      // Silent catch
    }
  }

  playError() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, this.audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(110, this.audioCtx.currentTime + 0.18);

      gain.gain.setValueAtTime(0.12, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.18);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.18);
    } catch {
      // Silent catch
    }
  }

  playBeacon() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(987.77, this.audioCtx.currentTime); // B5
      osc.frequency.exponentialRampToValueAtTime(1318.51, this.audioCtx.currentTime + 0.12); // E6

      gain.gain.setValueAtTime(0.08, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.25);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.25);
    } catch {
      // Silent catch
    }
  }

  playDiamondPickup() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      // Sparkling diamond chime (E6 -> G#6 -> B6)
      const pitches = [1318.51, 1661.22, 1975.53];
      pitches.forEach((freq, idx) => {
        const startTime = this.audioCtx.currentTime + (idx * 0.05);
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(0.12, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.18);

        osc.connect(gain);
        gain.connect(this.audioCtx.destination);

        osc.start(startTime);
        osc.stop(startTime + 0.2);
      });
    } catch {
      // Silent catch
    }
  }

  /**
   * 4. Spaceship Repair and Hull Healing (Power charge surge + structural shield lock)
   */
  playHealShip() {
    if (!this.isEnabled) return;
    this.initContext();
    if (!this.audioCtx) return;

    try {
      const now = this.audioCtx.currentTime;

      // 1. Sci-fi energy charge sweep (laser welder / shields recharging)
      const sweepOsc = this.audioCtx.createOscillator();
      const sweepGain = this.audioCtx.createGain();
      sweepOsc.type = 'sawtooth';
      sweepOsc.frequency.setValueAtTime(140, now);
      sweepOsc.frequency.exponentialRampToValueAtTime(780, now + 0.45);

      const sweepFilter = this.audioCtx.createBiquadFilter();
      sweepFilter.type = 'lowpass';
      sweepFilter.frequency.setValueAtTime(600, now);
      sweepFilter.frequency.linearRampToValueAtTime(1800, now + 0.45);

      sweepGain.gain.setValueAtTime(0.01, now);
      sweepGain.gain.linearRampToValueAtTime(0.09, now + 0.25);
      sweepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

      sweepOsc.connect(sweepFilter);
      sweepFilter.connect(sweepGain);
      sweepGain.connect(this.audioCtx.destination);

      sweepOsc.start(now);
      sweepOsc.stop(now + 0.55);

      // 2. Harmonic hull restoration chime at peak (0.38s)
      const frequencies = [329.63, 440.0, 554.37, 659.25]; // E major harmony
      frequencies.forEach((freq, i) => {
        const chimeStart = now + 0.38 + (i * 0.04);
        const chimeOsc = this.audioCtx.createOscillator();
        const chimeGain = this.audioCtx.createGain();
        chimeOsc.type = 'triangle';
        chimeOsc.frequency.setValueAtTime(freq, chimeStart);

        chimeGain.gain.setValueAtTime(0.08, chimeStart);
        chimeGain.gain.exponentialRampToValueAtTime(0.001, chimeStart + 0.65);

        chimeOsc.connect(chimeGain);
        chimeGain.connect(this.audioCtx.destination);

        chimeOsc.start(chimeStart);
        chimeOsc.stop(chimeStart + 0.7);
      });
    } catch {
      // Silent catch
    }
  }
}

export const sound = new SoundManager();

// Automatically activate audio context on user's first gesture anywhere on the page
if (typeof window !== 'undefined') {
  const enableOnFirstGesture = () => {
    sound.enable();
    window.removeEventListener('click', enableOnFirstGesture);
    window.removeEventListener('keydown', enableOnFirstGesture);
    window.removeEventListener('touchstart', enableOnFirstGesture);
  };
  window.addEventListener('click', enableOnFirstGesture, { once: true, passive: true });
  window.addEventListener('keydown', enableOnFirstGesture, { once: true, passive: true });
  window.addEventListener('touchstart', enableOnFirstGesture, { once: true, passive: true });
}

