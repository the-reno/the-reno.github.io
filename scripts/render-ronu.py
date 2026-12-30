"""Render the moving interior in the V5 camera with Cycles and OIDN.

blender -b --disable-autoexec Ronu-Ultima-Luz.blend --python-exit-code 1 -P scripts/render-ronu.py
All changes apply in memory. Geometry and the original project are preserved.
"""
from pathlib import Path
import runpy
import subprocess
import sys
from tempfile import TemporaryDirectory

import bpy
import numpy as np


def attributes(obj, projection, right):
    """Anchor fine variation to vertices on the original V5 hand surfaces.

    The fixed portrait camera provides the landmark coordinates. Once assigned,
    the shader attributes live on the mesh, including at curved finger joints.
    """
    mesh = obj.data
    points = np.ones((len(mesh.vertices), 4), dtype=np.float32)
    coords = np.empty((len(points), 3), dtype=np.float32)
    mesh.vertices.foreach_get('co', coords.ravel())
    points[:, :3] = coords
    clip = points @ np.asarray(projection @ obj.matrix_world).T
    x = 960 * (1 + clip[:, 0] / clip[:, 3])
    y = 540 * (1 - clip[:, 1] / clip[:, 3])
    normal = np.empty_like(coords)
    mesh.vertices.foreach_get('normal', normal.ravel())
    facing = np.clip((normal @ np.array([0, -.77, .64]) - .08) * 2.7, 0, 1)

    def store(name, data):
        layer = mesh.attributes.get(name) or mesh.attributes.new(name, 'FLOAT', 'POINT')
        layer.data.foreach_set('value', np.asarray(data, dtype=np.float32))

    def patch(u, v, w, h):
        return np.exp(-((u / w)**2 + (v / h)**2))

    # Thumb nail beds and fine transverse folds at the interphalangeal joint.
    cx, cy, sign = (939, 634, 1) if right else (496, 619, -1)
    u = .864*(x-cx)*sign - .503*(y-cy)
    v = .503*(x-cx)*sign + .864*(y-cy)
    rim = (abs(u/9.25)**3 + abs((v + .012*u*u)/10.7)**3)**(1/3)
    nail = np.clip((1.08-rim)*4.4, 0, 1) * facing
    cuticle = np.exp(-((rim-1.08)/.14)**2) * facing
    store('Nail', nail)
    store('Tip', nail*np.clip((-v-6.2)*.75, 0, 1))
    volume = .43 + .34 * nail - .12 * cuticle
    warmth = .35 * patch(u, v-20, 17, 15)
    shade = 1 - .20*cuticle
    for distance, width in [(18, 9), (21, 14), (24, 10)]:
        groove = patch(u, v-distance+.016*u*u+.48*np.sin(u*.57), width, 1.16)
        volume -= .135 * groove
        shade -= .085 * groove

    joints = ([(1011,654), (1049,673), (1070,707), (1080,745)] if right else
              [(425,638), (387,659), (365,691), (358,724)])
    # Subtle tendon ridges converge towards the wrist. The silhouette is fixed.
    for j,(px,py) in enumerate(joints):
        dx = (x-px)*sign
        dy = y-py
        warmth += .86*patch(dx, dy, 19, 18)
        volume += .16*patch(dx, dy+3, 17, 13)
        for k in (0, 4, 7):
            crease = patch(dx, dy-k+.018*dx*dx-.24*dx+.45*np.sin(dx*.61+k), 12-j, 1.4)
            volume -= .14*crease
            shade -= .10*crease
        length = (812 if right else 801)-py
        a = np.clip(dy/length, 0, 1)
        line = dx - a*((1050 if right else 391)-px)*sign + 3*np.sin(4*a)
        power = np.sin(a*np.pi)**.7
        volume += power * (.30*np.exp(-(line/6)**2)-.079*np.exp(-((line+8)/6)**2))
        shade += power*.10*(np.exp(-(line/7)**2)-np.exp(-((line+9)/7)**2))

    # Fine branching vessels and tiny creases in the sun-exposed skin.
    centre = (1040 if right else 393)
    span = np.clip((y-684)/97, 0, 1)
    path = (x-centre)*sign + 6 - 18*span + 4*np.sin(y*.08) + 1.7*np.sin(y*.149)
    vein = patch(path, y-740, 3.6, 52) + .74*patch(path+.44*(y-739), y-704, 2.7, 29)
    volume += vein*.11
    store('Vein', vein*facing)
    for n in (0, 5, 13):
        dx = (x-(1051 if right else 367))*sign
        dy = y-(781 if right else 772)-n+.24*dx-.002*dx**2+1.6*np.sin(dx*.13+n)
        wrinkle = patch(dx, dy, 33, 1.5)
        volume -= .09*wrinkle
        shade -= .064*wrinkle
    store('Warmth', np.minimum(warmth, 1)*facing)
    store('SkinRelief', .43+(volume-.43)*facing)
    store('SkinFolds', 1+(shade-1)*facing)


