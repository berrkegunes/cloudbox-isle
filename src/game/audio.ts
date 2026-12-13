/**
 * Tactile Toy Audio Synthesizer (Web Audio API)
 * Produces warm wooden clicks, marimba merge chords, ceramic pops,
 * and harp synergy glissandos with zero external audio files needed.
 */
export class ToyAudio {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureCtx(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playPickup(): void {
    this.tone(360, 0.09, 'triangle', 0.12, 0, 560);
  }

  public playPlace(): void {
    // Warm hollow wooden toy "tık!"
    this.tone(240, 0.075, 'triangle', 0.18, 0, 140);
    this.tone(520, 0.045, 'sine', 0.08, 0.005, 380);
  }

  public playCratePop(): void {
    this.tone(300, 0.08, 'sine', 0.14, 0, 620);
    this.tone(587.33, 0.14, 'triangle', 0.12, 0.055);
    this.tone(880, 0.18, 'sine', 0.1, 0.11);
  }

  public playMerge(newLevel: number): void {
    // Joyous pentatonic marimba escalation
    const bases: Record<number, number[]> = {
      2: [523.25, 659.25, 783.99],
      3: [587.33, 739.99, 880.0, 1174.66],
      4: [523.25, 659.25, 783.99, 1046.5, 1318.5],
    };
    const notes = bases[newLevel] ?? bases[2];
    // Soft clay pop
    this.tone(280, 0.09, 'sine', 0.14, 0, 540);
    notes.forEach((f, idx) => {
      this.tone(f, 0.28 + idx * 0.04, 'triangle', 0.13, 0.04 + idx * 0.055);
      this.tone(f * 2, 0.16, 'sine', 0.04, 0.05 + idx * 0.055);
    });
  }

  public playSynergy(isNewDiscovery: boolean): void {
    // Shimmering warm harp arpeggio
    const notes = isNewDiscovery
      ? [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.51]
      : [659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.tone(f, 0.36, 'sine', 0.11, i * 0.06);
      this.tone(f * 1.5, 0.2, 'triangle', 0.035, i * 0.06 + 0.02);
    });
  }

  public playOrderClaim(): void {
    // Uplifting cozy fanfare
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => {
      this.tone(f, 0.45, 'triangle', 0.14, i * 0.075);
      this.tone(f * 2, 0.25, 'sine', 0.05, i * 0.075 + 0.03);
    });
  }

  public playCoin(): void {
    this.tone(987.77, 0.09, 'sine', 0.08, 0);
    this.tone(1318.51, 0.14, 'sine', 0.07, 0.055);
  }

  public playSoftBump(): void {
    this.tone(185, 0.09, 'sine', 0.11, 0, 135);
  }
}
