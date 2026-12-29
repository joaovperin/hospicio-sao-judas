// A preferência é uma sugestão. O navegador pode escolher outro adaptador.
export type GpuPreference = 'auto' | 'high-performance' | 'low-power';

export function adapterLabel(info: { vendor: string; renderer: string }): string {
  return [info.vendor, info.renderer].filter(field => field && !/^unknown\b/i.test(field)).join(' ')
    || 'adaptador não identificado pelo navegador';
}

const GPU_KEY = 'hospicio_gpu_pref';

declare global {
  interface Window {
    gpuSettings?: {
      current: GpuPreference;
      save: (pref: GpuPreference) => Promise<boolean>;
    };
  }
}

export function loadGpuPref(): GpuPreference {
  if (window.gpuSettings) return window.gpuSettings.current;
  try {
    const v = localStorage.getItem(GPU_KEY);
    if (v === 'auto' || v === 'high-performance' || v === 'low-power') return v;
  } catch { /* localStorage indisponivel */ }
  return 'auto';
}

export async function saveGpuPref(pref: GpuPreference): Promise<boolean> {
  try {
    if (window.gpuSettings) return await window.gpuSettings.save(pref);
    localStorage.setItem(GPU_KEY, pref);
    return true;
  } catch { return false; }
}

/** Rótulo amigável da preferência para o botão do menu. */
export function prefLabel(pref: GpuPreference): string {
  switch (pref) {
    case 'high-performance': return 'GPU DEDICADA';
    case 'low-power': return 'VIDEO INTEGRADO';
    default: return 'AUTO';
  }
}