def improve_materials(scene, cam):
    dg = bpy.context.evaluated_depsgraph_get()
    projection = cam.calc_matrix_camera(dg, x=1920, y=1080) @ cam.matrix_world.inverted()
    for side in ('esquerdo', 'direito'):
        attributes(bpy.data.objects['Ronu • mão e braço '+side], projection, side=='direito')
        # Preserve the V5 strand direction. Give fine, tapered hairs enough
        # coverage to survive denoising and a single resample in the browser.
        hair = bpy.data.objects['Pelagem fina do braço '+side].data
        for i in range(0, len(hair.vertices), 2):
            a, b = hair.vertices[i:i+2]
            delta = (a.co-b.co)*.10
            a.co += delta
            b.co -= delta
        hair.update()
    skin = bpy.data.materials['Ronu • pele bronzeada'].node_tree
    nodes, link = skin.nodes, skin.links.new
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Subsurface Weight'].default_value = .135
    bsdf.inputs['Subsurface Scale'].default_value = .0021
    bsdf.inputs['Specular IOR Level'].default_value = .345
    nodes['Noise Texture'].inputs['Scale'].default_value = 230
    nodes['Noise Texture.001'].inputs['Scale'].default_value = 1060
    nodes['Bump'].inputs['Strength'].default_value = .42
    nodes['Bump'].inputs['Distance'].default_value = .00030
    nodes['Ambient Occlusion'].inputs['Distance'].default_value = .037
    nodes['Ambient Occlusion'].samples = 8
    nodes['Mix (Legacy)'].inputs[0].default_value = .96
    ramp = nodes['Color Ramp'].color_ramp.elements
    ramp[0].color = (.154,.053,.025,1)
    ramp[1].color = (.261,.103,.049,1)

    def attribute(name):
        a = nodes.new('ShaderNodeAttribute')
        a.attribute_name = name
        return a.outputs['Fac']

    def mix(source, pigment, amount, operation='MIX'):
        m = nodes.new('ShaderNodeMixRGB')
        m.blend_type = operation
        link(source, m.inputs[1])
        for value, slot in [(amount, 0), (pigment, 2)]:
            if isinstance(value, (float, tuple)):
                m.inputs[slot].default_value = value
            else:
                link(value, m.inputs[slot])
        return m.outputs[0]

    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 67
    noise.inputs['Detail'].default_value = 4
    link(nodes['Texture Coordinate'].outputs['Object'], noise.inputs['Vector'])
    blush = nodes.new('ShaderNodeValToRGB')
    blush.color_ramp.elements[0].position = .27
    blush.color_ramp.elements[0].color = (.68,.53,.44,1)
    blush.color_ramp.elements[1].position = .73
    blush.color_ramp.elements[1].color = (1.25,1.29,1.33,1)
    link(noise.outputs[0], blush.inputs[0])
    tone = mix(nodes['Mix (Legacy)'].outputs[0], blush.outputs[0], .21, 'MULTIPLY')
    tone = mix(tone, (1.05,.78,.81,1), attribute('Warmth'), 'MULTIPLY')
    tone = mix(tone, (.81,.96,1.04,1), attribute('Vein'), 'MULTIPLY')
    tone = mix(tone, attribute('SkinFolds'), 1., 'MULTIPLY')
    tone = mix(tone, (1.27,1.37,1.69,1), attribute('Nail'), 'MULTIPLY')
    tone = mix(tone, (1.18,1.44,1.34,1), attribute('Tip'), 'MULTIPLY')
    link(tone, bsdf.inputs['Base Color'])
    matte = mix(noise.outputs[0], (.49,.49,.49,1), .55)
    finish = mix(matte, (.28,.28,.28,1), attribute('Nail'))
    link(finish, bsdf.inputs['Roughness'])
    bumps = nodes.new('ShaderNodeBump')
    bumps.inputs['Strength'].default_value = .69
    bumps.inputs['Distance'].default_value = .0026
    link(attribute('SkinRelief'), bumps.inputs['Height'])
    link(nodes['Bump'].outputs[0], bumps.inputs['Normal'])
    link(bumps.outputs[0], bsdf.inputs['Normal'])

    linen = bpy.data.materials['Linho lavado • cru'].node_tree.nodes
    linen['Principled BSDF'].inputs['Sheen Weight'].default_value = .19
    linen['Bump'].inputs['Distance'].default_value = .00042
    linen['Noise Texture'].inputs['Scale'].default_value = 209.
    linen['Noise Texture.001'].inputs['Scale'].default_value = 854.
    linen['Mix (Legacy)'].inputs[0].default_value = .91
    # Stronger reflected light along edges, a cooler and softer fill in shade.
    for name, power in [('Preenchimento • motorista', .66), ('Rebatedor • céu', 2.24),
                        ('Fim de tarde • contraluz', 2.65), ('Janela esquerda', 8.35),
                        ('Luz rasante • metal', .61), ('Recorte no volante • direita', 1.18)]:
        bpy.data.objects[name].data.energy = power
    leather = bpy.data.materials['R • Pulseira de couro'].node_tree.nodes
    leather['Bump'].inputs['Distance'].default_value = .00024
    leather['Noise Texture.001'].inputs['Scale'].default_value = 960.
    leather['Principled BSDF'].inputs['Coat Weight'].default_value = .31
    vinyl = bpy.data.materials['Vinil grafite'].node_tree.nodes
    vinyl['Principled BSDF'].inputs['Roughness'].default_value = .46
    vinyl['Bump.001'].inputs['Distance'].default_value = .0007
    vinyl['Noise Texture.001'].inputs['Scale'].default_value = 281


