"""Cliente HTTP minimo do ComfyUI (urllib, sem dependencias).

Funcoes: ping, upload de imagem, enfileirar workflow, esperar conclusao
com timeout/log, baixar arquivos de saida, liberar memoria e utilitarios
de achado de arquivo no diretorio de output do Comfy.
"""
from __future__ import annotations

import json
import os
import shutil
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime

BASE = os.environ.get("COMFYUI_BASE_URL", "http://127.0.0.1:8188").rstrip("/")
CLIENT_ID = str(uuid.uuid4())

# The environment overrides let other ComfyUI installations reuse this client.
_local_app_data = os.environ.get("LOCALAPPDATA", os.path.expanduser("~"))
_shared_output = os.path.join(_local_app_data, "Comfy-Desktop", "ComfyUI-Shared")
_classic_output = os.path.join(_local_app_data, "Comfy-Desktop", "ComfyUI", "output")
COMFY_OUTPUT = os.environ.get(
    "COMFYUI_OUTPUT_DIR", _shared_output if os.path.isdir(_shared_output) else _classic_output
)
# O LoadImage da API le de ComfyUI-Shared/input (confirmado empiricamente:
# o servidor roda com --input-directory ComfyUI-Shared/input; gravar apenas
# em Comfy-Desktop/input gera "Invalid image file").
COMFY_INPUT = os.environ.get("COMFYUI_INPUT_DIR", os.path.join(COMFY_OUTPUT, "input"))


def _safe_name(name: str) -> str:
    """Require a single filename component before using ComfyUI output data."""
    if not name or name in (".", "..") or os.path.basename(name) != name or "/" in name or "\\" in name:
        raise ValueError(f"nome de arquivo invalido: {name!r}")
    return name


def _inside(root: str, *parts: str) -> str:
    base = os.path.realpath(root)
    target = os.path.realpath(os.path.join(base, *parts))
    if os.path.commonpath((base, target)) != base:
        raise ValueError("caminho de output do ComfyUI sai da pasta configurada")
    return target


def log(msg: str) -> None:
    print(f"[{datetime.now().strftime('%H:%M:%S')}] {msg}", flush=True)


def ping(timeout: int = 5) -> bool:
    """Checa se o servidor responde (GET /system_stats)."""
    try:
        with urllib.request.urlopen(BASE + "/system_stats", timeout=timeout) as r:
            return r.status == 200
    except Exception:
        return False


def _post_json(path: str, payload: dict, timeout: int = 60):
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def upload_image(local_path: str, name: str | None = None) -> str:
    """Copia UMA imagem para a pasta input do ComfyUI e retorna o nome usado.

    CONFIRMADO POR TESTE: o LoadImage da API so aceita arquivos de
    ComfyUI-Shared/input. Gravar em Comfy-Desktop/input nao basta
    ("Invalid image file"). Gravamos nas duas por seguranca.
    """
    source = os.path.realpath(local_path)
    if not os.path.isfile(source):
        raise FileNotFoundError(f"imagem de entrada nao encontrada: {local_path}")
    name = _safe_name(name or os.path.basename(source))
    # grava primeiro na pasta que o servidor LE (ComfyUI-Shared/input)
    for d in (COMFY_INPUT, os.path.join(os.path.dirname(COMFY_OUTPUT), "input")):
        try:
            os.makedirs(d, exist_ok=True)
            shutil.copyfile(source, _inside(d, name))
        except OSError as e:
            log(f"upload_image: falha ao gravar {d}: {e}")
    if not os.path.isfile(os.path.join(COMFY_INPUT, name)):
        raise RuntimeError(f"falha ao gravar imagem de input em {COMFY_INPUT}")
    return name


def queue_prompt(workflow: dict) -> str:
    """POST /prompt. Retorna prompt_id."""
    res = _post_json("/prompt", {"prompt": workflow, "client_id": CLIENT_ID}, timeout=120)
    return res["prompt_id"]


