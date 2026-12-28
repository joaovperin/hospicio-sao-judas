import {
  Scene, Color3, Color4, Vector3, UniversalCamera, WebGPUEngine, Engine,
  DefaultRenderingPipeline, ParticleSystem, Texture, SpotLight, HemisphericLight,
  ShadowGenerator, Light,
} from '@babylonjs/core';
import { buildWorld, WorldResult, isEmergencyLight } from './world';
import { HorrorAudio } from './audio';
import { LightDirector } from './lightDirector';
import type { Mats } from './materials';

// ---------------------------------------------------------------------------
// Jogo: cena, camera em primeira pessoa, controles, efeitos e loop.
// ---------------------------------------------------------------------------

export class Game {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly engine: any; // WebGPUEngine | Engine: sem superclasse comum nos tipos
  scene!: Scene; // criada em init(), apos a engine inicializar
  private world!: WorldResult;
  private lightDirector = new LightDirector(5);
  private camera!: UniversalCamera;
  private audio = new HorrorAudio();
  private flashlight!: SpotLight;
  private flashlightOn = true;
  private pipeline!: DefaultRenderingPipeline;
  private dustPS!: ParticleSystem;
  private dripPS!: ParticleSystem;
  private clock = 0;
  private keys = new Set<string>();
  private menuEl: HTMLElement;
  private hudEl: HTMLElement;
  private fpsEl: HTMLElement;
  private started = false;
  private flickerState = 1;
  private flickerTimer = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private canvas: HTMLCanvasElement;
  private engineOverride: Engine | null;

  constructor(canvas: HTMLCanvasElement, webgpu = true, engineOverride?: Engine) {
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
        antialias: false, // FXAA do pipeline cuida do aliasing
        stencil: false,
      });
    } else {
      this.engine = new Engine(canvas, false, { stencil: false, preserveDrawingBuffer: false });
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
    this.scene.gravity = new Vector3(0, -0.12, 0);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.07;
    this.scene.fogColor = new Color3(0.02, 0.023, 0.028);
    this.scene.ambientColor = new Color3(0.06, 0.06, 0.07);
  }

  async init(): Promise<void> {
    await this.initEngine();
    this.createScene();
    this.buildScene();
    this.bindInput();
    if (!this.engineOverride) {
      // em testes o loop de render nao roda (NullEngine nao tem GPU)
      this.engine.runRenderLoop(() => {
        if (this.scene.activeCamera) this.scene.render();
      });
      window.addEventListener('resize', () => this.engine.resize());
      // diagnostico (util para depurar no navegador via console)
      (window as unknown as Record<string, unknown>).__game = this;
    }
  }

  private buildScene(): void {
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
    cam.ellipsoid = new Vector3(0.35, 0.8, 0.35);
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
    fl.intensity = 30;
    fl.diffuse = new Color3(1, 0.96, 0.88);
    fl.range = 26;
    fl.parent = cam;

    // ambiente minimo quase negro
    const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
    hemi.intensity = 0.08;
    hemi.diffuse = new Color3(0.35, 0.38, 0.42);
    hemi.groundColor = new Color3(0.08, 0.07, 0.06);

    // --- cenario (luzes criadas depois da lanterna, indices altos) --------------
    this.world = buildWorld(scene);

    // registra as luzes do cenario no director de culling por distancia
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
    this.flashlight = fl;
    this.flashlightOn = true;

    // --- pipeline de pos-processamento ----------------------------------------------
    const pp = new DefaultRenderingPipeline('pp', true, scene, [cam]);
    pp.fxaaEnabled = true;
    pp.samples = 1;
    // ACES tone mapping
    scene.imageProcessingConfiguration.toneMappingEnabled = true;
    scene.imageProcessingConfiguration.toneMappingType = 1; // TONEMAPPING_ACES
    scene.imageProcessingConfiguration.exposure = 1.15;
    scene.imageProcessingConfiguration.contrast = 1.15;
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

    // --- particulas: poeira nos feixes de luz ----------------------------------------
    this.dustPS = makeDust(scene, this.engine);
    // --- gotejamento visual ------------------------------------------------------------
    this.dripPS = makeDrips(scene, this.engine);

    // luz de emergencia pulsante e tubos piscantes sao animados no update
  }

  private bindInput(): void {
    const kd = (e: KeyboardEvent) => {
      this.keys.add(e.code);
      if (e.code === 'KeyF') this.toggleFlashlight();
    };
    const ku = (e: KeyboardEvent) => this.keys.delete(e.code);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);

    this.menuEl.addEventListener('click', () => this.begin());
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (!locked && this.started) this.menuEl.classList.remove('hidden');
      if (locked) this.menuEl.classList.add('hidden');
    });
  }

  private begin(): void {
    this.audio.start();
    this.hudEl.style.display = 'block';
    if (!this.started) {
      this.started = true;
      this.scene.onBeforeRenderObservable.add(() => this.update());
    }
    this.canvas.requestPointerLock();
  }

  private toggleFlashlight(): void {
    this.flashlightOn = !this.flashlightOn;
    this.flashlight.intensity = this.flashlightOn ? 30 : 0;
  }

  private update(): void {
    const dt = Math.min(this.engine.getDeltaTime() / 1000, 0.05);
    this.clock += dt;

    // --- contador de FPS (media movida de 0.5s, sem custo por frame) ------------
    this.fpsAccum += dt;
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
    const fwd = cam.getDirection(Vector3.Forward());
    fwd.y = 0;
    fwd.normalize();
    const right = cam.getDirection(Vector3.Right());
    right.y = 0;
    right.normalize();
    const move = Vector3.Zero();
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
    } else {
      cam.position.y += (1.62 - cam.position.y) * 0.2;
    }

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
    const tubeMat = this.scene.materials.find(mm => mm.name === 'tube');
    if (tubeMat) {
      const s = tubeMat as unknown as { emissiveColor: Color3 };
      s.emissiveColor.set(0.85 * micro, 0.92 * micro, 0.8 * micro);
    }

    // --- luz vermelha de emergencia pulsando (emissivo) ---------------------------
    const redMat = this.scene.materials.find(mm => mm.name === 'redLamp');
    if (redMat) {
      const s = redMat as unknown as { emissiveColor: Color3 };
      s.emissiveColor.set(pulse, 0.05 * pulse, 0.05 * pulse);
    }
    this.audio.setTension(pulse * 0.4);

    // --- poeira segue a camera --------------------------------------------------------
    this.dustPS.emitter = cam.position;
    this.dripPS.emitter = this.dripAnchor(cam.position);
  }

  private dripAnchor(p: Vector3): Vector3 {
    // goteiras em pontos fixos proximos: escolhe a mais perto dentro do range
    const spots = [new Vector3(0.9, WALL_H - 0.1, 6), new Vector3(-0.8, WALL_H - 0.1, 17), new Vector3(0.5, WALL_H - 0.1, 29), new Vector3(-6, WALL_H - 0.1, 11)];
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
function makeDust(scene: Scene, engine: Engine): ParticleSystem {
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
  void engine;
  return ps;
}

// --- gotejamento visual ---------------------------------------------------------
function makeDrips(scene: Scene, engine: Engine): ParticleSystem {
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
  void engine;
  return ps;
}