# -*- coding: utf-8 -*-
"""Substitui o bloco setupAudioTestButton+testAllSounds pelo painel de selecao."""
p = 'src/game.ts'
data = open(p, encoding='utf-8', newline='').read()

old_start = "  /**\n   * Botao de teste de audio"
old_end = "  /** Botao GORE LEVEL:"
i = data.find(old_start)
j = data.find(old_end)
assert i >= 0 and j > i, 'marcadores nao encontrados'

new = '''  /**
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

'''
data = data[:i] + new + data[j:]
open(p, 'w', encoding='utf-8', newline='').write(data)
print('ok')