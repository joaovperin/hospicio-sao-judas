import { Light, Vector3 } from '@babylonjs/core';

// ---------------------------------------------------------------------------
// LightDirector: culling de luzes por distancia + histerese + fade suave.
//
// Problema que resolve: o shader PBR so aceita N luzes simultaneas (uniforms
// limitadas). Com culling, a cena pode ter 30+ luzes e so as relevantes sao
// enviadas ao shader -- as distantes ficam com intensidade 0 e desligadas.
//
// Robustez:
//  - histerese: uma luz ligada so desliga bem longe (evita piscar na borda)
//  - fade: intensidade interpolada (lerp) ao entrar/sair do raio, entao a
//    luz nunca "estala" do nada
//  - prioridade: se mais luzes do que o limite estiverem ativas, as mais
//    proximas vencem
//  - custo zero de alocacao por frame (listas reusadas)
// ---------------------------------------------------------------------------

const FADE_END = 1.15;
const FIXED_LIGHTS = 2; // lanterna e hemisférica

/** Nos shaders deste jogo (Babylon 7), cada luz ocupa um bloco além de
 * Internals, Scene, Mesh e LeftOver. Não reservar slots para luzes que
 * nunca se sobrepõem ao longo do corredor, mesmo em GPUs com folga. */
export function lightBudget(blocks: number, lights: readonly { light: Light; radius: number }[]) {
  const intervals = lights.map(({ light, radius }) => {
    const z = light.getAbsolutePosition().z;
    return { start: z - radius * FADE_END, end: z + radius * FADE_END };
  });
  let overlap = 0;
  for (const { start } of intervals) {
    const count = intervals.filter(i => i.start <= start && start <= i.end).length;
    overlap = Math.max(overlap, count);
  }
  const points = Math.min(overlap, Math.max(0, blocks - 4 - FIXED_LIGHTS));
  return { points, total: points + FIXED_LIGHTS };
}

interface ManagedLight {
  distance: number;
  light: Light;
  baseIntensity: number;
  radius: number;       // raio nominal de efeito (range da luz)
  fadeRadius: number;   // raio onde o fade termina (um pouco menor que radius)
  current: number;      // fator de fade atual 0..1 (interpola em direcao ao alvo)
  on: boolean;          // estado logico (habilitada no shader)
  priority: number;     // maior = mais importante (lanterna, emergencias)
}

export class LightDirector {
  private managed: ManagedLight[] = [];
  constructor(private readonly maxActive = 5, private readonly fixedSlots = false) {}

  /** Registra uma luz gerenciada. baseIntensity e o "volume" maximo dela. */
  add(light: Light, radius: number, baseIntensity: number, priority = 0): void {
    const m: ManagedLight = {
      distance: Infinity,
      light,
      baseIntensity,
      radius,
      fadeRadius: radius * 0.72,
      current: 0,
      on: false,
      priority,
    };
    this.managed.push(m);
    light.setEnabled(false);
    light.intensity = 0;
  }

  /**
   * Atualiza o estado das luzes. dt em segundos (framerate-independent).
   * @param scaleFn funcao opcional aplicada a intensidade final
   *   (ex: multiplicar pela pulsacao do flicker); por padrao usa 1.
   */
  update(cameraPos: Vector3, dt: number, scaleFn?: (m: ManagedLight) => number): void {
    // lerp framerate-independente: chega ~99.9% do alvo em 1 segundo
    const k = 1 - Math.pow(0.001, dt);
    for (const m of this.managed) {
      const lp = m.light.getAbsolutePosition();
      const d = m.distance = Vector3.Distance(lp, cameraPos);
      // histerese: liga dentro do raio, so desliga 15% alem (nao pisca na borda)
      m.on = d < m.radius ? true : d >= m.radius * FADE_END ? false : m.on;
      // alvo de fade: 1 dentro do fadeRadius, decai ate 0 no fim da histerese
      const target = d < m.fadeRadius
        ? 1
        : d < m.radius * FADE_END
          ? (m.radius * FADE_END - d) / (m.radius * FADE_END - m.fadeRadius)
          : 0;
      m.current += (target - m.current) * k;
      if (Math.abs(target - m.current) < 0.005) m.current = target;
    }

    // Escolhe antes de tocar na cena. Ligar e desligar o excedente no
    // mesmo quadro invalidaria os materiais de todas as malhas a cada vez.
    this.managed.sort(compareLights);
    for (let i = 0; i < this.managed.length; i++) {
      const m = this.managed[i];
      const selected = i < this.maxActive;
      if (!selected) {
        m.on = false;
        m.current = 0;
      }
      // No jogo, preenche os slots sem contribuição com intensidade zero.
      // O shader vê sempre os mesmos tipos e a mesma quantidade de luzes.
      const enabled = selected && (this.fixedSlots || active(m));
      if (m.light.isEnabled() !== enabled) m.light.setEnabled(enabled);
      m.light.intensity = enabled ? m.baseIntensity * m.current * (scaleFn ? scaleFn(m) : 1) : 0;
    }
  }
}

function active(m: ManagedLight): boolean {
  return m.on || m.current > 0.005;
}

function compareLights(a: ManagedLight, b: ManagedLight): number {
  const aActive = active(a), bActive = active(b);
  if (aActive !== bActive) return aActive ? -1 : 1;
  if (aActive && a.priority !== b.priority) return b.priority - a.priority;
  return a.distance - b.distance;
}
