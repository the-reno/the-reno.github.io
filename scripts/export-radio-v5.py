"""Export the approved camera and the moving parts without saving the source file.

From the repository root, use Blender 4.3 with Cycles, OIDN and ImageMagick.
blender -b --disable-autoexec Ronu-Ultima-Luz.blend --python-exit-code 1 -P scripts/export-radio-v5.py
Append -- --mesh-only to refresh just the WebGL geometry.
"""
import struct
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy

out = Path(__file__).resolve().parents[1] / "docs/radio"
scene = bpy.context.scene
cam = scene.camera
wheel = bpy.data.objects["Volante • giro Y"]
wheel_parts = set(wheel.children_recursive)


def layer(obj):
    code = obj.users_collection[0].name[:2]
    landscape = ("Acostamento", "Arame", "Araucárias", "Bordo", "Capim",
                 "Faixa amarela", "Montanhas", "Mourão", "Pista", "Talude")
    if code in ("09", "30", "32") or (code == "14" and obj.name.startswith(landscape)):
        return None
    # These are either interactive in the simulator or removed from this edition.
    if obj.name.startswith(("Agulha", "0 0 0 2 0 5", "Para-brisa", "Chave", "Argola", "Costura do chaveiro")):
        return None
    if obj in wheel_parts:
        return "wheel"
    if code in ("20", "21"):
        return "arms"
    return "legs" if code == "22" else "dash"


objects = [(obj, layer(obj)) for obj in scene.objects
           if obj.type not in ("CAMERA", "LIGHT", "EMPTY") and not obj.hide_render]


def render_passes(folder):
    def webp(source, name, quality, crop=None):
        args = ["-crop", crop, "+repage"] if crop else []
        subprocess.run(["convert", str(source), *args, "-quality", str(quality),
                        str(out / f"v5-{name}.webp")], check=True)

    sky = next(im for im in bpy.data.images if im.name.startswith("Vale |"))
    panorama = folder / "panorama"
    panorama.write_bytes(sky.packed_file.data)
    webp(panorama, "serra", 94)
    r = scene.render
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGBA"
    r.film_transparent = r.use_persistent_data = True
    r.resolution_percentage = 100
    scene.cycles.use_denoising = scene.cycles.use_adaptive_sampling = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.adaptive_threshold = .045
    scene.cycles.samples = 23
    camera = cam.data
    initial = camera.lens, camera.shift_x, camera.shift_y
    for name in ("dash", "legs", "arms", "wheel", "driver"):
        # Overscan preserves a 1920 x 1080 centre for all the screen overlays.
        width = 2880 if name == "dash" else 1920
        height = 1080 if name in ("dash", "legs") else 1340
        r.resolution_x, r.resolution_y = width, height
        camera.lens, camera.shift_x, camera.shift_y = (x * 1920 / width for x in initial)
        camera.shift_y -= (height - 1080) / (2 * width)
        for obj, kind in objects:
            # Keep neighbouring parts in reflections, shadows and indirect light.
            obj.visible_camera = kind == name or (name == "driver" and kind in ("wheel", "arms"))
        src = folder / (name + ".png")
        r.filepath = str(src)
        bpy.ops.render.render(write_still=True)
        if name == "dash":
            webp(src, "cabin", 95)
            webp(src, "eyes", 96, "192x85+1700+78")
        elif name == "legs":
            webp(src, name, 90, "960x180+240+900")
        elif name == "wheel":
            webp(src, name, 96, "680x660+378+380")
        else:
            webp(src, name, 92, "1440x960+0+380")
    camera.lens, camera.shift_x, camera.shift_y = initial
    r.resolution_x, r.resolution_y = 1920, 1080


def mesh(file, graph, part):
    vertices, indices = [], []
    # Fine seams, lettering and hair remain in the Cycles textures.
    solids = ("Ronu", "Manga", "R • Pulseira", "R • Carrura", "R • Asas", "R • Cristal",
              "R • Coroa", "R • Luneta", "R • Mostrador", "R • Passador")
    for obj, kind in objects:
        if kind != part:
            continue
        if part == "wheel" and not obj.name.startswith(("Aro", "Buzina", "Raio em", "Cercadura", "Contorno")):
            continue
        if part == "arms":
            if not obj.name.startswith(solids):
                continue
            obj.modifiers.clear()
            if obj.name.startswith(("Ronu", "Manga")):
                decimate = obj.modifiers.new("Web", "DECIMATE")
                decimate.ratio = .043 if obj.name.startswith("Ronu") else .48
            graph.update()
        evaluated = obj.evaluated_get(graph)
        data = evaluated.to_mesh()
        data.calc_loop_triangles()
        base = len(vertices)
        for point in data.vertices:
            position = evaluated.matrix_world @ point.co
            vertices.append(tuple(round(x * 25000) for x in position))
        indices.extend(base+i for tri in data.loop_triangles for i in tri.vertices)
        evaluated.to_mesh_clear()
    assert 0 < len(vertices) < 65536
    file.write(struct.pack("<2I", len(vertices), len(indices)))
    for point in vertices:
        file.write(struct.pack("<3h", *point))
    file.write(struct.pack(f"<{len(indices)}H", *indices))
    file.write(bytes(-file.tell() % 4))


if __name__ == "__main__":
    if "--mesh-only" not in sys.argv:
        with TemporaryDirectory() as folder:
            render_passes(Path(folder))

    deps = bpy.context.evaluated_depsgraph_get()
    projection = cam.calc_matrix_camera(deps, x=1920, y=1080) @ cam.matrix_world.inverted()
    with (out / "v5-driver.bin").open("wb") as stream:
        # Column-major camera matrix, pivot, axis, then two aligned indexed meshes.
        stream.write(struct.pack("<16f", *(n for row in projection.transposed() for n in row)))
        stream.write(struct.pack("<6f", *wheel.matrix_world.translation, *wheel.matrix_world.col[1].xyz.normalized()))
        for part in ("wheel", "arms"):
            mesh(stream, deps, part)