def wait_prompt(prompt_id: str, timeout_s: int = 2400, quiet_log_s: int = 60) -> dict | None:
    """Consulta GET /history/<id> ate concluir. None em timeout.

    Loga progresso periodicamente. NAO cancela nada no timeout.
    """
    start = time.time()
    last_log = 0.0
    while time.time() - start < timeout_s:
        try:
                safe_prompt_id = urllib.parse.quote(prompt_id, safe="")
                with urllib.request.urlopen(f"{BASE}/history/{safe_prompt_id}", timeout=30) as r:
                    hist = json.loads(r.read().decode("utf-8"))
        except Exception as e:
            log(f"history error: {e}")
            hist = {}
        if prompt_id in hist:
            h = hist[prompt_id]
            status = h.get("status", {})
            if status.get("completed", False) or status.get("status_str") == "success":
                return h
            # falha explicita?
            msgs = status.get("messages", [])
            for m in msgs:
                if m and m[0] == "execution_error":
                    log("execution_error: " + json.dumps(m[1])[:800])
                    return h
        now = time.time()
        if now - last_log >= quiet_log_s:
            log(f"aguardando {prompt_id[:8]}... ({int(now - start)}s / {timeout_s}s)")
            last_log = now
        time.sleep(5)
    log(f"TIMEOUT de {timeout_s}s para {prompt_id[:8]} (nao cancelado)")
    return None


def download_output(history: dict) -> list[str]:
    """Baixa os arquivos de saida do history para COMFY_OUTPUT (ja estao la).

    Retorna os caminhos locais dos outputs (output tipo 'output').
    Nota: o Save3DAdvanced do workflow 3D usa a chave '3d' no history.
    """
    out = history.get("outputs", {})
    paths = []
    for node_id, node_out in out.items():
        for key, items in node_out.items():
            if key in ("camera_info", "model_3d_info"):
                continue
            if not isinstance(items, list):
                continue
            for item in items:
                if not isinstance(item, dict):
                    continue
                fn = item.get("filename")
                if not fn:
                    continue
                local = _fetch_output(fn, item.get("subfolder", ""), item.get("type", "output"))
                if local:
                    paths.append(local)
    return paths


def _fetch_output(filename: str, subfolder: str, ftype: str) -> str | None:
    """Baixa via GET /view para a pasta COMFY_OUTPUT (espelhando subpastas)."""
    filename = _safe_name(filename)
    parts = [part for part in subfolder.replace("\\", "/").split("/") if part]
    if any(part in (".", "..") for part in parts):
        raise ValueError("subpasta de output invalida")
    q = urllib.parse.urlencode({"filename": filename, "subfolder": subfolder, "type": ftype})
    try:
        with urllib.request.urlopen(f"{BASE}/view?{q}", timeout=120) as r:
            data = r.read()
    except Exception as e:
        # fallback: copiar direto da pasta output
        src = _inside(COMFY_OUTPUT, *parts, filename)
        if os.path.isfile(src):
            with open(src, "rb") as f:
                data = f.read()
        else:
            log(f"falha ao baixar {filename}: {e}")
            return None
    dst_dir = _inside(COMFY_OUTPUT, *parts)
    os.makedirs(dst_dir, exist_ok=True)
    dst = _inside(dst_dir, filename)
    with open(dst, "wb") as f:
        f.write(data)
    return dst


def newest_file(directory: str, exts: tuple[str, ...], after_ts: float = 0) -> str | None:
    """Arquivo mais novo com uma das extensoes em directory (recursivo)."""
    best, best_t = None, after_ts
    for root, _dirs, files in os.walk(directory):
        for fn in files:
            if fn.lower().endswith(exts):
                p = os.path.join(root, fn)
                t = os.path.getmtime(p)
                if t >= best_t:
                    best, best_t = p, t
    return best


def free_memory() -> None:
    """POST /free: descarrega modelos e libera VRAM/RAM."""
    try:
        _post_json("/free", {"unload_models": True, "free_memory": True}, timeout=60)
        log("memoria liberada (/free)")
    except Exception as e:
        log(f"/free falhou: {e}")


def load_workflow(path: str | os.PathLike[str]) -> dict:
    with open(path, encoding="utf-8") as f:
        return json.load(f)
