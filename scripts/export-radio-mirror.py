"""Reproject the original Ronu-at-23 material from the V5 camera.

blender -b --disable-autoexec Ronu-Ultima-Luz.blend -P scripts/export-radio-mirror.py
"""
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

import bpy

scene = bpy.context.scene
glass = next(obj for obj in scene.objects if obj.name.startswith('Reflexo | Ronu 23'))
nodes = glass.active_material.node_tree.nodes
# Restore some of the cool light in the glass, retaining the warm key.
nodes['Mix (Legacy)'].inputs[2].default_value = (1, .94, .885, 1)
nodes['Image Texture'].interpolation = 'Cubic'
nodes['Emission'].inputs[1].default_value = 1.27
# Reflected road light is added live. Avoid double reflections at the edge.
nodes['Mix Shader'].inputs[0].default_value = 0
for obj in scene.objects:
    if obj != glass and obj.type not in ('LIGHT', 'CAMERA', 'EMPTY'):
        obj.visible_camera = False

scene.cycles.samples = 8
scene.cycles.use_denoising = False
scene.cycles.use_adaptive_sampling = False
render = scene.render
render.use_compositing = False
render.film_transparent = True
render.resolution_percentage = 400
render.image_settings.file_format = 'PNG'
render.image_settings.color_mode = 'RGBA'
render.use_border = render.use_crop_to_border = True
render.border_min_x, render.border_max_x = 1220 / 1920, 1412 / 1920
render.border_min_y, render.border_max_y = 1 - 163 / 1080, 1 - 78 / 1080
out = Path(__file__).resolve().parents[1] / 'docs/radio/v6-eyes.webp'
with TemporaryDirectory() as folder:
    render.filepath = str(Path(folder) / 'mirror.png')
    bpy.ops.render.render(write_still=True)
    subprocess.run(['convert', render.filepath, '-resize', '576x255', '-unsharp',
                    '0x2+0.65+0.016', '-quality', '96', str(out)], check=True)
