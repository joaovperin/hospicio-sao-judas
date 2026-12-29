// Gamepad API com mapeamento standard, tanto no navegador quanto no Electron.
export const PadButton = { A: 0, B: 1, Start: 9, L3: 10 } as const;
export const STICK_DEADZONE = 0.16;

export function isDown(pad: Gamepad, index: number): boolean {
  const button = pad.buttons?.[index];
  return !!button && (button.pressed || button.value >= 0.5);
}

// Um controle virtual pode aparecer antes do físico ou espelhar apenas os
// eixos. Priorizar quem envia o comando e nunca somar os dois movimentos.
export function activeGamepad(pads: readonly (Gamepad | null)[]): Gamepad | undefined {
  let selected: Gamepad | undefined;
  let best = -1;
  for (const pad of pads) {
    if (!pad?.connected || pad.mapping !== 'standard' || pad.axes.length < 4) continue;
    const [x, y, u, v] = pad.axes;
    const moving = x * x + y * y > STICK_DEADZONE ** 2 || u * u + v * v > STICK_DEADZONE ** 2;
    const action = isDown(pad, PadButton.L3) || isDown(pad, PadButton.A) ||
      isDown(pad, PadButton.B) || isDown(pad, PadButton.Start);
    const score = Number(moving) + 2 * Number(action);
    if (score > best) {
      best = score;
      selected = pad;
    }
  }
  return selected;
}
