import {
  Scene, Color3, Color4, Vector3, UniversalCamera, WebGPUEngine, Engine,
  DefaultRenderingPipeline, ParticleSystem, Texture, SpotLight, HemisphericLight,
  ShadowGenerator, RenderTargetTexture, Light, MeshBuilder, StandardMaterial,
  PBRMaterial, Mesh,
} from '@babylonjs/core';
import { buildWorld, cullStaticWorld, WorldResult, isEmergencyLight } from './world';
import { HorrorAudio } from './audio';
import { LightDirector, lightBudget } from './lightDirector';
import { loadManifest, placeModel, loadSurfaceTextures, assetUrl } from './assets';
import {
  placeGore, loadGoreLevel, saveGoreLevel, nextGoreLevel,
} from './gore';
import type { GoreLevel } from './gore';
import { logInfo, logDebug, logWarn, logError, toggleLogLevel, logLevel } from './logger';
import { loadGpuPref, saveGpuPref, prefLabel, type GpuPreference } from './gpu';

// ---------------------------------------------------------------------------
// Jogo: cena, camera em primeira pessoa, controles, efeitos e loop.
// ---------------------------------------------------------------------------

export class Game {
  readonly engine: WebGPUEngine | Engine;
  scene!: Scene; // criada em init(), apos a engine inicializar
  private world!: WorldResult;
  private lightDirector!: LightDirector;
  private materialLights!: number;
  private camera!: UniversalCamera;
  private audio = new HorrorAudio();
  private flashlight!: SpotLight;
  private flashlightOn = false;
  // gore level escolhido no menu (persistido em localStorage)
  private goreLevel: GoreLevel = loadGoreLevel();
  private pipeline!: DefaultRenderingPipeline;
  private dustPS!: ParticleSystem;
  private dripPS!: ParticleSystem;
  private clock = 0;
  private keys = new Set<string>();
  private readonly forward = Vector3.Zero();
  private readonly right = Vector3.Zero();
  private readonly movement = Vector3.Zero();
  private menuEl: HTMLElement;
  private hudEl: HTMLElement;
  private fpsEl: HTMLElement;
  private started = false;
  private flickerState = 1;
  private flickerTimer = 0;
  private lastBobPhase: number | undefined;
  private fpsAccum = 0;
  private fpsFrames = 0;
  // cache de materiais animados (evita scene.materials.find a cada frame)
  private tubeMat: (StandardMaterial & { emissiveColor: Color3 }) | null = null;
  private redLampMat: (StandardMaterial & { emissiveColor: Color3 }) | null = null;
  // spots de goteira pre-criados (evita 4 new Vector3 por frame)
  private dripSpots: Vector3[] = [];
  private canvas: HTMLCanvasElement;
  private engineOverride: Engine | null;
  // limitacao de framerate: 60 (padrao) ou 0 (sem limite). Toggle no menu.
  private fpsCap = 60;

  constructor(canvas: HTMLCanvasElement, webgpu = true, engineOverride?: Engine,
    powerPreference: GpuPreference = 'auto') {
    this.canvas = canvas;
    this.menuEl = document.getElementById('menu')!;
    this.hudEl = document.getElementById('hud')!;
    this.fpsEl = document.getElementById('fps')!;
    this.engineOverride = engineOverride ?? null;

    if (engineOverride) {
      // usado por testes (NullEngine): nao cria WebGPU/WebGL
      this.engine = engineOverride;
    } else if (webgpu) {
      this.engine = new WebGPUEngine(canvas, {
        antialias: false,
        stencil: false,
        // Sem negociar os limites, o device pode ficar no mínimo padrão
        // mesmo que o adaptador aceite mais blocos de uniforms.
        setMaximumLimits: true,
        powerPreference: powerPreference === 'auto' ? undefined : powerPreference,
      });
    } else {
      this.engine = new Engine(canvas, false, {
        stencil: false,
        preserveDrawingBuffer: /firefox/i.test(navigator.userAgent),
        powerPreference: powerPreference === 'auto' ? 'default' : powerPreference,
      });
    }
    // IMPORTANTE: a Scene so e criada em init(), depois de engine inicializada.
    // A engine WebGPU so populara _features/_caps dentro do initAsync(); criar
    // a Scene no construtor crashava com "_features is undefined" (Firefox).
  }

  private initEngine(): Promise<void> | void {
    if (this.engine instanceof WebGPUEngine) {
      return this.engine.initAsync();
    }
  }

