// Cat Hotel — áudio procedural via WebAudio (GRD §59: SFX mínimos sem arquivos).
// Sem dependências; falha silenciosamente se o navegador bloquear autoplay.
// Sonografia: trilha "caixinha de música" (pad + melodia + baixo agendados com
// lookahead) e ambiência dia/noite (pássaros × grilos). Tudo sintetizado.

type SfxId =
  | "ui-click"
  | "purchase"
  | "checkin"
  | "checkout"
  | "meow"
  | "toy"
  | "error"
  | "step";

// --- trilha: loop de 8 compassos, C–G–Am–F, colcheias a 76 bpm ----------------
const STEP_DUR = 60 / 76 / 2;
const STEPS_PER_BAR = 8;
const LOOP_STEPS = STEPS_PER_BAR * 8;
const CHORDS: number[][] = [
  [261.63, 329.63, 392.0], // C
  [196.0, 246.94, 293.66], // G
  [220.0, 261.63, 329.63], // Am
  [174.61, 220.0, 261.63] // F
];
const MELODY_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

export class AudioService {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxVolume = 0.5;
  private muted = false;

  // sonografia
  private musicGain: GainNode | null = null;
  private musicRunning = false;
  private musicTimer: number | null = null;
  private ambientTimer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private night = false;

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.sfxVolume;
      // limiter: pads/senoides somados clipam fácil — comprime antes do destino
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 24;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.18;
      this.master.connect(compressor);
      compressor.connect(this.ctx.destination);
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** Chamar no primeiro gesto do usuário (política de autoplay). */
  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === "suspended") void ctx.resume();
    this.startMusic();
  }

  setSfxVolume(v: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.muted ? 0 : this.sfxVolume;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.sfxVolume;
  }

  isMuted(): boolean {
    return this.muted;
  }

  // ---------------------------------------------------------------------------
  // Sonografia (trilha + ambiência) — idempotente, inicia no primeiro gesto
  // ---------------------------------------------------------------------------

  startMusic(): void {
    if (this.musicRunning) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    this.musicRunning = true;
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.5;
    this.musicGain.connect(this.master);
    this.nextStepTime = ctx.currentTime + 0.2;
    // lookahead scheduler: agenda ~0.7s à frente a cada tick de 250ms
    this.musicTimer = window.setInterval(() => this.scheduleMusic(ctx), 250);
    this.ambientTimer = window.setInterval(() => this.scheduleAmbient(ctx), 2400);
  }

  isMusicRunning(): boolean {
    return this.musicRunning;
  }

  /** Para trilha e ambiência (teardown de HMR). */
  stopMusic(): void {
    this.musicRunning = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ambientTimer !== null) {
      window.clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
  }

  /** Dia (pássaros) × noite (grilos). Também acalma a trilha à noite. */
  setNightAmbience(night: boolean): void {
    if (this.night === night) return;
    this.night = night;
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.linearRampToValueAtTime(
        night ? 0.34 : 0.5,
        this.ctx.currentTime + 2
      );
    }
  }

  private scheduleMusic(ctx: AudioContext): void {
    if (!this.musicGain) return;
    while (this.nextStepTime < ctx.currentTime + 0.7) {
      this.scheduleStep(ctx, this.step, this.nextStepTime);
      this.nextStepTime += STEP_DUR;
      this.step = (this.step + 1) % LOOP_STEPS;
    }
  }

  private scheduleStep(ctx: AudioContext, step: number, t: number): void {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const inBar = step % STEPS_PER_BAR;
    // O loop tem 8 compassos; os acordes C–G–Am–F repetem na segunda metade.
    const chord = CHORDS[bar % CHORDS.length];
    const barDur = STEP_DUR * STEPS_PER_BAR;

    // pad do acorde: no primeiro passo do compasso, attack lento, sustain do compasso
    if (inBar === 0) {
      for (const freq of chord) {
        this.pad(ctx, freq, t, barDur * 1.05);
      }
      this.bass(ctx, chord[0] / 2, t, barDur * 0.9);
    }

    // melodia de caixinha: esparsa e variada (determinística por passo);
    // à noite fica ainda mais rara — a trilha "aconchega" com o dia
    const seed = (step * 73 + bar * 17) % 97;
    const plays = seed % 5 === 0 || seed % 11 === 0;
    if (plays && (!this.night || seed % 3 === 0)) {
      const note = MELODY_SCALE[(step * 3 + bar) % MELODY_SCALE.length];
      const swing = seed % 7 === 0 ? STEP_DUR / 2 : 0;
      this.musicBox(ctx, note, t + swing);
    }
  }

  /** Nota de caixinha de música: seno + parcial, ataque seco, cauda longa. */
  private musicBox(ctx: AudioContext, freq: number, t: number): void {
    if (!this.musicGain) return;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.12, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
    env.connect(this.musicGain);
    for (const [mult, gain] of [[1, 1], [4, 0.18]] as const) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq * mult;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g);
      g.connect(env);
      osc.start(t);
      osc.stop(t + 1.2);
    }
  }

  /** Pad suave: triangle com attack/release longos. */
  private pad(ctx: AudioContext, freq: number, t: number, dur: number): void {
    if (!this.musicGain) return;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.035, t + 0.5);
    env.gain.setValueAtTime(0.035, t + dur * 0.7);
    env.gain.linearRampToValueAtTime(0.0001, t + dur);
    env.connect(this.musicGain);
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = freq;
    osc.detune.value = 4;
    osc.connect(env);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private bass(ctx: AudioContext, freq: number, t: number, dur: number): void {
    if (!this.musicGain) return;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.07, t + 0.06);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    env.connect(this.musicGain);
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    osc.connect(env);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** Ambiência: pássaros de dia, grilos à noite — esparso, nunca compulsivo. */
  private scheduleAmbient(ctx: AudioContext): void {
    if (this.muted) return;
    if (!this.night && Math.random() < 0.34) {
      this.birdChirp(ctx, ctx.currentTime + Math.random() * 0.8);
    } else if (this.night && Math.random() < 0.4) {
      this.cricket(ctx, ctx.currentTime + Math.random() * 0.8);
    }
  }

  private birdChirp(ctx: AudioContext, t: number): void {
    const notes = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < notes; i++) {
      const at = t + i * 0.11;
      const freq = 2350 - i * 180 - Math.random() * 120;
      this.blipAt(ctx, freq, 0.07, at, 0.045, "sine");
    }
  }

  private cricket(ctx: AudioContext, t: number): void {
    for (let i = 0; i < 5; i++) {
      this.blipAt(ctx, 4250, 0.035, t + i * 0.062, 0.02, "sine");
    }
  }

  private blipAt(
    ctx: AudioContext,
    freq: number,
    dur: number,
    t: number,
    gain: number,
    type: OscillatorType
  ): void {
    if (!this.master) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.012);
    env.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  playSfx(id: SfxId): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    switch (id) {
      case "ui-click":
        this.blip(ctx, 660, 0.05, "sine", 0.18);
        break;
      case "purchase":
        this.blip(ctx, 523, 0.08, "triangle", 0.2);
        window.setTimeout(() => this.blip(ctx, 784, 0.12, "triangle", 0.2), 90);
        break;
      case "checkin":
        this.blip(ctx, 440, 0.1, "sine", 0.2);
        window.setTimeout(() => this.blip(ctx, 587, 0.14, "sine", 0.2), 110);
        break;
      case "checkout":
        // arpejo curtinho de recompensa
        [523, 659, 784].forEach((f, i) =>
          window.setTimeout(() => this.blip(ctx, f, 0.12, "triangle", 0.22), i * 100)
        );
        break;
      case "meow":
        this.meow(ctx);
        break;
      case "toy":
        this.blip(ctx, 300, 0.06, "square", 0.08);
        window.setTimeout(() => this.blip(ctx, 480, 0.07, "square", 0.08), 70);
        break;
      case "error":
        this.blip(ctx, 180, 0.15, "sawtooth", 0.1);
        break;
      case "step":
        // passinho: bem baixo, pitch com leve variação pra não cansar
        this.blip(ctx, 130 + Math.random() * 40, 0.05, "triangle", 0.045);
        break;
    }
  }

  private blip(
    ctx: AudioContext,
    freq: number,
    dur: number,
    type: OscillatorType,
    gain: number
  ): void {
    if (!this.master) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.setValueAtTime(gain, ctx.currentTime);
    env.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(env);
    env.connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  /** Miado suave: glide de frequência com envelope lento. */
  private meow(ctx: AudioContext): void {
    if (!this.master) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const t = ctx.currentTime;
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.linearRampToValueAtTime(700, t + 0.12);
    osc.frequency.linearRampToValueAtTime(430, t + 0.38);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.16, t + 0.08);
    env.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    osc.connect(env);
    env.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.45);
  }
}

export const audio = new AudioService();
