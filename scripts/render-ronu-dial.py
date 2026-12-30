"""Render the watch face with room for live hands.
blender -b --disable-autoexec Ronu-Ultima-Luz.blend -P scripts/render-ronu-dial.py
"""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import bpy

scene = bpy.context.scene
r = scene.render
for obj in scene.objects:
    if obj.name in {'R • Horas', 'R • Filete Horas', 'R • Minutos.001',
                    'R • Filete Minutos', 'R • Segundos', 'R • Eixo', 'R • Pivô'}:
        obj.hide_render = True

r.resolution_percentage = 400
r.use_border = r.use_crop_to_border = True
r.border_min_x, r.border_max_x = 1034.05/1920, 1110.05/1920
r.border_min_y, r.border_max_y = 214.05/1080, 278.05/1080
r.image_settings.file_format = 'PNG'
scene.cycles.use_denoising = True
scene.cycles.samples = 28
scene.cycles.adaptive_threshold = .035
with TemporaryDirectory() as folder:
    r.filepath = str(Path(folder) / 'dial.png')
    bpy.ops.render.render(write_still=True)
    target = Path(__file__).resolve().parents[1] / 'docs/radio/v6-dial.webp'
    subprocess.run(['convert', r.filepath, '-quality', '99', str(target)], check=True)