  private createScene(): void {
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.005, 0.006, 0.008, 1);
    this.scene.collisionsEnabled = true;
    this.scene.skipPointerMovePicking = true;
    this.scene.gravity = new Vector3(0, -0.12, 0);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.07;
    this.scene.fogColor = new Color3(0.02, 0.023, 0.028);
    this.scene.ambientColor = new Color3(0.06, 0.06, 0.07);
  }

  async init(): Promise<void> {
    await this.initEngine();
    this.createScene();
    this.showLoading(0.05, 'preparando o hospicio...');
    if (!this.engineOverride) {
      this.engine.renderEvenInBackground = false;
      this.applyFpsCap();
      const info = this.engine.getInfo();
      logInfo(`[gpu] ${this.engine.name}: ${info.vendor} ${info.renderer}`);
      this.engine.onContextLostObservable.add(() => {
        logError('[gpu] contexto de renderização perdido');
        this.audio.setPaused(true);
        this.showGpuLostOverlay();
      });
      this.engine.onContextRestoredObservable.add(() => {
        document.getElementById('gpuLost')?.remove();
        if (this.started && this.menuEl.classList.contains('hidden')) this.audio.setPaused(false);
      });
      window.addEventListener('resize', () => this.engine.resize());
      (window as unknown as Record<string, unknown>).__game = this;
      void this.loadGeneratedAssets().catch(error => {
        console.error('[loading] falha ao preparar a cena', error);
        this.showLoading(1, 'Falha ao carregar o jogo. Recarregue a página para tentar novamente.');
      });
    } else {
      this.buildScene();
      this.bindInput();
    }
  }

  /** Overlay de recuperacao quando a GPU morre (OOM/crash). */
  private showGpuLostOverlay(): void {
    if (document.getElementById('gpuLost')) return;
    const el = document.createElement('div');
    el.id = 'gpuLost';
    el.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(5,3,4,0.96);' +
      'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
      'color:#c8b8a8;font-family:monospace;text-align:center;padding:24px;gap:14px;';
    el.innerHTML =
      '<div style="color:#e08080;font-size:18px;letter-spacing:0.15em;">CONEXÃO COM A GPU PERDIDA</div>' +
      '<div style="max-width:520px;font-size:13px;line-height:1.6;color:#a89890;">' +
      'Aguardando a recuperação do dispositivo. Se o problema persistir, reinicie o jogo.' +
      '</div>';
    const btn = document.createElement('button');
    btn.textContent = 'RECOMEÇAR';
    btn.style.cssText = 'margin-top:8px;padding:10px 28px;background:#2a0d0d;color:#e0b0a0;' +
      'border:1px solid #7d1f1f;font-family:monospace;font-size:14px;cursor:pointer;letter-spacing:0.1em;';
    btn.addEventListener('click', () => location.reload());
    el.appendChild(btn);
    document.body.appendChild(el);
  }

  private loadingEl: HTMLElement | null = null;
  private loadingBar: HTMLElement | null = null;

  private showLoading(frac: number, msg: string): void {
    if (!this.loadingEl) {
      this.loadingEl = document.createElement('div');
      this.loadingEl.id = 'loading';
      this.loadingEl.innerHTML =
        '<div class="load-title">HOSPÍCIO SÃO JUDAS</div>' +
        '<div class="load-bar"><div class="load-fill"></div></div>' +
        '<div class="load-msg"></div>';
      document.body.appendChild(this.loadingEl);
      this.loadingBar = this.loadingEl.querySelector<HTMLElement>('.load-fill');
      this.elMsg = this.loadingEl.querySelector<HTMLElement>('.load-msg');
    }
    if (this.loadingBar) this.loadingBar.style.width = Math.round(frac * 100) + '%';
    if (this.elMsg) this.elMsg.textContent = msg;
  }

  private elMsg: HTMLElement | null = null;

  private hideLoading(): void {
    if (this.loadingEl) {
      this.loadingEl.classList.add('done');
      const el = this.loadingEl;
      setTimeout(() => el.remove(), 900);
      this.loadingEl = null;
    }
  }

  /** Aplica os assets gerados pelo ComfyUI; cada um com fallback procedural. */
  private async loadGeneratedAssets(): Promise<void> {
    const t0 = performance.now();
    const manifest = await loadManifest();
    this.audio.restoreVolume();
    this.audio.loadFiles(manifest);
    const audioReady = this.audio.preload().catch(error => console.warn('[audio] preload', error));
    this.setupTitleArt(manifest);
    this.showLoading(0.15, 'texturas e cartazes...');
    this.buildScene(await loadSurfaceTextures(this.scene, manifest));
    this.applyWallArtifacts(manifest);
    this.showLoading(0.3, 'objetos 3D...');
    await this.applyModels(manifest);
    this.showLoading(0.6, 'detalhes do cenário...');
    const gore = await placeGore(this.scene, this.world.flickerRoot, this.world.mats, this.goreLevel, manifest);
    for (const m of gore.meshes) this.flashShadow?.addShadowCaster(m, false);
    this.world.casters.push(...gore.meshes);
    await audioReady;

    // O loader glTF 7.x aumenta maxSimultaneousLights de TODOS os materiais
    // para scene.lights.length, incluindo luzes desligadas. Corrigir depois
    // da última importação, antes de compilar o primeiro material.
    for (const mat of this.scene.materials) {
      if (mat instanceof StandardMaterial || mat instanceof PBRMaterial) {
        mat.maxSimultaneousLights = this.materialLights;
      }
    }
    this.lightDirector.update(this.camera.position, 1);
    this.showLoading(0.75, 'compilando shaders...');
    await this.warmup();
    cullStaticWorld(this.scene);
    this.bindInput();
    this.hideLoading();
    logInfo(`[loading] concluído em ${Math.round(performance.now() - t0)}ms`);
  }

  /** Compila também as malhas fora do campo de visão sem mover a câmera.
   * O fim do render da cena ainda antecede o envio dos comandos no WebGPU.
   * Aguarda a fila só no loading, nunca no caminho normal de cada quadro. */
  private async warmup(): Promise<void> {
    const { scene, engine } = this;
    const deadline = performance.now() + 30000;
    const frame = async () => {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      engine.beginFrame();
      try { scene.render(); } finally { engine.endFrame(); }
    };
    scene.skipFrustumClipping = true;
    try {
      this.flashlight.intensity = 30;
      // Goteiras emitem pouco. Forçar a primeira partícula antes de
      // apresentar o menu compila também o pipeline de transparência.
      this.dripPS.emitter = this.dripAnchor(this.camera.position);
      this.dripPS.manualEmitCount = 1;
      this.dustPS.manualEmitCount = 1;
      do {
        await frame();
        if (performance.now() > deadline) {
          logWarn(`[loading] tempo limite de compilação, ${scene.getWaitingItemsCount()} pendências`);
          break;
        }
      } while (!scene.isReady());
      this.showLoading(0.95, 'preparando iluminação...');
      await frame();
    } finally {
      this.dripPS.manualEmitCount = -1;
      this.dustPS.manualEmitCount = -1;
      scene.skipFrustumClipping = false;
      this.flashlight.intensity = 0;
      this.setShadowRefresh(false);
    }
    await frame();
    if (engine instanceof WebGPUEngine) {
      await engine._device.queue.onSubmittedWorkDone();
    } else if (engine.webGLVersion >= 2) {
      // Alguns drivers terminam de especializar os programas nos primeiros
      // desenhos. Aquecer também a cena com o descarte normal da câmera.
      for (let i = 0; i < 8; i++) await frame();
      const gl = this.canvas.getContext('webgl2')!;
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) return;
      gl.flush();
      try {
        while (performance.now() < deadline && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
          await new Promise(resolve => setTimeout(resolve, 8));
        }
      } finally {
        gl.deleteSync(fence);
      }
    }
  }

  /** Quadros/cartazes gerados pendurados nas paredes + prontuario na mesa. */
  private applyWallArtifacts(manifest: Record<string, string> | null): void {
    if (!manifest) return;
    const scene = this.scene;
    const world = this.world.flickerRoot;
    const posters: Array<{ key: string; x: number; y: number; z: number; ry: number; w: number; h: number }> = [
      { key: 'img_poster1', x: -1.58, y: 1.9, z: 4, ry: Math.PI / 2, w: 0.7, h: 0.95 },
      { key: 'img_poster2', x: 1.58, y: 1.9, z: 10, ry: -Math.PI / 2, w: 0.6, h: 0.8 },
      { key: 'img_poster3', x: -12.48, y: 1.9, z: 11, ry: Math.PI / 2, w: 0.8, h: 1.0 },
      { key: 'img_poster4', x: 11.48, y: 1.9, z: 30.5, ry: -Math.PI / 2, w: 0.7, h: 0.9 },
      { key: 'img_poster5', x: -1.58, y: 1.85, z: 24, ry: Math.PI / 2, w: 0.55, h: 0.75 },
    ];
    for (const p of posters) {
      const file = manifest[p.key];
      if (!file) continue;
      const url = assetUrl(file);
      const plane = MeshBuilder.CreatePlane('poster_' + p.key, { width: p.w, height: p.h }, scene);
      plane.position.set(p.x, p.y, p.z);
      plane.rotation.y = p.ry;
      const mat = new StandardMaterial('posterMat_' + p.key, scene);
      const tex = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE,
        undefined, () => { plane.dispose(); mat.dispose(); });
      mat.diffuseTexture = tex;
      mat.specularColor = Color3.Black();
      mat.emissiveColor = new Color3(0.16, 0.15, 0.14); // levemente visivel no escuro
      plane.material = mat;
      plane.parent = world;
      // moldura simples
      const frame = MeshBuilder.CreateBox('posterFrame_' + p.key, { width: p.w + 0.06, height: p.h + 0.06, depth: 0.03 }, scene);
      frame.position.set(p.x + Math.sin(p.ry) * -0.02, p.y, p.z + Math.cos(p.ry) * -0.02);
      frame.rotation.y = p.ry;
      frame.parent = world;
    }
    // prontuario sobre a mesa de autofia
    const chartFile = manifest['img_chart'];
    if (chartFile) {
      const plane = MeshBuilder.CreatePlane('chart', { width: 0.24, height: 0.32 }, this.scene);
      plane.position.set(-6.6, 0.955, 13.2);
      plane.rotation.x = Math.PI / 2;
      plane.rotation.z = 0.7;
      const mat = new StandardMaterial('chartMat', scene);
      mat.diffuseTexture = new Texture(assetUrl(chartFile), scene);
      mat.specularColor = Color3.Black();
      plane.material = mat;
      plane.parent = world;
    }
  }

  /** Substitui props procedurais pelos GLB quando existirem. */
  private async applyModels(manifest: Record<string, string> | null): Promise<void> {
    if (!manifest) return;
    const scene = this.scene;
    const world = this.world;
    const targets: Parameters<typeof placeModel>[2][] = [];
    const add = (ids: string[], model: string, size: { targetHeight?: number; targetLength?: number }) => {
      // Os colisores propCol ficam fora da hierarquia visual e são reutilizados.
      for (const id of ids) targets.push({ id, model, ...size });
    };
    add(['wcM', 'wcW'], 'mdl_wheelchair', { targetHeight: 1 });
    add(['gurneyM0', 'gurneyM1', 'gurneyW'], 'mdl_gurney', { targetLength: 1.9 });
    add(['bedW0', 'bedW1', 'bedW2', 'bedW3', 'bedW4'], 'mdl_bed', { targetLength: 2 });
    add(['autopsyT'], 'mdl_autopsy', { targetLength: 2 });
    add(['ivM1', 'ivM2', 'ivW'], 'mdl_ivstand', { targetHeight: 1.8 });
    add(['chW1', 'chW2'], 'mdl_chair', { targetHeight: 0.9 });

    for (const placement of targets) {
      const node = scene.getTransformNodeByName(placement.id);
      if (!node) continue;
      const procedural = node.getChildren();
      const res = await placeModel(scene, node, placement, manifest);
      if (!res) continue;
      for (const child of procedural) child.dispose();
      for (const mesh of res.meshes) {
        if (!(mesh instanceof Mesh)) continue;
        this.flashShadow?.addShadowCaster(mesh, false);
        world.casters.push(mesh);
      }
    }
    world.casters = world.casters.filter(m => !m.isDisposed());
  }

  private flashShadow: ShadowGenerator | null = null;

  private uniformBlockLimit(): number {
    if (this.engine instanceof WebGPUEngine) {
      return this.engine.currentLimits.maxUniformBuffersPerShaderStage;
    }
    const gl = !this.engineOverride && this.engine.webGLVersion >= 2 && this.canvas.getContext('webgl2');
    if (gl) {
      return Math.min(gl.getParameter(gl.MAX_VERTEX_UNIFORM_BLOCKS), gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_BLOCKS));
    }
    return 8; // WebGL1 sem blocos de uniforms e NullEngine
  }

  private buildScene(textures?: Parameters<typeof buildWorld>[1]): void {
    const scene = this.scene;

    // --- camera em primeira pessoa ------------------------------------------
    const cam = new UniversalCamera('cam', new Vector3(0, 1.62, 1.5), scene);
    cam.setTarget(new Vector3(0, 1.55, 20));
    cam.minZ = 0.05;
    cam.fov = 1.15;
    cam.speed = 0.045;
    cam.inertia = 0.55;
    cam.angularSensibility = 2200;
    cam.checkCollisions = true;
    cam.applyGravity = false; // altura fixa em 1.62; colisão so horizontal
    // Ellipsoid da camera: corpo do jogador para colisao.
    // Y=0.6 com offset -0.6 cobre ~0.42..1.62 (do quase-chao ate a camera).
    // X/Z=0.2 (diametro 0.4) da boa colisao com caixas de props sem impedir
    // passagem por portas (~1.1m de vao).
    cam.ellipsoid = new Vector3(0.2, 0.6, 0.2);
    cam.ellipsoidOffset = new Vector3(0, -0.6, 0);
    cam.attachControl(this.canvas, true);
    // remove inputs de teclado padrao; controlamos no nosso loop
    cam.inputs.removeByType('FreeCameraKeyboardMoveInput');
    scene.activeCamera = cam;
    this.camera = cam;

    // --- lanterna com sombra -----------------------------------------------------
    // criada ANTES do cenario para ficar entre as primeiras luzes da cena:
    // o shader PBR so inclui as N primeiras (maxSimultaneousLights) e o
    // maximo de uniforms do fragment shader limita quantas cabem.
    const fl = new SpotLight('flashlight', new Vector3(0.12, -0.12, 0), new Vector3(0, 0, 1), Math.PI / 3.4, 12, scene);
    fl.falloffType = Light.FALLOFF_STANDARD; // sem queda fisica; intensidade classica funciona
    // comeca DESLIGADA: o jogador liga com F (o HUD destaca o comando)
    fl.intensity = 0;
    fl.diffuse = new Color3(1, 0.96, 0.88);
    fl.range = 26;
    fl.parent = cam;

    // ambiente minimo quase negro
    const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.08;
    hemi.diffuse = new Color3(0.35, 0.38, 0.42);
    hemi.groundColor = new Color3(0.08, 0.07, 0.06);

    // --- cenario (luzes criadas depois da lanterna, indices altos) --------------
    this.world = buildWorld(scene, textures);

    // cache dos materiais animados (piscam todo frame; evita find por nome)
    this.tubeMat = scene.materials.find(mm => mm.name === 'tube') as (StandardMaterial & { emissiveColor: Color3 }) ?? null;
    this.redLampMat = scene.materials.find(mm => mm.name === 'redLamp') as (StandardMaterial & { emissiveColor: Color3 }) ?? null;
    // spots de goteira pre-criados
    this.dripSpots = [
      new Vector3(0.9, WALL_H - 0.1, 6), new Vector3(-0.8, WALL_H - 0.1, 17),
      new Vector3(0.5, WALL_H - 0.1, 29), new Vector3(-6, WALL_H - 0.1, 11),
    ];

    const blocks = this.uniformBlockLimit();
    const budget = lightBudget(blocks, this.world.managedLights);
    this.materialLights = budget.total;
    this.lightDirector = new LightDirector(budget.points, true);
    logInfo(`[gpu] blocos por estágio: ${blocks}, luzes por material: ${budget.total} (${budget.points} locais)`);
    for (const def of this.world.managedLights) {
      this.lightDirector.add(def.light, def.radius, def.baseIntensity, def.priority);
    }

    // sombra suave da lanterna (blur exponential, barato o suficiente para 120fps)
    const flShadow = new ShadowGenerator(1024, fl);
    flShadow.useBlurExponentialShadowMap = true;
    flShadow.blurKernel = 16;
    flShadow.setDarkness(0.35);
    flShadow.bias = 0.0008;
    for (const m of this.world.casters) flShadow.addShadowCaster(m, false);
    this.flashShadow = flShadow;
    this.flashlight = fl;
    this.flashlightOn = false;

    // --- pipeline de pos-processamento ----------------------------------------------
    // Tone mapping ACES e sempre ligado (configuracao da cena, independe do
    // pipeline). O pipeline (bloom/grain/FXAA/vinheta) so em WebGPU: em WebGL2
    // (ex: Firefox) o pos-processamento da Babylon pode renderizar tela preta
    // sem lancar erro. Em WebGL2 comecemos SEM pipeline (a cena renderiza
    // direta e funciona); o jogador pode ligar com a tecla P se quiser o visual.
    this.setupToneMapping();
    if (this.engine instanceof WebGPUEngine) {
      this.createPipeline();
    } else {
      this.pipelineEnabled = false;
      console.info('[pp] WebGL2: pipeline desligado por padrao (tecla P liga)');
    }

    // --- particulas: poeira nos feixes de luz ----------------------------------------
    this.dustPS = makeDust(scene);
    // --- gotejamento visual ------------------------------------------------------------
    this.dripPS = makeDrips(scene);

    // luz de emergencia pulsante e tubos piscantes sao animados no update
  }

  private bindInput(): void {
    // versao no canto do menu (injetada pelo vite via __APP_VERSION__)
    const verEl = document.getElementById('version');
    if (verEl) {
      try { verEl.textContent = 'v' + __APP_VERSION__; } catch { verEl.textContent = ''; }
    }
    const kd = (e: KeyboardEvent) => {
      this.keys.add(e.code);
      if (e.code === 'KeyF') this.toggleFlashlight();
      // Teclas de DIAGNOSTICO: so em dev (npm run dev). Nao ficam na release.
      if (import.meta.env.DEV) {
        if (e.code === 'KeyP') this.togglePipeline();
        if (e.code === 'KeyT') this.canvasPresentTest();
        if (e.code === 'KeyO') this.stripOverlays();
        if (e.code === 'Digit0') this.toggleAudioTestPanel();
      }
    };
    const ku = (e: KeyboardEvent) => this.keys.delete(e.code);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);

    this.menuEl.addEventListener('click', () => this.begin());
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (locked) {
        // lock concedido: esconde o menu (ja escondido no clique, mas garante)
        this.menuEl.classList.add('hidden');
        this.audio.setPaused(false);
      } else if (this.started) {
        // lock perdido (ESC ou negacao apos o jogo comecar): pausa e mostra
        // o menu de novo. So age se o jogo ja tinha comecado.
        this.engine.stopRenderLoop(this.renderFrame);
        this.keys.clear();
        this.menuEl.classList.remove('hidden');
        this.audio.setPaused(true);
      }
    });
    this.setupVolumeControl();
  }

  /** Usa a arte do titulo (Krea) como fundo do menu, se existir. */
  private setupTitleArt(manifest: Record<string, string> | null): void {
    const art = manifest?.img_title;
    if (art) this.menuEl.style.background =
      `linear-gradient(rgba(5,3,4,0.55), rgba(0,0,0,0.85)), url("${assetUrl(art)}") center/cover no-repeat`;
  }

  /** Controles de volume no menu (M muda mudo/normal; botao +/- ajusta). */
  private setupVolumeControl(): void {
    const hint = this.menuEl.querySelector<HTMLElement>('.hint');
    if (!hint) return;
    const wrap = document.createElement('div');
    wrap.className = 'vol';
    wrap.innerHTML =
      '<button class="vbtn" data-d="-0.1">VOLUME -</button>' +
      '<span class="vlbl">VOLUME</span>' +
      '<button class="vbtn" data-d="0.1">VOLUME +</button>';
    hint.after(wrap);
    wrap.addEventListener('click', e => {
      e.stopPropagation(); // nao inicia o jogo
      const btn = (e.target as HTMLElement).closest<HTMLElement>('.vbtn');
      if (!btn) return;
      const d = parseFloat(btn.dataset.d || '0');
      this.audio.setVolume(this.audio.currentVolume() + d);
    });
    this.setupFpsToggle(wrap);
    this.setupGoreToggle(wrap);
    this.setupGpuToggle(wrap);
    this.setupAudioTestButton(wrap);
    this.setupLogLevelToggle(wrap);
  }

  private setupGpuToggle(anchor: HTMLElement): void {
    const btn = document.createElement('button');
    btn.className = 'vbtn';
    btn.id = 'gpuToggle';
    let pref = loadGpuPref();
    const info = this.engine.getInfo();
    const adapter = [info.vendor, info.renderer].filter(Boolean).join(' ');
    const updateLabel = () => {
      const pending = window.gpuSettings && pref !== window.gpuSettings.current;
      btn.textContent = `PREFERÊNCIA GPU: ${prefLabel(pref)}${pending ? ' (AO REABRIR)' : ''}`;
      btn.title = `Em uso: ${adapter}. O sistema pode ignorar a preferência.`;
    };
    updateLabel();
    btn.addEventListener('click', async e => {
      e.stopPropagation(); // nao inicia o jogo
      // cicla: auto -> high-performance (dedicada) -> low-power (integrada)
      const next = pref === 'auto' ? 'high-performance'
        : pref === 'high-performance' ? 'low-power'
          : 'auto';
      btn.disabled = true;
      const saved = await saveGpuPref(next);
      btn.disabled = false;
      if (!saved) {
        btn.textContent = 'ERRO AO SALVAR GPU';
        return;
      }
      pref = next;
      updateLabel();
      if (!window.gpuSettings) location.reload();
    });
    anchor.after(btn);
  }

  /**
   * Botao de teste de audio (so em DEV): abre um PAINEL com a lista de sons;
   * cada som tem botoes "ORIGINAL" (mp3 gerado) e "FALLBACK" (sintetizado),
   * e so toca o que o usuario clicou. No jogo tambem funciona a tecla 0.
   */
  private setupAudioTestButton(anchor: HTMLElement): void {
    if (!import.meta.env.DEV) return;
    const btn = document.createElement('button');
    btn.className = 'vbtn';
    btn.id = 'audioTest';
    btn.textContent = 'TESTAR SONS';
    btn.addEventListener('click', e => {
      e.stopPropagation(); // nao inicia o jogo
      this.toggleAudioTestPanel();
    });
    anchor.after(btn);
  }

  /** Painel de teste de sons: lista os sons e permite testar cada um. */
  private audioPanel: HTMLElement | null = null;

  private toggleAudioTestPanel(): void {
    if (this.audioPanel) {
      this.audioPanel.remove();
      this.audioPanel = null;
      return;
    }
    const panel = document.createElement('div');
    panel.id = 'audioTestPanel';
    panel.style.cssText =
      'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);' +
      'z-index:30;background:rgba(10,7,6,0.95);border:1px solid #3a332e;' +
      'padding:16px 20px;color:#b8b0a8;font-family:"Courier New",monospace;' +
      'font-size:12px;min-width:360px;';
    const title = document.createElement('div');
    title.textContent = 'TESTE DE SONS (clique para tocar)';
    title.style.cssText = 'letter-spacing:0.2em;margin-bottom:10px;color:#7d746a;';
    panel.appendChild(title);

    // sons: id interno -> rotulo; ORIGINAL = mp3 gerado, FALLBACK = sintetico
    const sons: Array<[string, string]> = [
      ['door', 'PORTA (rangido)'],
      ['drip', 'GOTEJAMENTO'],
      ['hum', 'ZUMBIDO FLUORESCENTE'],
      ['steps', 'PASSOS'],
      ['breath', 'RESPIRACAO'],
      ['wind', 'VENTO'],
      ['metal', 'METAL (batida)'],
      ['music', 'TRILHA (loop)'],
    ];
    const loaded = new Set(this.audio.loadedSfxIds());
    for (const [id, label] of sons) {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;align-items:center;margin:6px 0;';
      const lbl = document.createElement('span');
      lbl.textContent = label;
      lbl.style.cssText = 'flex:1;letter-spacing:0.1em;';
      row.appendChild(lbl);
      // ORIGINAL: mp3 gerado (se carregou)
      const hasOrig = id === 'music' ? this.audio.hasMusicBuffer() : loaded.has(id);
      const orig = document.createElement('button');
      orig.className = 'vbtn';
      orig.textContent = hasOrig ? 'ORIGINAL' : 'ORIGINAL (sem mp3)';
      orig.disabled = !hasOrig;
      orig.style.opacity = hasOrig ? '1' : '0.4';
      orig.addEventListener('click', e => {
        e.stopPropagation();
        this.playTestSound(id, 'original');
      });
      row.appendChild(orig);
      // FALLBACK: sintetizado (se existir sintese para aquele som)
      const hasFb = this.audio.hasFallback(id);
      const fb = document.createElement('button');
      fb.className = 'vbtn';
      fb.textContent = hasFb ? 'FALLBACK' : 'FALLBACK (n/a)';
      fb.disabled = !hasFb;
      fb.style.opacity = hasFb ? '1' : '0.4';
      fb.addEventListener('click', e => {
        e.stopPropagation();
        this.playTestSound(id, 'fallback');
      });
      row.appendChild(fb);
      panel.appendChild(row);
    }
    const close = document.createElement('button');
    close.className = 'vbtn';
    close.textContent = 'FECHAR';
    close.style.marginTop = '10px';
    close.addEventListener('click', e => {
      e.stopPropagation();
      this.toggleAudioTestPanel();
    });
    panel.appendChild(close);
    document.body.appendChild(panel);
    this.audioPanel = panel;
  }

  /** Toca um som especifico (original ou fallback) e loga. */
  private playTestSound(id: string, kind: 'original' | 'fallback'): void {
    logInfo(`teste de som: ${id} (${kind})`);
    this.audio.playTestSound(id, kind);
  }

  /** Botao LOG LEVEL: alterna DEBUG <-> INFO em qualquer perfil (persistido). */
  private setupLogLevelToggle(anchor: HTMLElement): void {
    const btn = document.createElement('button');
    btn.className = 'vbtn';
    btn.id = 'logLevel';
    const updateLabel = () => {
      btn.textContent = `LOG: ${logLevel().toUpperCase()}`;
    };
    updateLabel();
    btn.addEventListener('click', e => {
      e.stopPropagation(); // nao inicia o jogo
      toggleLogLevel();
      updateLabel();
    });
    anchor.after(btn);
  }

  /** Botao GORE LEVEL: cicla NO -> SMALL -> MEDIUM -> FULL (persistido). */
  private setupGoreToggle(anchor: HTMLElement): void {
    const btn = document.createElement('button');
    btn.className = 'vbtn';
    btn.id = 'goreToggle';
    const updateLabel = () => {
      btn.textContent = `GORE: ${this.goreLevel}`;
    };
    updateLabel();
    btn.addEventListener('click', e => {
      e.stopPropagation(); // nao inicia o jogo
      this.goreLevel = nextGoreLevel(this.goreLevel);
      saveGoreLevel(this.goreLevel);
      updateLabel();
    });
    anchor.after(btn);
  }

  /** Botao para alternar 60 FPS <-> sem limite (para ver ate onde vai). */
  private setupFpsToggle(anchor: HTMLElement): void {
    const btn = document.createElement('button');
    btn.className = 'vbtn';
    btn.id = 'fpsToggle';
    const updateLabel = () => {
      btn.textContent = this.fpsCap > 0 ? `FPS: ${this.fpsCap}` : 'FPS: LIVRE';
    };
    updateLabel();
    btn.addEventListener('click', e => {
      e.stopPropagation(); // nao inicia o jogo
      this.fpsCap = this.fpsCap > 0 ? 0 : 60;
      this.applyFpsCap();
      updateLabel();
    });
    anchor.after(btn);
  }

  private begin(): void {
    this.audio.start();
    this.hudEl.style.display = 'block';
    // lanterna comeca desligada: destaca o F ate o jogador ligar
    const fHint = document.getElementById('fHint');
    if (fHint) fHint.classList.toggle('on', !this.flashlightOn);
    if (!this.started) {
      this.started = true;
      this.scene.onBeforeRenderObservable.add(() => this.update());
    }
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.engine.runRenderLoop(this.renderFrame);
    // Esconde o menu IMEDIATAMENTE no clique, sem depender do pointerlockchange.
    // No Firefox o pointer lock pode nao ser concedido na hora (ou o evento nao
    // disparar), deixando o menu visivel ou a cena presa. O pointer lock e
    // best-effort: se falhar, o jogador ainda ve a cena e pode clicar de novo.
    this.menuEl.classList.add('hidden');
    this.audio.setPaused(false);
    this.tryPointerLock();
  }

  /** Pede pointer lock de forma robusta (Firefox/Chrome/EXE). */
  private tryPointerLock(): void {
    try {
      const r = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      // versoes novas do Firefox retornam Promise; trata rejeicao
      if (r && typeof r.catch === 'function') {
        r.catch(() => {
          // pointer lock negado: nao esconde nada; o jogo segue visivel
          console.info('[pointerlock] negado; jogo continua sem lock');
        });
      }
    } catch (e) {
      console.info('[pointerlock] excecao:', e);
    }
  }

  private readonly renderFrame = () => this.scene.render();

  // Manter o ciclo beginFrame/endFrame em ambos os modos. É no endFrame
  // que o WebGPU envia os comandos e libera os recursos temporários.
  private applyFpsCap(): void {
    this.engine.maxFPS = this.fpsCap || undefined;
  }

  private setShadowRefresh(on: boolean): void {
    const map = this.flashShadow?.getShadowMap();
    if (map) map.refreshRate = on
      ? RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME
      : RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  }

  private toggleFlashlight(): void {
    this.flashlightOn = !this.flashlightOn;
    this.setShadowRefresh(this.flashlightOn);
    this.flashlight.intensity = this.flashlightOn ? 30 : 0;
    // destaca o comando F no HUD enquanto a lanterna esta desligada
    const fHint = document.getElementById('fHint');
    if (fHint) fHint.classList.toggle('on', !this.flashlightOn);
  }

  /** Tone mapping/expose/contrast da cena — independe do pipeline, sempre ligado. */
  private setupToneMapping(): void {
    const scene = this.scene;
    scene.imageProcessingConfiguration.toneMappingEnabled = true;
    scene.imageProcessingConfiguration.toneMappingType = 1; // TONEMAPPING_ACES
    scene.imageProcessingConfiguration.exposure = 1.15;
    scene.imageProcessingConfiguration.contrast = 1.15;
  }

  /** Cria (ou recria) o pipeline de pos-processamento. HDR so em WebGPU. */
  private createPipeline(): void {
    const scene = this.scene;
    const cam = this.camera;
    // HDR so em WebGPU: em WebGL2 (ex: Firefox) o framebuffer HDR e instavel e
    // pode renderizar tela preta. LDR funciona em qualquer lugar.
    const hdr = this.engine instanceof WebGPUEngine;
    let pp: DefaultRenderingPipeline;
    try {
      pp = new DefaultRenderingPipeline('pp', hdr, scene, [cam]);
    } catch (e) {
      console.warn('[pp] pipeline falhou; tentando LDR:', e);
      pp = new DefaultRenderingPipeline('pp', false, scene, [cam]);
    }
    pp.fxaaEnabled = true;
    pp.samples = 1;
    this.setupToneMapping();
    // bloom
    pp.bloomEnabled = true;
    pp.bloomThreshold = 0.55;
    pp.bloomWeight = 0.45;
    pp.bloomKernel = 48;
    pp.bloomScale = 0.5;
    // vinheta + grao + aberracao cromatica via ImageProcessing post process
    pp.imageProcessingEnabled = true;
    pp.imageProcessing.vignetteEnabled = true;
    pp.imageProcessing.vignetteWeight = 2.6;
    pp.imageProcessing.vignetteColor = new Color4(0, 0, 0, 0);
    pp.imageProcessing.vignetteCameraFov = 1.1;
    pp.grainEnabled = true;
    pp.grain.intensity = 14;
    pp.grain.animated = true;
    pp.chromaticAberrationEnabled = true;
    pp.chromaticAberration.aberrationAmount = 14;
    this.pipeline = pp;
    this.pipelineEnabled = true;
  }

  /**
   * Alterna o pipeline de pos-processamento (tecla P). Util para diagnosticar
   * tela preta em WebGL2/Firefox: se desligar resolver, o pipeline e a causa.
   */
  private togglePipeline(): void {
    if (this.pipelineEnabled) {
      try { this.pipeline.dispose(); } catch { /* ignora */ }
      this.pipelineEnabled = false;
      console.info('[pp] pipeline DESLIGADO (tecla P)');
    } else {
      this.createPipeline();
      console.info('[pp] pipeline LIGADO (tecla P)');
    }
  }

  private pipelineEnabled = true;

  /**
   * Teste de apresentacao do canvas (tecla T). Pinta o clearColor de verde e
   * cria uma esfera emissiva a frente da camera. Serve para saber se o canvas
   * WebGL2 esta sendo APRESENTADO no Firefox:
   * - vir verde/esfera -> canvas OK, o preto eh da cena (luz/material/texture)
   * - continuar preto  -> canvas nao e apresentado (driver/compositor/Firefox)
   */
  private canvasPresentTest(): void {
    const scene = this.scene;
    // fundo verde forte (bem longe do preto natural do hospicio)
    scene.clearColor = new Color4(0, 0.6, 0, 1);
    // esfera emissiva (nao depende de luz) a 3m a frente da camera
    const fwd = this.camera.getDirection(Vector3.Forward());
    const pos = this.camera.position.add(fwd.scale(3));
    const sphere = MeshBuilder.CreateSphere('presentTest', { diameter: 1.2 }, scene);
    sphere.position.copyFrom(pos);
    const mat = new StandardMaterial('presentTestMat', scene);
    mat.emissiveColor = new Color3(1, 0.2, 0.2); // vermelho emissivo
    mat.disableLighting = true;
    sphere.material = mat;
    // diagnostico de composicao: geometria/posicao real do canvas no ecran e
    //有哪些 elementos cobrem ele (pode haver um overlay preto por cima)
    try {
      const r = this.canvas.getBoundingClientRect();
      const cs = getComputedStyle(this.canvas);
      console.info('[presentTest] canvas rect:', Math.round(r.width) + 'x' + Math.round(r.height),
        'pos:', Math.round(r.left) + ',' + Math.round(r.top),
        '| display:', cs.display, '| visibility:', cs.visibility, '| opacity:', cs.opacity, '| z:', cs.zIndex);
      // lista elementos que cobrem o centro da tela (overlays suspeitos)
      const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
      const stack = document.elementsFromPoint(cx, cy).map(e => e.id || e.tagName);
      console.info('[presentTest] elementos no centro (topo->base):', stack.join(' > '));
    } catch (e) { console.info('[presentTest] diag falhou:', e); }
    console.info('[presentTest] clearColor=verde + esfera emissiva a 3m a frente. ' +
      'Se vir verde/vermelho, o canvas apresenta COR (problema eh da cena). ' +
      'Se continuar preto, olhe os logs [presentTest] acima (rect/display/elementos).');
  }

  /** Remove TODOS os overlays do DOM (depois do teste, isola o canvas). */
  private stripOverlays(): void {
    for (const el of Array.from(document.body.children)) {
      if (el !== this.canvas) {
        console.info('[strip] removendo overlay:', el.id || el.tagName);
        el.remove();
      }
    }
  }

  private update(): void {
    const elapsed = this.engine.getDeltaTime() / 1000;
    const dt = Math.min(elapsed, 0.05);
    this.clock += dt;

    // --- contador de FPS (media movida de 0.5s, sem custo por frame) ------------
    this.fpsAccum += this.fpsFrames === 0 ? dt : elapsed;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsEl.textContent = fps + ' FPS';
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    const cam = this.camera;

    // --- movimento WASD + corrida ------------------------------------------------
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    cam.speed = sprint ? 0.1 : 0.045;
    const fwd = this.forward;
    cam.getDirectionToRef(Vector3.LeftHandedForwardReadOnly, fwd);
    fwd.y = 0;
    fwd.normalize();
    const right = this.right;
    cam.getDirectionToRef(Vector3.RightReadOnly, right);
    right.y = 0;
    right.normalize();
    const move = this.movement.setAll(0);
    if (this.keys.has('KeyW')) move.addInPlace(fwd);
    if (this.keys.has('KeyS')) move.subtractInPlace(fwd);
    if (this.keys.has('KeyD')) move.addInPlace(right);
    if (this.keys.has('KeyA')) move.subtractInPlace(right);
    if (move.lengthSquared() > 0) {
      move.normalize().scaleInPlace(cam.speed * dt * 60);
      cam.cameraDirection.addInPlace(move);
    }
    // leve balancear de camera ao andar
    if (move.lengthSquared() > 0 && document.pointerLockElement === this.canvas) {
      const bob = Math.sin(this.clock * (sprint ? 13 : 8)) * (sprint ? 0.02 : 0.012);
      cam.position.y = 1.62 + bob;
      // passos sincronizados com o balancear (uma etapa por ciclo de bob)
      const phase = Math.sin(this.clock * (sprint ? 13 : 8));
      if (this.lastBobPhase !== undefined && this.lastBobPhase > 0 && phase <= 0) {
        this.audio.footstep(true, sprint, cam.position);
      }
      this.lastBobPhase = phase;
    } else {
      cam.position.y += (1.62 - cam.position.y) * 0.2;
      this.lastBobPhase = undefined;
    }

    // SFX posicionais ambiente (arquivos gerados, se existirem)
    this.audio.tick(dt, cam.position);

    // --- culling de luzes por distancia + flicker/pulso como escala --------------
    // o LightDirector decide quais luzes vao ao shader (com fade suave e
    // histerese); aqui so calculamos os fatores de animacao de cada uma.
    this.flickerTimer -= dt;
    if (this.flickerTimer <= 0) {
      // sorteia novo estado de piscada
      const r = Math.random();
      this.flickerState = r < 0.12 ? 0.05 : r < 0.3 ? 0.55 : 1;
      this.flickerTimer = this.flickerState < 1 ? 0.03 + Math.random() * 0.12 : 0.8 + Math.random() * 3.5;
    }
    const micro = this.flickerState < 1 ? this.flickerState * (0.7 + 0.3 * Math.sin(this.clock * 90)) : 1;
    const pulse = 0.55 + 0.45 * Math.sin(this.clock * 2.4);

    const isEmergency = isEmergencyLight;
    this.lightDirector.update(cam.position, dt, m =>
      isEmergency(m.light) ? pulse : micro,
    );

    // os tubulos emissivos piscam junto (so os visiveis importam, mas o
    // material e compartilhado -- piscar tudo e barato e da atmosfera)
    if (this.tubeMat) {
      this.tubeMat.emissiveColor.set(0.85 * micro, 0.92 * micro, 0.8 * micro);
    }

    // --- luz vermelha de emergencia pulsando (emissivo) ---------------------------
    if (this.redLampMat) {
      this.redLampMat.emissiveColor.set(pulse, 0.05 * pulse, 0.05 * pulse);
    }
    this.audio.setTension(pulse * 0.4);

    // --- poeira segue a camera --------------------------------------------------------
    this.dustPS.emitter = cam.position;
    this.dripPS.emitter = this.dripAnchor(cam.position);
  }

  private dripAnchor(p: Vector3): Vector3 {
    // goteiras em pontos fixos proximos: escolhe a mais perto dentro do range
    // (spots pre-criados no buildScene; sem alocacao por frame)
    const spots = this.dripSpots;
    let best = spots[0], bd = Infinity;
    for (const s of spots) {
      const d = Vector3.DistanceSquared(s, p);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
}

const WALL_H = 3.2;

// tipos mantidos para leitura futura

// --- particula de poeira flutuante iluminada ----------------------------------
function makeDust(scene: Scene): ParticleSystem {
  const ps = new ParticleSystem('dust', 220, scene);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, 'rgba(255,250,235,0.9)');
  g.addColorStop(1, 'rgba(255,250,235,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 32, 32);
  ps.particleTexture = new Texture(cv.toDataURL(), scene);
  ps.emitter = new Vector3(0, 1.6, 0);
  ps.minEmitBox = new Vector3(-4, -1.4, -4);
  ps.maxEmitBox = new Vector3(4, 1.4, 4);
  ps.color1 = new Color4(1, 0.97, 0.9, 0.10);
  ps.color2 = new Color4(0.9, 0.9, 0.85, 0.05);
  ps.colorDead = new Color4(1, 1, 1, 0);
  ps.minSize = 0.008;
  ps.maxSize = 0.03;
  ps.minLifeTime = 4;
  ps.maxLifeTime = 9;
  ps.emitRate = 40;
  ps.blendMode = ParticleSystem.BLENDMODE_ADD;
  ps.gravity = Vector3.Zero();
  ps.direction1 = new Vector3(-0.02, -0.008, -0.02);
  ps.direction2 = new Vector3(0.02, 0.004, 0.02);
  ps.minEmitPower = 0.01;
  ps.maxEmitPower = 0.05;
  ps.updateSpeed = 0.01;
  ps.start();
  return ps;
}

// --- gotejamento visual ---------------------------------------------------------
function makeDrips(scene: Scene): ParticleSystem {
  const ps = new ParticleSystem('drips', 60, scene);
  const cv = document.createElement('canvas');
  cv.width = 8; cv.height = 24;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 24);
  g.addColorStop(0, 'rgba(180,200,220,0)');
  g.addColorStop(0.5, 'rgba(180,200,220,0.55)');
  g.addColorStop(1, 'rgba(180,200,220,0)');
  c.fillStyle = g;
  c.fillRect(2, 0, 4, 24);
  ps.particleTexture = new Texture(cv.toDataURL(), scene);
  ps.emitter = new Vector3(0, WALL_H, 0);
  ps.minEmitBox = Vector3.Zero();
  ps.maxEmitBox = Vector3.Zero();
  ps.color1 = new Color4(0.7, 0.78, 0.85, 0.5);
  ps.color2 = new Color4(0.6, 0.7, 0.8, 0.4);
  ps.colorDead = new Color4(0.6, 0.7, 0.8, 0);
  ps.minSize = 0.012;
  ps.maxSize = 0.02;
  ps.minScaleY = 3;
  ps.maxScaleY = 6;
  ps.minLifeTime = 0.55;
  ps.maxLifeTime = 0.7;
  ps.emitRate = 2.2;
  ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  ps.gravity = new Vector3(0, -9.81, 0);
  ps.direction1 = new Vector3(0, -0.2, 0);
  ps.direction2 = new Vector3(0, -0.5, 0);
  ps.minEmitPower = 0.1;
  ps.maxEmitPower = 0.3;
  ps.updateSpeed = 0.012;
  ps.start();
  return ps;
}