def render(scene, cam, objects, out, modes):
    improve_materials(scene, cam)
    r = scene.render
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGBA'
    r.film_transparent = r.use_persistent_data = True
    scene.cycles.use_denoising = scene.cycles.use_adaptive_sampling = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.samples = 30
    scene.cycles.adaptive_threshold = .036
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 1340, 150
    cam.data.shift_y -= 130/1920
    r.use_border = r.use_crop_to_border = True
    # Crop in original lens units. Texture pixels are sampled at 1.5x.
    with TemporaryDirectory() as folder:
        for mode in modes:
            x, y, width, height = (378,380,680,660) if mode == 'wheel' else (0,380,1440,960)
            r.border_min_x = x/1920
            r.border_max_x = (x+width+.05)/1920
            r.border_min_y = 1-(y+height-.05)/1340
            r.border_max_y = 1-(y-.05)/1340
            for obj, kind in objects:
                obj.visible_camera = kind == mode or (mode == 'driver' and kind in ('wheel','arms'))
            src = Path(folder) / (mode+'.png')
            r.filepath = str(src)
            bpy.ops.render.render(write_still=True)
            target = out / ('v6-'+mode+'.webp')
            subprocess.run(['convert', str(src), '-quality', '96', str(target)], check=True)
            print(target.name, target.stat().st_size, flush=True)


if __name__ == '__main__':
    # Reuse the camera and layer assignments without exporting a new rig.
    config = runpy.run_path(str(Path(__file__).with_name('export-radio-v5.py')))
    modes = [arg for arg in sys.argv if arg in ('driver', 'arms', 'wheel')]
    render(config['scene'], config['cam'], config['objects'], config['out'], modes or ['driver', 'arms', 'wheel'])
