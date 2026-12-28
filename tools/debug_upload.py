# -*- coding: utf-8 -*-
"""Teste: upload_image do cliente + trellis com imagem recem-carregada."""
import sys
import time

sys.path.insert(0, r"hospicio-horror\tools")
import comfy_client as c

src = r"C:\Users\ADM\AppData\Local\Comfy-Desktop\ComfyUI-Shared\hospicio\obj_mdl_gurney_src_00003_.png"
name = c.upload_image(src, "hospicio_upload_test.png")
print("upload ->", name)

import os
shared_in = os.path.join(os.path.dirname(c.COMFY_OUTPUT), "input", name)
print("existe em Shared/input?", os.path.isfile(shared_in))
print("existe em Comfy-Desktop/input?", os.path.isfile(os.path.join(c.COMFY_INPUT, name)))
time.sleep(2)
print("depois de 2s, Shared/input?", os.path.isfile(shared_in))