import { isDown, PadButton } from './gamepad';

// Os ajustes ficam abaixo de Jogar no desktop e à direita em telas baixas.
// Ler a posição real dos botões só quando o jogador move a seleção.
function neighbor(root: HTMLElement, from: HTMLButtonElement, dx: number, dy: number) {
  const origin = from.getBoundingClientRect();
  let best = from;
  let cost = Infinity;
  let aligned = false;
  for (const button of root.querySelectorAll<HTMLButtonElement>('button:enabled')) {
    if (button === from) continue;
    const rect = button.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    // Usar as bordas evita saltar de uma coluna para outra por pequenas
    // diferenças de alinhamento entre os centros dos botões de duas linhas.
    const forward = dx > 0 ? rect.left - origin.right : dx < 0 ? origin.left - rect.right
      : dy > 0 ? rect.top - origin.bottom : origin.top - rect.bottom;
    if (forward < 0) continue;
    const lateral = dx
      ? Math.max(0, rect.top - origin.bottom, origin.top - rect.bottom)
      : Math.max(0, rect.left - origin.right, origin.left - rect.right);
    // Priorizar a mesma linha/coluna, mesmo com um rótulo entre os botões.
    if (aligned && lateral > 0) continue;
    const score = forward + lateral;
    if ((!aligned && lateral === 0) || score < cost) {
      aligned = lateral === 0;
      best = button;
      cost = score;
    }
  }
  return best;
}

export class GamepadMenu {
  private frame = 0;
  private direction = 0;
  private repeatAt = 0;
  private confirmHeld = false;
  private startHeld = false;
  private connected = false;
  private readonly events = new AbortController();

  constructor(private readonly menu: HTMLElement, private readonly getPad: () => Gamepad | undefined,
    private readonly play: () => void) {
    const options = { signal: this.events.signal };
    window.addEventListener('gamepadconnected', this.wake, options);
    window.addEventListener('focus', this.wake, options);
    document.addEventListener('visibilitychange', this.wake, options);
    document.addEventListener('pointerdown', this.clearHighlight, options);
    this.wake();
  }

  // No menu o ciclo do Babylon fica parado. Sem controle conectado,
  // aguardar os eventos acima em vez de consultar a API em cada quadro.
  readonly wake = () => {
    if (!this.frame && !document.hidden && !this.menu.classList.contains('hidden')) {
      this.frame = requestAnimationFrame(this.poll);
    }
  };

  private readonly clearHighlight = () => document.body.classList.remove('padMenu');

  private readonly poll = (now: number) => {
    this.frame = 0;
    if (this.menu.classList.contains('hidden')) return;
    const pad = this.getPad();
    if (!pad) {
      this.connected = false;
      this.confirmHeld = this.startHeld = false;
      this.direction = 0;
      this.clearHighlight();
      return;
    }
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    const root = dialog ?? this.menu;
    const focused = document.activeElement;
    const current = focused instanceof HTMLButtonElement && root.contains(focused) && !focused.disabled
      ? focused : root.querySelector<HTMLButtonElement>('button:enabled');
    if (!current) return;
    const confirm = isDown(pad, PadButton.A);
    const start = isDown(pad, PadButton.Start);
    const accept = confirm && !this.confirmHeld;
    const launch = start && !this.startHeld;
    this.confirmHeld = confirm;
    this.startHeld = start;

    const [x, y] = pad.axes;
    const horizontal = Math.abs(x) > Math.abs(y);
    const value = horizontal ? x : y;
    const direction = Math.abs(value) >= (this.direction ? 0.35 : 0.6)
      ? Math.sign(value) * (horizontal ? 1 : 2) : 0;
    const changed = direction !== this.direction;
    this.direction = direction;
    const move = direction && (changed || now >= this.repeatAt);
    if (!this.connected || move || accept) {
      document.body.classList.add('padMenu');
      if (focused !== current) current.focus();
    }
    this.connected = true;
    if (launch || (accept && current.matches('.play'))) {
      dialog?.close();
      this.play();
    } else if (accept) {
      current.click();
    } else if (move) {
      this.repeatAt = now + (changed ? 400 : 160);
      const sign = Math.sign(direction);
      neighbor(root, current, horizontal ? sign : 0, horizontal ? 0 : sign).focus();
    }
    this.wake();
  };

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.direction = 0;
    this.connected = false;
    this.clearHighlight();
  }

  dispose(): void {
    this.stop();
    this.events.abort();
  }
}
