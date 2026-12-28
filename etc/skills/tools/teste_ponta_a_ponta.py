"""Teste de ponta a ponta (PASSO 0 do prompt):
1) textura de azulejo (Krea)  2) cadeira de rodas (Krea -> Trellis 2)  3) gotejamento (Stable Audio)
Roda UM trabalho por vez, com /free entre etapas. Loga em logs/passo0.log.

IMPORTANTE: os workflows sao exportados em formato API, onde cada no e
{"inputs": {...}, "class_type": ...}. Todos os campos vivem em ["inputs"].
"""
import json
import os
import random
import sys
import time
from pathlib import Path

ROOT = str(Path(__file__).resolve().parents[3])
sys.path.insert(0, str(Path(__file__).resolve().parent))
import comfy_client as c  # noqa: E402

WF_DIR = Path(os.environ.get("COMFYUI_WORKFLOW_DIR", Path(ROOT) / "etc" / "skills" / "workflows"))
LOGS = os.path.join(ROOT, "logs")


def plog(msg: str) -> None:
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line, flush=True)
    os.makedirs(LOGS, exist_ok=True)
    with open(os.path.join(LOGS, "passo0.log"), "a", encoding="utf-8") as log_file:
        log_file.write(line + "\n")


def seed():
    return random.randint(1, 2**48)


def set_in(wf: dict, node: str, field: str, value) -> None:
    """Set an existing API-format input; fail instead of silently adding a typo."""
    if node not in wf or not isinstance(wf[node], dict):
        raise KeyError(f"no {node} nao existe no workflow")
    inputs = wf[node].get("inputs")
    if not isinstance(inputs, dict) or field not in inputs:
        raise KeyError(f"input {field!r} nao existe no no {node}")
    inputs[field] = value


def run_krea(prompt: str, prefix: str, aspect: str = "1:1 (Square)") -> str:
    """Gera imagem com Krea e retorna caminho local do PNG.

    aspect precisa ser uma das opções EXATAS do COMBO do ResolutionSelector
    ("1:1 (Square)", "16:9 (Widescreen)", ...). Valor invalido faz o grafo
    abortar em silencio (so o preview de texto roda, sem SaveImage).
    """
    wf = c.load_workflow(WF_DIR / "image_krea2_turbo_t2i.json")
    # conforme o prompt do projeto: Refine Prompt (30:24) e LoRA (30:23)
    # ficam como estao no arquivo original (nao tocamos neles)
    set_in(wf, "30:19", "value", prompt)
    set_in(wf, "30:3", "seed", seed())
    set_in(wf, "49", "aspect_ratio", aspect)
    set_in(wf, "49", "megapixels", 1)
    set_in(wf, "29", "filename_prefix", prefix)
    pid = c.queue_prompt(wf)
    plog(f"krea '{prefix}' enfileirado: {pid}")
    hist = c.wait_prompt(pid, timeout_s=600, quiet_log_s=30)
    if hist is None:
        raise RuntimeError(f"krea timeout: {prefix}")
    paths = c.download_output(hist)
    pngs = [p for p in paths if p.lower().endswith(".png") and "temp" not in p]
    if not pngs:
        raise RuntimeError(f"krea sem png no history: {hist.get('outputs', {}).keys()}")
    return pngs[0]


def run_trellis(image_path: str, obj_id: str) -> str:
    """Gera GLB de um objeto a partir de imagem. Timeout 40 min."""
    fname = c.upload_image(image_path, f"hospicio_{obj_id}.png")
    wf = c.load_workflow(WF_DIR / "3d_pixal3d_trellis2_web_optimized.json")
    set_in(wf, "122", "image", fname)
    for k in ("3", "12", "18", "23"):
        set_in(wf, k, "seed", seed())
    pid = c.queue_prompt(wf)
    plog(f"trellis '{obj_id}' enfileirado: {pid} (timeout 40min)")
    t0 = time.time()
    hist = c.wait_prompt(pid, timeout_s=2400, quiet_log_s=120)
    if hist is None:
        raise RuntimeError(f"trellis timeout: {obj_id}")
    paths = c.download_output(hist)
    # glb do Save3DAdvanced (pasta 3d/); ignora previews
    glbs = [p for p in paths if p.lower().endswith(".glb") and "preview" not in os.path.basename(p).lower()]
    if glbs:
        return max(glbs, key=os.path.getmtime)
    d3 = os.path.join(c.COMFY_OUTPUT, "3d")
    if os.path.isdir(d3):
        g = c.newest_file(d3, (".glb",), after_ts=t0 - 5)
        if g:
            return g
    raise RuntimeError(f"trellis sem glb: {obj_id}")


def run_audio(prompt: str, choice: str, seconds: float, prefix: str) -> str:
    """Gera audio com Stable Audio 3. Retorna caminho local do mp3."""
    wf = c.load_workflow(WF_DIR / "audio_stable_audio_3_medium.json")
    set_in(wf, "52:31", "value", prompt)
    set_in(wf, "52:43", "choice", choice)
    set_in(wf, "52:36", "value", seconds)
    set_in(wf, "52:3", "seed", seed())
    set_in(wf, "52:35", "value", False)  # reprompt off: texto vai direto ao codificador
    set_in(wf, "57", "filename_prefix", prefix)
    pid = c.queue_prompt(wf)
    plog(f"audio '{prefix}' enfileirado: {pid}")
    hist = c.wait_prompt(pid, timeout_s=600, quiet_log_s=30)
    if hist is None:
        raise RuntimeError(f"audio timeout: {prefix}")
    paths = c.download_output(hist)
    mp3s = [p for p in paths if p.lower().endswith((".mp3", ".wav", ".flac"))]
    if mp3s:
        return mp3s[0]
    raise RuntimeError(f"audio sem arquivo: {hist.get('outputs', {}).keys()}")


def main() -> None:
    results = {}
    # --- 1) textura ---------------------------------------------------------
    try:
        png = run_krea(
            "seamless tileable texture of dirty cracked hospital wall tiles, "
            "flat, top-down view, no perspective, no objects, grimy grout, chipped ceramic, mold stains",
            "hospicio/test_tile",
        )
        results["tile"] = png
        plog(f"OK textura: {png}")
    except Exception as e:
        results["tile"] = f"ERRO: {e}"
        plog(results["tile"])
    c.free_memory()
    time.sleep(20)

    # --- 2) cadeira de rodas: krea -> trellis ---------------------------------
    try:
        img = run_krea(
            "single old rusty wheelchair, centered, full object visible, plain light gray background, "
            "studio lighting, three-quarter view, photorealistic, abandoned, rusty, horror",
            "hospicio/obj_wheelchair_src",
        )
        plog(f"OK imagem cadeira: {img}")
        glb = run_trellis(img, "wheelchair")
        results["wheelchair"] = glb
        plog(f"OK glb cadeira: {glb} ({os.path.getsize(glb)} bytes)")
    except Exception as e:
        results["wheelchair"] = f"ERRO: {e}"
        plog(results["wheelchair"])
    c.free_memory()
    time.sleep(20)

    # --- 3) gotejamento -------------------------------------------------------
    try:
        mp3 = run_audio(
            "water dripping slowly into a puddle, empty hospital, reverb, isolated",
            "SFX", 5, "hospicio/test_drip",
        )
        results["drip"] = mp3
        plog(f"OK audio: {mp3} ({os.path.getsize(mp3)} bytes)")
    except Exception as e:
        results["drip"] = f"ERRO: {e}"
        plog(results["drip"])

    c.free_memory()
    plog("RESUMO PASSO0: " + json.dumps(results))


if __name__ == "__main__":
    main()
