import type { HorrorAudio } from './audio';

// O chamador usa import.meta.env.DEV para excluir o painel do pacote final.
export function setupDeveloperOptions(
  settings: HTMLElement, audio: HorrorAudio, pause: () => void,
  pipelineEnabled: () => boolean, togglePipeline: () => void,
) {
  const button = document.createElement('button');
  button.className = 'vbtn';
  button.id = 'developerOptions';
  button.textContent = 'OPÇÕES DESENVOLVEDOR';
  button.setAttribute('aria-haspopup', 'dialog');
  settings.append(button);

  const dialog = document.createElement('dialog');
  dialog.id = 'developerPanel';
  dialog.setAttribute('aria-labelledby', 'developerTitle');
  dialog.innerHTML = `
    <header><strong id="developerTitle">Opções Desenvolvedor</strong>
      <form method="dialog"><button autofocus>Fechar</button></form>
    </header>
    <button id="pipelineToggle"></button>
    <h3>Testar sons</h3>`;
  document.body.append(dialog);
  const pipeline = dialog.querySelector<HTMLButtonElement>('#pipelineToggle')!;
  const updateLabel = () => {
    pipeline.setAttribute('aria-pressed', String(pipelineEnabled()));
    pipeline.textContent = `Pós-processamento (P) · ${pipelineEnabled() ? 'ligado' : 'desligado'}`;
  };
  const toggle = () => {
    togglePipeline();
    updateLabel();
  };
  pipeline.onclick = toggle;
  const sounds = {
    door: 'Porta', drip: 'Gotejamento', hum: 'Zumbido fluorescente', steps: 'Passos',
    breath: 'Respiração', wind: 'Vento', metal: 'Metal', music: 'Trilha (loop)',
  };
  const loaded = new Set(audio.loadedSfxIds());
  for (const [id, label] of Object.entries(sounds)) {
    const row = document.createElement('div');
    row.textContent = label;
    for (const kind of ['original', 'fallback'] as const) {
      const sound = document.createElement('button');
      const original = kind === 'original';
      sound.textContent = original ? 'Original' : 'Fallback';
      sound.disabled = original ? !(id === 'music' ? audio.hasMusicBuffer() : loaded.has(id)) : !audio.hasFallback(id);
      sound.onclick = () => audio.playTestSound(id, kind);
      row.append(sound);
    }
    dialog.append(row);
  }

  const show = () => {
    if (dialog.open) return dialog.close();
    if (document.pointerLockElement) document.exitPointerLock();
    pause();
    updateLabel();
    dialog.scrollTop = 0;
    dialog.showModal();
  };
  button.onclick = show;
  const shortcuts = (event: KeyboardEvent) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === 'Digit0') show();
    if (event.code === 'KeyP') toggle();
  };
  window.addEventListener('keydown', shortcuts);
  return () => {
    window.removeEventListener('keydown', shortcuts);
    dialog.remove();
    button.remove();
  };
}
