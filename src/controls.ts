// Índices no mapeamento "standard" da Gamepad API.
const BUTTON_B = 1; // B no Xbox, círculo no PlayStation
const BUTTON_R3 = 11;

// Coordenadas dos dois controles: X para a direita, Y para baixo.
// Reaproveitar o mesmo objeto a cada quadro, inclusive com dois dedos ativos.
class Stick {
  x = 0;
  y = 0;

  set(x: number, y: number, deadZone: number): void {
    const radius = Math.sqrt(x * x + y * y);
    // A zona morta é circular e a saída volta a partir de zero sem um salto.
    if (!Number.isFinite(radius) || radius <= deadZone) {
      this.x = this.y = 0;
      return;
    }
    const scale = (Math.min(1, radius) - deadZone) / ((1 - deadZone) * radius);
    this.x = x * scale;
    this.y = y * scale;
  }
}

export class PlayerControls {
  moveX = 0;
  moveY = 0;
  yaw = 0;
  pitch = 0;
  sprint = false;

  private readonly move = new Stick();
  private readonly aim = new Stick();
  private readonly touchMove = new Stick();
  private readonly ring = document.getElementById('moveStick');
  private readonly thumb = document.getElementById('moveThumb');
  private readonly listeners = new AbortController();
  private moveId: number | null = null;
  private lookId: number | null = null;
  private originX = 0;
  private originY = 0;
  private radius = 0;
  private thumbTravel = 0;
  private lastX = 0;
  private lastY = 0;
  private radiansPerPixel = 0;
  private dragX = 0;
  private dragY = 0;
  private pollGamepads = true;
  private focused = true;
  private touchSprint = false;
  private flashlightHeld = false;

  constructor(canvas: HTMLCanvasElement, menu: HTMLElement, pause: () => void,
    private readonly toggleFlashlight: () => void) {
    const options = { signal: this.listeners.signal };
    // Em notebooks híbridos vale o dispositivo usado para entrar na partida.
    this.setTouch(navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches);
    menu.addEventListener('pointerdown', e => this.setTouch(e.pointerType === 'touch'), options);
    document.getElementById('touchPause')?.addEventListener('click', pause, options);
    const light = document.getElementById('touchFlashlight');
    // Um segundo dedo pode não gerar click enquanto o primeiro move o jogador.
    light?.addEventListener('pointerdown', e => {
      if (e.button === 0) this.toggleFlashlight();
    }, options);
    light?.addEventListener('click', e => {
      if (e.detail === 0) this.toggleFlashlight(); // ativação pelo teclado ou leitor de tela
    }, options);
    window.addEventListener('resize', () => {
      this.resetTouch();
      if (this.portrait) pause();
    }, options);
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || document.pointerLockElement || !menu.classList.contains('hidden')) return;
      this.setTouch(true);
      if (this.portrait) return pause();
      this.startTouch(e);
    }, options);
    canvas.addEventListener('pointermove', e => this.moveTouch(e), options);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(type, e => this.endTouch(e.pointerId), options);
    }
    window.addEventListener('gamepadconnected', () => { this.pollGamepads = true; }, options);
    window.addEventListener('blur', () => { this.focused = false; }, options);
    window.addEventListener('focus', () => {
      this.focused = true;
      this.pollGamepads = true;
    }, options);
  }

  get touch(): boolean {
    return document.body.classList.contains('touch');
  }

  get portrait(): boolean {
    return this.touch && window.innerHeight >= window.innerWidth;
  }

  private setTouch(active: boolean): void {
    document.body.classList.toggle('touch', active);
  }

  private startTouch(e: PointerEvent): void {
    if (e.clientX < window.innerWidth / 2) {
      if (this.moveId !== null) return;
      this.moveId = e.pointerId;
      this.originX = e.clientX;
      this.originY = e.clientY;
      this.radius = (this.ring?.offsetWidth || 100) / 2;
      if (this.ring) {
        this.thumbTravel = Math.max(0, (this.ring.clientWidth - (this.thumb?.offsetWidth || 0)) / 2);
        this.ring.style.left = `${this.originX - this.radius}px`;
        this.ring.style.top = `${this.originY - this.radius}px`;
      }
    } else if (this.lookId === null) {
      this.lookId = e.pointerId;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.radiansPerPixel = Math.PI / Math.max(1, window.innerHeight);
    }
  }

  private moveTouch(e: PointerEvent): void {
    // Cada dedo conserva seu papel mesmo ao atravessar o meio da tela.
    if (e.pointerId === this.moveId) {
      this.touchMove.set((e.clientX - this.originX) / this.radius, (e.clientY - this.originY) / this.radius, 0.05);
      // Limiar de saída menor para não oscilar entre caminhada e corrida na borda.
      const threshold = this.touchSprint ? 0.82 : 0.95;
      const { x, y } = this.touchMove;
      this.setTouchSprint(x * x + y * y >= threshold * threshold);
      if (this.thumb) {
        this.thumb.style.transform = `translate(${x * this.thumbTravel}px, ${y * this.thumbTravel}px)`;
      }
    } else if (e.pointerId === this.lookId) {
      this.dragX += e.clientX - this.lastX;
      this.dragY += e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    }
  }

  private setTouchSprint(active: boolean): void {
    if (active === this.touchSprint) return;
    this.touchSprint = active;
    this.ring?.classList.toggle('sprinting', active);
  }

  private endTouch(id: number): void {
    if (id === this.moveId) {
      this.moveId = null;
      this.touchMove.set(0, 0, 0);
      this.setTouchSprint(false);
      if (this.ring) this.ring.style.left = this.ring.style.top = '';
      if (this.thumb) this.thumb.style.transform = '';
    }
    if (id === this.lookId) this.lookId = null;
  }

  resetTouch(): void {
    if (this.moveId !== null) this.endTouch(this.moveId);
    this.lookId = null;
    this.dragX = this.dragY = 0;
  }

  private gamepad(): Gamepad | undefined {
    if (!this.pollGamepads || !this.focused || document.hidden) return;
    try {
      // No navegador e no Electron o Xbox/XInput chega pela Gamepad API.
      const pads = navigator.getGamepads?.();
      if (pads) {
        for (const pad of pads) {
          if (pad?.connected && pad.mapping === 'standard' && pad.axes.length >= 4) return pad;
        }
      }
    } catch {
      // O iframe pode bloquear a API. Teclado, mouse e toque continuam ativos.
    }
    this.pollGamepads = false;
  }

  sample(dt: number): void {
    this.moveX = this.touchMove.x;
    this.moveY = this.touchMove.y;
    // O arrasto já representa distância. Só o analógico indica velocidade.
    this.yaw = this.dragX * this.radiansPerPixel;
    this.pitch = this.dragY * this.radiansPerPixel;
    this.dragX = this.dragY = 0;
    const pad = this.gamepad();
    this.sprint = this.touchSprint || !!pad?.buttons?.[BUTTON_R3]?.pressed;
    if (this.focused && !document.hidden) {
      const pressed = !!pad?.buttons?.[BUTTON_B]?.pressed;
      if (pressed && !this.flashlightHeld) this.toggleFlashlight();
      this.flashlightHeld = pressed;
    }
    if (pad) {
      const axes = pad.axes;
      this.move.set(axes[0], axes[1], 0.16);
      this.aim.set(axes[2], axes[3], 0.16);
      this.moveX += this.move.x;
      this.moveY += this.move.y;
      this.yaw += this.aim.x * Math.PI * dt;
      this.pitch += this.aim.y * Math.PI * 0.7 * dt;
    }
  }

  dispose(): void {
    this.listeners.abort();
    this.resetTouch();
  }
}
