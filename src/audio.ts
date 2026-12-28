// ---------------------------------------------------------------------------
// Som ambiente 100% procedural com Web Audio API. Sem arquivos de audio.
// Camadas: drone baixo, zumbido eletrico (fluorescente), vento/gotejamento
// aleatorio, rangido ocasional de porta, batida cardiaca distante.
// ---------------------------------------------------------------------------

export class HorrorAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private started = false;

  /** Deve ser chamado a partir de um gesto do usuario (clique). */
  start(): void {
    if (this.started) {
      void this.ctx?.resume();
      return;
    }
    this.started = true;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctor();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);

    this.drone();
    this.electricalHum();
    this.wind();
    this.scheduleDrip();
    this.scheduleCreak();
    this.scheduleHeartbeat();
  }

  /** 0..1: usado para modulação (ex: proximidade da luz de emergencia). */
  setTension(t: number): void {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(0.45 + t * 0.25, this.ctx.currentTime, 0.5);
  }

  // --- drone grave contínuo -------------------------------------------------
  private drone(): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = 0.10;
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = 38;
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    o2.frequency.value = 57.3; // batimento com o drone
    const o2g = ctx.createGain();
    o2g.gain.value = 0.4;
    // LFO lento modulando o volume do drone (respiracao do predio)
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.045;
    lfo.connect(lfoG).connect(g.gain);
    o1.connect(g);
    o2.connect(o2g).connect(g);
    g.connect(this.master!);
    o1.start(); o2.start(); lfo.start();
  }

  // --- zumbio de fluorescente (120hz + harmônicos) ---------------------------
  private electricalHum(): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = 0.018;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = 120;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 4;
    o.connect(f).connect(g).connect(this.master!);
    o.start();
    // oscilacao de defeito
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 7.3;
    const lg = ctx.createGain();
    lg.gain.value = 0.008;
    lfo.connect(lg).connect(g.gain);
    lfo.start();
  }

  // --- vento: ruido filtrado ---------------------------------------------------
  private wind(): void {
    const ctx = this.ctx!;
    const size = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, size, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < size; i++) {
      // ruido rosa aproximado
      const white = Math.random() * 2 - 1;
      last = last * 0.97 + white * 0.03;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 380;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lg = ctx.createGain();
    lg.gain.value = 0.03;
    lfo.connect(lg).connect(g.gain);
    src.connect(f).connect(g).connect(this.master!);
    src.start();
    lfo.start();
  }

  // --- gotejamento aleatorio ----------------------------------------------------
  private scheduleDrip(): void {
    const next = 2 + Math.random() * 7;
    setTimeout(() => { this.drip(); this.scheduleDrip(); }, next * 1000);
  }

  private drip(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    const f0 = 900 + Math.random() * 700;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.4, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    // eco simples
    const d = ctx.createDelay(0.5);
    d.delayTime.value = 0.17;
    const dg = ctx.createGain();
    dg.gain.value = 0.35;
    o.connect(g);
    g.connect(this.master!);
    g.connect(d);
    d.connect(dg).connect(this.master!);
    o.start(t);
    o.stop(t + 0.3);
  }

  // --- rangido de porta ocasional --------------------------------------------------
  private scheduleCreak(): void {
    const next = 9 + Math.random() * 22;
    setTimeout(() => { this.creak(); this.scheduleCreak(); }, next * 1000);
  }

  private creak(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(160, t);
    o.frequency.linearRampToValueAtTime(90 + Math.random() * 60, t + 0.8);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 500;
    f.Q.value = 9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    o.connect(f).connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + 1.1);
  }

  // --- batida cardiaca distante ------------------------------------------------------------
  private scheduleHeartbeat(): void {
    const next = 6 + Math.random() * 10;
    setTimeout(() => { this.heartbeat(); this.scheduleHeartbeat(); }, next * 1000);
  }

  private heartbeat(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const thump = (dt: number, vol: number) => {
      const t = ctx.currentTime + dt;
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(52, t);
      o.frequency.exponentialRampToValueAtTime(30, t + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + 0.25);
    };
    thump(0, 0.14);
    thump(0.28, 0.09);
  }
}