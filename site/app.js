(() => {
  const PIX_KEY = "81bed730-e279-4074-bcff-2162ac9391f9";
  const STORAGE_KEY = "hsj-pages-lang";

  const I18N = {
    pt: {
      pageTitle: "Hospício São Judas — 1974 | Showcase 3D em Babylon.js",
      skipLink: "Pular para o conteúdo principal",
      navAbout: "O Projeto",
      navLab: "Laboratório IA",
      navGallery: "Artes",
      navControls: "Controles",
      navSupport: "Apoie",
      navPlay: "Jogar no itch.io",
      eyebrow: "Showcase jogável • Babylon.js + WebGPU / WebGL2",
      heroTitle: "Hospício São Judas — 1974",
      heroLead:
        "Um jogo real de terror em primeira pessoa criado como cenário de testes prático para geração de assets 3D, codificação agêntica com Qwen local, otimizações de renderização e fluxos autônomos em Babylon.js.",
      ctaPlay: "Jogar no itch.io",
      ctaRepo: "Ver código no GitHub",
      heroCaptionLeft: "Ala de internação • 1974",
      heroCaptionRight: "HTML5 + Windows Portable",
      labTag: "Bastidores do experimento",
      labTitle: "Um jogo real como campo de provas de engenharia e IA",
      labLead:
        "Em vez de um benchmark sintético, o Hospício São Judas reúne um ambiente 3D completo com iluminação dinâmica, pós-processamento, áudio espacial e empacotamento web/desktop para testar técnicas modernas de desenvolvimento.",
      card1Kicker: "Assets 3D & Áudio IA",
      card1Title: "Pipeline local no ComfyUI com fallback procedural",
      card1Desc:
        "Texturas, pôsteres, modelos GLB (Trellis 2 / Krea 2 Turbo) e trilhas/SFX (Stable Audio 3) com otimização automática de malha e texturas — e fallback procedural completo se algum asset faltar.",
      card2Kicker: "Codificação Agêntica",
      card2Title: "Agentes e Qwen local em código de produção",
      card2Desc:
        "Desenvolvimento iterativo com agentes autônomos, skills reutilizáveis e modelos locais (Qwen), validando desde refatorações de engine até testes automatizados de controles e builds.",
      card3Kicker: "Performance & WebGPU",
      card3Title: "Otimizações medidas em Babylon.js",
      card3Desc:
        "Suporte a WebGPU com fallback automático para WebGL2, resolução 3D independente do HUD, limite de FPS configurável (60 / 120 / Livre), LODs e benchmark automatizado no Chrome.",
      card4Kicker: "Atmosfera 1974",
      card4Title: "Iluminação, sombras e pós-processamento",
      card4Desc:
        "ACES tone mapping, bloom, vinheta, grão de filme, aberração cromática, névoa exponencial densa, fluorescentes falhando, luz de emergência pulsante e lanterna com sombras suaves.",
      card5Kicker: "Áudio Espacial",
      card5Title: "Web Audio API + síntese procedural",
      card5Desc:
        "Trilha ambiente em loop, efeitos posicionais pelo corredor e necrotério, gotejamento e passos dinâmicos integrados ao ritmo de caminhada e corrida.",
      card6Kicker: "Distribuição Real",
      card6Title: "Build HTML5 no itch.io e executável Windows",
      card6Desc:
        "Empacotamento validado por hash SHA-256 em assets_map.json, gerando tanto o pacote otimizado para jogar direto no navegador (itch.io) quanto o executável portable em Electron.",
      galleryTag: "Galeria de artes do jogo",
      galleryTitle: "Identidade visual da ala abandonada",
      galleryLead:
        "Artes e documentos de cena usados no ambiente do Hospício São Judas. Clique em qualquer imagem para ampliar.",
      gal1Cap: "Arte principal — Hospício São Judas (1974)",
      gal2Cap: "Aviso institucional de corredor",
      gal3Cap: "Cartaz de advertência da ala restrita",
      gal4Cap: "Prontuário clínico encontrado no cenário",
      controlsTag: "Jogabilidade multiplataforma",
      controlsTitle: "Teclado, controle e tela sensível ao toque",
      controlsLead:
        "Jogue no navegador pelo itch.io ou no executável Windows com suporte nativo a mouse/teclado, Gamepad API (Xbox / PlayStation) e controles virtuais em celulares na horizontal.",
      ctrl1Title: "Teclado & Mouse",
      ctrl1Move: "Mover",
      ctrl1Look: "Olhar",
      ctrl1Run: "Correr",
      ctrl1Light: "Lanterna on/off",
      ctrl1Pause: "Menu / Pausa",
      ctrl2Title: "Controle (Gamepad)",
      ctrl2Move: "Andar / Olhar",
      ctrl2Run: "Correr (manter)",
      ctrl2Light: "Lanterna",
      ctrl2Menu: "Confirmar / Jogar",
      ctrl3Title: "Celular (Paisagem)",
      ctrl3Move: "Analógico esquerdo (borda = correr)",
      ctrl3Look: "Arrastar à direita",
      ctrl3Light: "Toque no ícone da lanterna",
      ctrl3Rotate: "Retrato pausa automaticamente",
      supportTitle: "Sobre & Apoie o Projeto",
      supportDescPrefix: "Criado e mantido de forma independente por ",
      supportDescSuffix:
        ". Este projeto é gratuito e aberto para estudo, experimentação e diversão. Se você curtiu o jogo ou os aprendizados técnicos compartilhados, pode apoiar o desenvolvimento:",
      supportBmc: "Buy Me a Coffee",
      supportPix: "Copiar Pix",
      supportPixCopied: "Chave Pix copiada!",
      supportPixLabel: "Pix (chave aleatória):",
      supportItch: "Abrir no itch.io",
      footerMadeBy: "Feito por",
      footerBmc: "Apoiar no Buy Me a Coffee",
      closeLightbox: "Fechar imagem",
    },
    en: {
      pageTitle: "Hospício São Judas — 1974 | Babylon.js 3D Showcase",
      skipLink: "Skip to main content",
      navAbout: "Project",
      navLab: "AI Lab",
      navGallery: "Artwork",
      navControls: "Controls",
      navSupport: "Support",
      navPlay: "Play on itch.io",
      eyebrow: "Playable Showcase • Babylon.js + WebGPU / WebGL2",
      heroTitle: "Hospício São Judas — 1974",
      heroLead:
        "A real first-person horror game built as a hands-on testbed for 3D asset generation, agentic coding with local Qwen models, rendering optimizations, and autonomous workflows in Babylon.js.",
      ctaPlay: "Play on itch.io",
      ctaRepo: "View source on GitHub",
      heroCaptionLeft: "Abandoned Ward • 1974",
      heroCaptionRight: "HTML5 + Windows Portable",
      labTag: "Behind the experiment",
      labTitle: "A real game as an engineering & AI proving ground",
      labLead:
        "Instead of a synthetic benchmark, Hospício São Judas brings together a complete 3D environment with dynamic lighting, post-processing, spatial audio, and web/desktop packaging to test modern development workflows.",
      card1Kicker: "AI 3D Assets & Audio",
      card1Title: "Local ComfyUI pipeline with procedural fallback",
      card1Desc:
        "Textures, posters, GLB models (Trellis 2 / Krea 2 Turbo), and audio/SFX (Stable Audio 3) with automated mesh and texture optimization — plus full procedural fallbacks if any asset is missing.",
      card2Kicker: "Agentic Coding",
      card2Title: "Autonomous agents & local Qwen in real code",
      card2Desc:
        "Iterative development using autonomous agents, reusable skills, and local Qwen models, covering everything from engine refactors to automated control tests and release builds.",
      card3Kicker: "Performance & WebGPU",
      card3Title: "Measured Babylon.js optimizations",
      card3Desc:
        "WebGPU support with automatic WebGL2 fallback, 3D render resolution decoupled from HUD, configurable FPS caps (60 / 120 / Unlimited), LODs, and automated Chrome benchmarks.",
      card4Kicker: "1974 Atmosphere",
      card4Title: "Lighting, shadows & post-processing",
      card4Desc:
        "ACES tone mapping, bloom, vignette, film grain, chromatic aberration, dense exponential fog, flickering fluorescents, pulsing emergency light, and a soft-shadow flashlight.",
      card5Kicker: "Spatial Audio",
      card5Title: "Web Audio API + procedural synthesis",
      card5Desc:
        "Looping ambient soundtrack, positional SFX across the corridor and morgue, dripping water, and dynamic footsteps tied to walking and sprinting.",
      card6Kicker: "Real Distribution",
      card6Title: "HTML5 build on itch.io & Windows portable",
      card6Desc:
        "SHA-256 hash-verified packaging via assets_map.json, producing both an optimized browser-ready itch.io bundle and a standalone Windows Electron executable.",
      galleryTag: "In-game art gallery",
      galleryTitle: "Visual identity of the abandoned ward",
      galleryLead:
        "Key art and in-world documents used across Hospício São Judas. Click any image to inspect it up close.",
      gal1Cap: "Key art — Hospício São Judas (1974)",
      gal2Cap: "Institutional hallway notice",
      gal3Cap: "Restricted wing warning poster",
      gal4Cap: "Clinical patient chart found in the ward",
      controlsTag: "Cross-platform play",
      controlsTitle: "Keyboard, gamepad, and touch controls",
      controlsLead:
        "Play right in your browser on itch.io or via the Windows build with native mouse/keyboard, Gamepad API (Xbox / PlayStation), and landscape mobile touch controls.",
      ctrl1Title: "Keyboard & Mouse",
      ctrl1Move: "Move",
      ctrl1Look: "Look",
      ctrl1Run: "Sprint",
      ctrl1Light: "Flashlight on/off",
      ctrl1Pause: "Menu / Pause",
      ctrl2Title: "Gamepad",
      ctrl2Move: "Move / Look",
      ctrl2Run: "Sprint (hold)",
      ctrl2Light: "Flashlight",
      ctrl2Menu: "Confirm / Start",
      ctrl3Title: "Mobile (Landscape)",
      ctrl3Move: "Left stick (edge = sprint)",
      ctrl3Look: "Drag right side",
      ctrl3Light: "Tap flashlight icon",
      ctrl3Rotate: "Portrait pauses automatically",
      supportTitle: "About & Support the Project",
      supportDescPrefix: "Independently created and maintained by ",
      supportDescSuffix:
        ". This project is free and open for study, experimentation, and play. If you enjoyed the game or the technical findings, you can support ongoing development:",
      supportBmc: "Buy Me a Coffee",
      supportPix: "Copy Pix",
      supportPixCopied: "Pix key copied!",
      supportPixLabel: "Pix (random key):",
      supportItch: "Open on itch.io",
      footerMadeBy: "Made by",
      footerBmc: "Support on Buy Me a Coffee",
      closeLightbox: "Close image",
    },
  };

  let currentLang = "pt";

  function applyLanguage(lang) {
    currentLang = I18N[lang] ? lang : "pt";
    const dict = I18N[currentLang];
    document.documentElement.lang = currentLang === "pt" ? "pt-BR" : "en";
    document.title = dict.pageTitle;

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (dict[key]) el.textContent = dict[key];
    });

    document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
      const key = el.getAttribute("data-i18n-aria");
      if (dict[key]) el.setAttribute("aria-label", dict[key]);
    });

    document.querySelectorAll(".lang-btn").forEach((btn) => {
      const isActive = btn.getAttribute("data-lang") === currentLang;
      btn.setAttribute("aria-pressed", String(isActive));
    });

    try {
      localStorage.setItem(STORAGE_KEY, currentLang);
    } catch {
      // ignore storage errors
    }
  }

  // Init language
  let savedLang = null;
  try {
    savedLang = localStorage.getItem(STORAGE_KEY);
  } catch {
    savedLang = null;
  }
  applyLanguage(savedLang || "pt");

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyLanguage(btn.getAttribute("data-lang"));
    });
  });

  // Footer year
  const yearEl = document.getElementById("current-year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  // Pix copy button
  const pixBtn = document.getElementById("copy-pix-btn");
  const pixBtnLabel = document.getElementById("copy-pix-label");
  const pixBox = document.getElementById("pix-fallback-box");
  let pixTimer = null;

  if (pixBtn && pixBtnLabel && pixBox) {
    pixBtn.addEventListener("click", async () => {
      pixBox.hidden = false;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(PIX_KEY);
        }
      } catch {
        // Fallback box is already visible for manual selection
      }

      pixBtn.classList.add("is-copied");
      pixBtnLabel.textContent = I18N[currentLang].supportPixCopied;

      if (pixTimer) clearTimeout(pixTimer);
      pixTimer = setTimeout(() => {
        pixBtn.classList.remove("is-copied");
        pixBtnLabel.textContent = I18N[currentLang].supportPix;
      }, 2600);
    });
  }

  // Lightbox
  const lightbox = document.getElementById("lightbox");
  const lightboxImg = document.getElementById("lightbox-img");
  const lightboxCaption = document.getElementById("lightbox-caption");
  const lightboxClose = document.getElementById("lightbox-close");
  let lastTrigger = null;

  function openLightbox(src, alt, caption, trigger) {
    if (!lightbox || !lightboxImg || !lightboxCaption) return;
    lastTrigger = trigger;
    lightboxImg.src = src;
    lightboxImg.alt = alt;
    lightboxCaption.textContent = caption;
    lightbox.hidden = false;
    document.body.style.overflow = "hidden";
    if (lightboxClose) lightboxClose.focus();
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.hidden = true;
    document.body.style.overflow = "";
    if (lastTrigger) lastTrigger.focus();
  }

  document.querySelectorAll(".gallery-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const img = btn.querySelector("img");
      const fig = btn.closest("figure");
      const cap = fig ? fig.querySelector("figcaption")?.textContent || "" : "";
      if (img) {
        openLightbox(img.currentSrc || img.src, img.alt, cap, btn);
      }
    });
  });

  if (lightboxClose) {
    lightboxClose.addEventListener("click", closeLightbox);
  }

  if (lightbox) {
    lightbox.addEventListener("click", (e) => {
      if (e.target === lightbox) closeLightbox();
    });
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && lightbox && !lightbox.hidden) {
      closeLightbox();
    }
  });
})();
