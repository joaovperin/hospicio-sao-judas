import shutil

src = r"C:\Users\ADM\AppData\Local\Comfy-Desktop\ComfyUI-Shared\hospicio\obj_mdl_body_src_00006_.png"
dst = r"C:\Users\ADM\AppData\Local\Comfy-Desktop\ComfyUI-Shared\input\hospicio_body_v2.png"
shutil.copyfile(src, dst)
print("copiado:", dst)