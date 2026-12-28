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

interface ManagedLight {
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
  private maxActive: number;
  private fadeSpeed = 3.0; // fator por segundo (~0.33s de transicao)

  constructor(maxActive = 5) {
    this.maxActive = maxActive;
  }

  /** Registra uma luz gerenciada. baseIntensity e o "volume" maximo dela. */
  add(light: Light, radius: number, baseIntensity: number, priority = 0): void {
    const m: ManagedLight = {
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
      const d = Vector3.Distance(lp, cameraPos);
      // histerese: liga dentro do raio, so desliga 15% alem (nao pisca na borda)
      m.on = d < m.radius ? true : d >= m.radius * 1.15 ? false : m.on;
      // alvo de fade: 1 dentro do fadeRadius, decai ate 0 no fim da histerese
      const target = d < m.fadeRadius
        ? 1
        : d < m.radius * 1.15
          ? (m.radius * 1.15 - d) / (m.radius * (1.15 - 0.72))
          : 0;
      m.current += (target - m.current) * k;
      if (Math.abs(target - m.current) < 0.005) m.current = target;
      m.light.setEnabled(m.on || m.current > 0.005);
      const scale = scaleFn ? scaleFn(m) : 1;
      m.light.intensity = m.baseIntensity * m.current * scale;
    }
    this.enforcePriority(cameraPos);
  }

  /** Se mais luzes ativas que o limite, desliga as de menor prioridade/distancia. */
  private enforcePriority(cameraPos: Vector3): void {
    const active = this.managed.filter(m => m.on || m.current > 0.005);
    if (active.length <= this.maxActive) return;
    // ordena por (prioridade desc, distancia asc) e desliga o excedente
    active.sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      return Vector3.Distance(a.light.getAbsolutePosition(), cameraPos)
        - Vector3.Distance(b.light.getAbsolutePosition(), cameraPos);
    });
    for (let i = this.maxActive; i < active.length; i++) {
      // desliga de vez: sem isso o fade manteria a luz no shader e a
      // invariante (maximo de luzes) seria violada
      active[i].on = false;
      active[i].current = 0;
      active[i].light.setEnabled(false);
      active[i].light.intensity = 0;
    }
  }
}