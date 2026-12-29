// ---------------------------------------------------------------------------
// Web Audio API com arquivos locais e efeitos procedurais.
// Camadas: drone baixo, zumbido eletrico (fluorescente), vento/gotejamento
// aleatorio, rangido ocasional de porta, batida cardiaca distante.
// ---------------------------------------------------------------------------

import { logInfo, logDebug, logWarn } from './logger';
import { assetUrl } from './assets';

const VOL_KEY = 'hospicio_volume';

export class HorrorAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private started = false;
  private volume = 0.55;
  private fadeEnd = 0;
  private listeners: Array<(v: number) => void> = [];

  /** Buffers de SFX carregados (id -> AudioBuffer). Fallback: sintese. */
  private sfx: Record<string, AudioBuffer> = {};
  private stepSrc: AudioBufferSourceNode | null = null;
  private stepGain: GainNode | null = null;
  private lastStep = 0;
  private stepCounter = 0;
  private sfxTimer = 0;

  /** Deve ser chamado a partir de um gesto do usuario (clique). */
  start(): void {
    if (this.started) {
      void this.ctx?.resume();
      return;
    }
    // reusa o ctx/master do preload se existir (evita AudioContext duplo)
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    } else {
      // ctx do preload pode estar suspenso (autoplay); o clique resolve
      void this.ctx.resume();
    }
    this.started = true;
    const ctx = this.ctx;

    const gain = this.master!.gain;
    gain.setValueAtTime(0, ctx.currentTime);
    this.fadeEnd = ctx.currentTime + 1.5;
    gain.linearRampToValueAtTime(this.volume, this.fadeEnd);

    // trilha gerada (loop) se o arquivo existir; senao, drone sintetizado
    if (!this.musicSource && !this.playMusic()) {
      this.drone();
    }
    this.electricalHum();
    this.wind();
    this.scheduleDrip();
    this.scheduleCreak();
    this.scheduleHeartbeat();
    this.initSteps();
  }

  /** Restaura o volume salvo (localStorage); chamado no boot, antes do loading. */
  restoreVolume(): void {
    try {
      const saved = localStorage.getItem(VOL_KEY);
      if (saved !== null) {
        const v = parseFloat(saved);
        if (Number.isFinite(v)) {
          this.volume = Math.max(0, Math.min(1, v));
          if (this.master) this.master.gain.value = this.volume;
        }
      }
    } catch { /* localStorage indisponivel */ }
  }

  /** Chamado pelo jogo ao entrar/sair de pointer lock (pausa quando ESC). */
  setPaused(paused: boolean): void {
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  /**
   * Atualizacao por frame: SFX posicionais aleatorios (porta, gotejamento,
   * lamcade, respiracao, vento, metal) perto do jogador quando os arquivos
   * gerados estao disponiveis. dt em segundos.
   */
  tick(dt: number, camPos: { x: number; y: number; z: number }): void {
    if (!this.started || !this.ctx) return;
    this.sfxTimer -= dt;
    if (this.sfxTimer > 0) return;
    this.sfxTimer = 6 + Math.random() * 14;
    const spots = [
      { x: -1.4, y: 1.2, z: 13.8 },  // porta do necropsio
      { x: 0.9, y: 1.0, z: 6 },      // goteira corredor
      { x: 0, y: 2.9, z: 13 },       // luminaria necropsio
      { x: 1.3, y: 1.2, z: 31.5 },   // porta do hospicio
      { x: 0, y: 2.9, z: 32 },       // luminaria do quarto
      { x: -7, y: 1.2, z: 14 },      // interior necropsia
      { x: 6.6, y: 1.2, z: 32 },     // interior quarto
    ];
    const pos = spots[Math.floor(Math.random() * spots.length)];
    const names = ['door', 'drip', 'hum', 'breath', 'wind', 'metal'];
    const name = names[Math.floor(Math.random() * names.length)];
    // so toca se o som gerado existe (caso contrario os schedulers cobrem)
    if (this.sfx[name]) this.playSfx(name, pos, 0.8);
  }

  /** Volume 0..1; notifica listeners (UI do menu). Persistido em localStorage. */
  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.1);
    }
    try { localStorage.setItem(VOL_KEY, String(this.volume)); } catch { /* indisponivel */ }
    for (const fn of this.listeners) fn(this.volume);
  }

  currentVolume(): number {
    return this.volume;
  }

  onVolumeChange(fn: (v: number) => void): void {
    this.listeners.push(fn);
  }

  /** 0..1: usado para modulação (ex: proximidade da luz de emergencia). */
  setTension(t: number): void {
    if (!this.ctx || !this.master) return;
    if (this.ctx.currentTime < this.fadeEnd) return;
    this.master.gain.setTargetAtTime(this.volume * (0.8 + t * 0.4), this.ctx.currentTime, 0.5);
  }

  // --- arquivos de audio gerados --------------------------------------------
  /**
   * Carrega (manifest: id -> arquivo) os assets de audio do ComfyUI.
   * Chamar antes de start(); se nao houver ctx ainda, guarda para o start().
   */
  private pendingMusic: string | null = null;
  private pendingSfx: Array<[string, string]> = [];

  loadFiles(manifest: Record<string, string> | null): void {
    if (!manifest) return;
    if (manifest['aud_music']) this.pendingMusic = assetUrl(manifest['aud_music']);
    const map: Record<string, string> = {
      aud_door: 'door', aud_drip: 'drip', aud_hum: 'hum',
      aud_steps: 'steps', aud_breath: 'breath', aud_wind: 'wind', aud_metal: 'metal',
    };
    for (const [key, short] of Object.entries(map)) {
      if (manifest[key]) this.pendingSfx.push([short, assetUrl(manifest[key])]);
    }
    // se o audio ja comecou, decodifica agora
    if (this.ctx) void this.decodePending();
  }

  private async decodePending(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.pendingMusic) {
      const url = this.pendingMusic;
      this.pendingMusic = null;
      const t = performance.now();
      try {
        const buf = await this.fetchDecode(url);
        this.musicBuffer = buf;
        logDebug(`[audio] trilha decodificada em ${Math.round(performance.now() - t)}ms (${buf.duration.toFixed(1)}s)`);
        // (re)inicia a trilha se o jogo ja comecou sem ela
        if (this.started && !this.musicSource) this.playMusic();
      } catch (e) {
        logWarn(`[audio] trilha falhou em ${Math.round(performance.now() - t)}ms, usando drone sintetizado:`, e);
      }
    }
    for (const [short, url] of this.pendingSfx) {
      const t = performance.now();
      try {
        this.sfx[short] = await this.fetchDecode(url);
        logDebug(`[audio] sfx '${short}' decodificado em ${Math.round(performance.now() - t)}ms`);
      } catch (e) {
        logWarn(`[audio] sfx '${short}' falhou em ${Math.round(performance.now() - t)}ms:`, url, e);
      }
    }
    this.pendingSfx = [];
    // diagnostico: o que carregou de verdade? (tecla 0 no dev toca tudo)
    logInfo(`[audio] ${Object.keys(this.sfx).length} efeitos carregados, trilha: ${this.musicBuffer ? 'ok' : 'fallback'}`);
  }

  /**
   * Pre-carregamento (etapa do loading): decodifica musica + SFX ANTES do
   * jogo comecar, para o usuario ouvir os mp3 reais desde o inicio e o
   * diagnostico aparecer no console durante o loading. Idempotente.
   */
  async preload(): Promise<void> {
    if (this.preloadDone) return;
    this.preloadDone = true;
    // garante ctx sem tocar nada (start() criaria drone/schedulers)
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    // O contexto suspenso permite decodificar. Só iniciar fontes no clique.
    this.windBuffer = this.createWindBuffer();
    await this.decodePending();
    if (this.musicBuffer && this.started && !this.musicSource) this.playMusic();
  }
  private preloadDone = false;

  /** ids dos SFX que tem buffer gerado (para o teste do dev). */
  loadedSfxIds(): string[] {
    return Object.keys(this.sfx);
  }

  hasMusicBuffer(): boolean {
    return this.musicBuffer !== null;
  }

  /** Existe sintese de fallback para este som? (usado no painel de teste) */
  hasFallback(id: string): boolean {
    return id === 'drip' || id === 'door'; // os unicos com sintese dedicada
  }

  /**
   * TESTE (painel do menu): toca UM som especifico, original (mp3) ou
   * fallback (sintetizado). Loga cada disparo.
   */
  playTestSound(id: string, kind: 'original' | 'fallback'): void {
    if (!this.ctx || !this.master) return;
    void this.ctx.resume();
    if (kind === 'original') {
      if (id === 'music') {
        if (this.musicBuffer) {
          if (!this.musicSource) this.playMusic();
          else { // reinicia a trilha para o teste
            this.musicSource.stop();
            this.musicSource = null;
            this.playMusic();
          }
          logInfo('som: trilha original (loop)');
        }
        return;
      }
      const buf = this.sfx[id];
      if (buf) {
        this.playSfx(id, undefined, 0.9);
        logInfo(`som: ${id} original (${buf.duration.toFixed(1)}s)`);
      }
      return;
    }
    // fallback sintetizado
    if (id === 'drip') { this.drip(); logInfo('som: drip (fallback sintetizado)'); }
    else if (id === 'door') { this.creak(); logInfo('som: door (fallback sintetizado)'); }
    else if (id === 'hum') { this.electricalHum(); logInfo('som: hum (fallback sintetizado)'); }
    else if (id === 'wind') { this.wind(); logInfo('som: wind (fallback sintetizado)'); }
  }

  /**
   * TESTE (dev): toca um SFX gerado por vez, com pausa entre eles, para o
   * usuario ouvir cada um. Se nao houver buffer, avisa no console.
   */
  previewAllSfx(onDone?: () => void): void {
    if (!this.ctx || !this.master) return;
    const names = Object.keys(this.sfx);
    if (!names.length) {
      console.warn('[audio] nenhum SFX carregado para testar (fallback sempre)');
      onDone?.();
      return;
    }
    let i = 0;
    const next = () => {
      if (i >= names.length) { onDone?.(); return; }
      const name = names[i++];
      console.info('[audio] TESTE SFX:', name);
      this.playSfx(name, undefined, 0.9);
      const buf = this.sfx[name];
      setTimeout(next, Math.min((buf ? buf.duration : 2) * 1000 + 600, 6000));
    };
    next();
  }

  private musicBuffer: AudioBuffer | null = null;
  private musicSource: AudioBufferSourceNode | null = null;

  private async fetchDecode(url: string): Promise<AudioBuffer> {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('http ' + res.status + ' ' + url);
    const data = await res.arrayBuffer();
    return await this.ctx!.decodeAudioData(data);
  }

  /** Toca a trilha em loop. Retorna false se nao ha buffer (fallback drone). */
  private playMusic(): boolean {
    if (!this.ctx || !this.master || !this.musicBuffer) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = this.musicBuffer;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0.5;
    src.connect(g).connect(this.master);
    src.start();
    this.musicSource = src;
    return true;
  }

  /** SFX posicional a partir do buffer gerado; senao, fallback sintetizado. */
  private playSfx(name: string, position?: { x: number; y: number; z: number }, vol = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const buf = this.sfx[name];
    if (!buf) {
      // fallback: sintetizes existentes
      if (name === 'drip') { this.drip(); logDebug('som: drip (fallback sintetizado)'); }
      else if (name === 'door') { this.creak(); logDebug('som: door (fallback sintetizado)'); }
      return;
    }
    logDebug(`som: ${name} original`);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g);
    if (position) {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.5;
      panner.rolloffFactor = 1.2;
      panner.positionX.value = position.x;
      panner.positionY.value = position.y;
      panner.positionZ.value = position.z;
      g.connect(panner).connect(this.master);
    } else {
      g.connect(this.master);
    }
    src.start();
  }

  /** Passos ao andar: chamado no loop do jogo quando o jogador se move. */
  footstep(moving: boolean, sprint: boolean, camPos: { x: number; y: number; z: number }): void {
    if (!this.ctx || !moving) return;
    const now = this.ctx.currentTime;
    const interval = sprint ? 0.32 : 0.48;
    if (now - this.lastStep < interval) return;
    this.lastStep = now;
    this.stepCounter++;
    const buf = this.sfx['steps'];
    if (!buf) return; // passos sintetizados abaixo (marcacao leve)
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    // toca um pedaco curto do loop de passos, com pitch levemente variado
    const dur = Math.min(buf.duration, 0.5);
    const offset = Math.random() * Math.max(0, buf.duration - dur - 0.05);
    src.playbackRate.value = 0.95 + Math.random() * 0.1;
    const g = this.ctx.createGain();
    g.gain.value = sprint ? 0.5 : 0.35;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.positionX.value = camPos.x;
    panner.positionY.value = camPos.y - 1.4;
    panner.positionZ.value = camPos.z;
    src.connect(g).connect(panner).connect(this.master!);
    src.start(0, offset, dur);
    void this.stepSrc; void this.stepGain;
  }

  private initSteps(): void {
    // placeholder: os passos sao disparados por footstep() no loop do jogo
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
  private windBuffer: AudioBuffer | null = null;

  private createWindBuffer(): AudioBuffer {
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
    return buf;
  }

  private wind(): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.windBuffer ?? this.createWindBuffer();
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
