"""Bake the five original mascots' turntables with Blender 4.3 and ImageMagick.
From the project root: blender -b -t 4 -P tools/mascots.py
Optional arguments after -- are the keys of individual teams to rebuild.
"""
import bpy
from math import radians, cos, sin, pi, sqrt
from mathutils import Vector
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import sys

clubs = {
    'cats': ('ff9416', '121f49', 'ff820f', ''),
    'gorillas': ('392330', '1342ce', 'ffbc10', 'DG'),
    'falcons': ('b30736', '20182d', 'df143c', 'TF'),
    'sharks': ('138cce', '10235d', '15edeb', 'MS'),
    'foxes': ('ec2279', '27204e', 'ff3997', 'BF'),
}
ink, snow, ivory, blush = '21142b', 'fffaff', 'fff1d2', 'ff7465'
materials = {}
realtime = False


def material(col):
    if col in materials:
        return materials[col]
    m = bpy.data.materials.new(col)
    m.use_nodes = True
    shader = m.node_tree.nodes.get('Principled BSDF')
    rgb = tuple((int(col[i:i+2], 16) / 255) ** 2.2 for i in (0, 2, 4))
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = .20 if col == ink else .46
    if col == 'ffffff':
        shader.inputs['Emission Color'].default_value = (1, 1, 1, 1)
        shader.inputs['Emission Strength'].default_value = .9
    if col in (cap, visor, fur):
        noise = m.node_tree.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 105
        bump = m.node_tree.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = .25
        bump.inputs['Distance'].default_value = .012
        m.node_tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
        m.node_tree.links.new(bump.outputs[0], shader.inputs['Normal'])
    materials[col] = m
    return m


def paint(obj, col):
    obj.data.materials.append(material(col))
    if obj.type == 'MESH':
        for f in obj.data.polygons:
            f.use_smooth = True
    return obj


def oval(pos, size, col, lean=0, *, detail=None):
    segments = detail or (26 if max(size) > .76 else 14 if max(size) > .22 else 10)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments if realtime else 48,
                                         ring_count=segments//2 if realtime else 28, location=pos)
    o = bpy.context.object
    o.scale = size
    o.rotation_euler.y = radians(lean)
    return paint(o, col)


def tuft(a, b, thickness, col):
    vec = Vector(b) - Vector(a)
    bpy.ops.mesh.primitive_cone_add(vertices=16 if realtime else 40, radius1=thickness, radius2=.019,
                                  depth=vec.length, location=Vector(a) + vec / 2)
    o = bpy.context.object
    o.rotation_euler = vec.to_track_quat('Z', 'Y').to_euler()
    mod = o.modifiers.new('Soft tips', 'BEVEL')
    mod.width = .09
    mod.segments = 2 if realtime else 5
    return paint(o, col)


def line(points, radius, col):
    curve = bpy.data.curves.new('Stitch', 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = 0 if realtime else 4
    if realtime:
        curve.resolution_u = 2
    curve.use_fill_caps = True
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for p, v in zip(spline.bezier_points, points):
        p.co = v
        p.handle_left_type = p.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new('Stitch', curve)
    bpy.context.collection.objects.link(obj)
    return paint(obj, col)


def hat(code):
    # Dome, contrast piping, six stitched panels and curved visor.
    dome = oval((0, .025, .29), (1.035, .926, .787), cap)
    for v in dome.data.vertices:
        if v.co.z < 0:
            v.co.z *= .115
    for angle in range(30, 360, 60):
        a = radians(angle)
        line([(1.035*sin(a)*cos(t), .025-.927*cos(a)*cos(t), .29+.785*sin(t))
              for t in (0, .3, .6, .9, 1.2, 1.5)], .009, cap)
    oval((0, .025, 1.075), (.1, .09, .05), visor)
    line([(1.028*sin(t*pi/12), .025-.924*cos(t*pi/12), .285) for t in range(25)], .022, visor)
    bill = oval((0, -.834, .335), (.914, .584, .068), visor)
    for v in bill.data.vertices:
        v.co.z -= 1.8*v.co.x**2 + .46*v.co.y
    if code:
        bpy.ops.object.text_add(location=(0, -.824, .652), rotation=(radians(64), 0, 0))
        o = bpy.context.object
        o.data.align_x = o.data.align_y = 'CENTER'
        if realtime:
            o.data.resolution_u = 4
            o.data.bevel_resolution = 1
        o.data.body = code
        o.data.extrude = .024
        o.data.bevel_depth = .014
        o.data.shear = .25
        o.data.size = .34
        paint(o, snow)
    else:
        oval((0, -.885, .57), (.135, .045, .089), snow)
        for i in (-1, 1):
            oval((i*.065, -.779, .777), (.05, .042, .075), snow, -i*12)
            oval((i*.176, -.825, .685), (.045, .036, .067), snow, i*25)


def eyes(i, color, y=-.824):
    x = i*.402
    oval((x, y+.015, -.062), (.218, .122, .265), ink)
    oval((x, y-.004, -.071), (.21, .13, .247), snow)
    oval((x-i*.024, y-.111, -.056), (.147, .057, .209), color)
    oval((x-i*.027, y-.147, -.039), (.106, .045, .163), ink)
    oval((x-.069, y-.19, .057), (.052, .018, .066), 'ffffff')
    oval((x+.047, y-.186, -.12), (.023, .019, .027), 'ffffff')



# Players keep the team silhouette. Coat, eyes, stripes and equipment identify
# the same player in the lineup, batting view, on the bases and in the field.
coats = {
    'cats': 'ff9416 ffc878 946656 dd6715 ffe3ba 82889b d69554 86523a ffa934',
    'gorillas': '392330 9d6540 302f51 1e222f 794530 674c74 583640 545b6f 392330',
    'falcons': 'b30736 e24665 a42644 91122b ed5037 75224a c71a14 6d3346 d91128',
    'sharks': '138cce 38b5d3 2456ab 30427e 118dad 4458a6 218496 505b87 1195cc',
    'foxes': 'ec2279 f7719b ab306c c11963 ff7f55 ac489f d94485 a95281 ed2671',
}


# Five reserve fielders followed by nine relief/rotation arms.
for key, colors in {
    'cats': 'c68140 614234 ffd871 778398 ed7543 f5b754 9f704c 9b8a8c fd8c40 674840 ffd9a6 9d5431 b9b4bf eb7f2a',
    'gorillas': '785543 694f61 a77558 373249 62382e 916143 4f4169 3b314e 925536 452c29 65423f 492947 a2653c 182139',
    'falcons': 'd04136 ba1947 a73339 901c49 f44a59 9b2637 c13248 e24338 9c414e 7f133b e4314c d16145 b73a37 ee122a',
    'sharks': '448cb2 3189ce 5a64b4 14869a 28ccd1 435ea2 4098cb 279496 344c95 4ab9d6 23598a 1fa7b9 5299db 27397a',
    'foxes': 'cc3e92 fa8477 c63c5c f79ebe e45397 ce3a71 e28164 aa3a90 e6658d fa7799 c35193 f04188 ff8978 dc2444'
}.items():
    coats[key] += ' ' + colors


def details(slot):
    if slot >= 10:
        # Mix eyewear, piping and face paint. Each combination is also used
        # by the real-time head and the field turntable.
        styles = ((8, 5), (2, 3), (4, 7), (6, 2), (3, 5), (4, 5), (6, 7),
                  (3, 7), (4, 6), (2, 7), (8, 7), (6, 5), (4, 8), (4, 9))
        for style in styles[slot-10]:
            details(style)
        return
    for sign in (-1, 1):
        if slot in (2, 5):
            # Narrow stripes that follow the curvature of the cap.
            angle = radians(sign * (21 if slot == 2 else 36))
            line([(1.04*sin(angle)*cos(t), .025-.934*cos(angle)*cos(t), .29+.79*sin(t))
                  for t in (.03, .3, .6, .9, 1.2, 1.5)], .038, snow if slot == 2 else visor)
        if slot in (3, 4):
            # Eye black wraps around the cheeks.
            line([(sign*.42, -.96, -.285), (sign*.632, -.866, -.282),
                  (sign*.78, -.696, -.238)], .055, ink if slot == 4 else visor)
        if slot in (6, 8):
            # Fitted sports glasses, tinted on the catcher.
            tint = '121732' if slot == 8 else '632121'
            line([(sign*(.399+.331*cos(t*pi/10)), -1.108+.088*cos(t*pi/10),
                   -.027+.223*sin(t*pi/10)) for t in range(21)], .039, tint)
            line([(sign*.672, -1.028, .065), (sign*.901, -.572, .127),
                  (sign*1.01, -.066, .15)], .044, tint)
            if slot == 8:
                oval((sign*.393, -1.103, -.026), (.335, .068, .224), '113761')
                for k in (0, 1):
                    line([(sign*.41+k*.075, -1.18, -.082), (sign*.304+k*.075, -1.18, .11)], .016, '66d7ff')
        if slot in (7, 9):
            # Contrast piping at the side and a gold star on the ace's cap.
            line([(sign*1.047*sin(t), .025-.932*cos(t), .403)
                  for t in (.69, 1, 1.32, 1.6, 1.96, 2.33, 2.8, pi)],
                 .045, 'ffbc27' if slot == 9 else snow)
            if slot == 9:
                for k in range(5):
                    a = k * 2*pi/5
                    tuft((sign*.966, -.073, .664),
                         (sign*.979, -.073+.211*sin(a), .664+.211*cos(a)), .078, 'ffc52f')
    if slot in (6, 8):
        line([(-.088, -1.199, .043), (0, -1.203, .072), (.088, -1.199, .043)], .032, ink)
    if slot == 2:
        for sign in (-1, 1):
            oval((sign*.096, -.044, 1.156), (.129, .091, .102), visor, sign*27)
        oval((0, -.135, 1.148), (.078, .064, .07), snow)


def make_head(team, code, slot):
    oval((0, 0, -.038), (1.008, .897, .804), fur)
    if team in ('cats', 'foxes'):
        cat = team == 'cats'
        white = ivory if cat else snow
        oval((0, -.338, -.228), (.986, .584, .665), white)
        oval((0, -.906, -.496), (.177, .06, .189), '741832')
        oval((0, -.951, -.564), (.135, .035, .086), 'ff5b60')
        for i in (-1, 1):
            tuft((i*.696, .08, .25), (i*1.092, .03, 1.238), .361, fur)
            tuft((i*.843, -.095, .454), (i*1.059, -.048, 1.116), .201, 'ff9991')
            oval((i*.117, -.882, -.319), (.184, .114, .135), white)
            if cat:
                if slot in (1, 2, 5, 7, 11, 14, 17, 19):
                    line([(i*.189, -.92, -.11), (i*.401, -.91, .064), (i*.616, -.819, -.10)], .036, ink)
                else:
                    eyes(i, '904c14', -.849)
                for j in range(2):
                    line([(i*.73, -.739, -.35-j*.112), (i*.979, -.698, -.31-j*.168),
                          (i*1.153, -.665, -.34-j*.196)], .016, '472336')
                oval((i*.144, -.87, .187), (.059, .047, .176), 'd95e0d', i*14)
            else:
                eyes(i, 'b90c63')
                for j in range(2):
                    tuft((i*.70, -.28, -.33-j*.13), (i*1.22, -.36, -.12-j*.34), .263, white)
                line([(i*.20, -.996, .065), (i*.435, -.971, .207), (i*.71, -.834, .20)], .036, ink)
            for j in range(3):
                x = .495+j*.075
                line([(i*x, -.812+j*.032, -.32), (i*(x+.037), -.801+j*.032, -.232)], .02, blush)
        oval((0, -.99, -.223), (.098, .062, .065), '893212' if cat else ink)
    if team == 'gorillas':
        skin = 'edac81'
        for i in (-1, 1):
            oval((i*.969, 0, -.163), (.245, .155, .247), fur)
            oval((i*1.00, -.11, -.166), (.161, .081, .165), skin)
            oval((i*.316, -.643, -.09), (.45, .23, .398), skin)
            eyes(i, '803528')
            line([(i*.113, -.963, .051), (i*.397, -.98, .198), (i*.673, -.821, .132)], .074, fur)
        oval((0, -.749, -.487), (.759, .314, .438), skin)
        oval((0, -.99, -.534), (.465, .109, .253), '4d1621')
        oval((0, -1.067, -.641), (.239, .051, .111), 'fb666c')
        oval((0, -1.063, -.422), (.39, .035, .07), snow)
        oval((0, -1.018, -.218), (.25, .134, .165), 'b26a51')
        for i in (-1, 1):
            oval((i*.089, -1.145, -.216), (.049, .024, .034), '3e1720')
    if team == 'falcons':
        oval((0, -.448, -.386), (.955, .442, .537), snow)
        for i in (-1, 1):
            for j in range(3):
                tuft((i*.71, -.09, .032-j*.24), (i*1.215, .09, .264-j*.363), .218, fur if not j else snow)
            eyes(i, 'dd172d')
            line([(i*.048, -.972, -.018), (i*.4, -1.007, .143), (i*.799, -.793, .185)], .098, fur)
        oval((0, -.896, -.521), (.285, .273, .242), 'ff9314')
        oval((0, -1.015, -.436), (.278, .267, .175), '6f2024')
        oval((0, -1.019, -.288), (.39, .388, .175), 'ffbd0d')
        tuft((0, -1.236, -.26), (0, -1.393, -.531), .154, 'ffb411')
    if team == 'sharks':
        oval((0, -.276, -.366), (1.018, .826, .539), snow)
        oval((0, -.856, -.494), (.735, .296, .303), '471637')
        oval((0, -1.07, -.625), (.354, .088, .115), 'fa5473')
        for i in range(-3, 4):
            tuft((i*.159, -1.127+.013*i*i, -.324), (i*.16, -1.141+.013*i*i, -.48), .075, snow)
        for i in (-1, 1):
            eyes(i, '00b6d6', -.811)
            for j in range(3):
                line([(i*(1-j*.04), -.19-j*.114, -.259), (i*(.987-j*.04), -.181-j*.114, -.438)], .019, '0b365e')
        oval((0, -.812, -.212), (.825, .443, .179), fur)
        tuft((0, .606, .473), (0, .959, 1.244), .266, fur)
    hat(code)
    details(slot)


def gear(team, code):
    # Body and equipment use the same lighting as the head. Each piece can
    # follow the 3D joints independently, including the gripping hands.
    white = 'fff4dc' if team == 'cats' else 'f4f7ff'
    oval((0, 0, -.45), (.99, .845, .624), white)
    oval((0, 0, .205), (1, .875, .978), white)
    for z, col, thickness in ((-.568, cap, .129), (-.409, visor, .043), (.933, cap, .066)):
        radius = .995 if z < 0 else .705
        line([(radius*sin(t*pi/16), -.84*radius*cos(t*pi/16), z)
              for t in range(33)], thickness, col)
    oval((0, -.939, -.572), (.27, .051, .142), 'e5ae62')
    oval((0, -.981, -.572), (.197, .035, .086), '302537')
    for sign in (-1, 1):
        line([(sign*.074, -.641, .879), (sign*.054, -.849, .44), (sign*.054, -.881, .10),
              (sign*.054, -.782, -.308)], .02, cap)
        line([(sign*.75, 0, .80), (sign*1.01, 0, .185), (sign*.904, 0, -.238),
              (sign*.999, 0, -.462), (sign*.952, 0, -.715)], .05, visor)
    for z in (.563, .278, .02, -.25):
        oval((0, -.875*sqrt(1-((z-.205)/.98)**2), z), (.046, .046, .046), 'e4d1af')
    bpy.ops.object.text_add(location=(.384, -.857, .263), rotation=(pi/2, 0, .445))
    logo = bpy.context.object
    logo.data.align_x = logo.data.align_y = 'CENTER'
    if realtime:
        logo.data.resolution_u = 4
        logo.data.bevel_resolution = 1
    logo.data.body = code or 'C'
    logo.data.size = .413
    logo.data.shear = .20
    logo.data.extrude = .02
    logo.data.bevel_depth = .014
    paint(logo, cap)


def equipment():
    leather = 'a25626'
    dark = '542616'
    for i in range(4):
        oval((i*.374-.351, .01, .457-abs(i-1)*.16), (.283, .361, .816), leather, 15-i*8)
    oval((-.542, -.081, .07), (.419, .458, .895), leather, -37)
    oval((.02, -.14, -.351), (1.034, .427, .798), leather)
    oval((.05, -.459, -.114), (.674, .144, .591), dark)
    oval((0, -.545, -.289), (.504, .109, .375), '773714')
    for i in range(11):
        a = i*.27
        line([(.965*cos(a), -.414, 1.08*sin(a)), (.876*cos(a), -.50, .903*sin(a))], .047, dark)
    line([(-.87, -.499, -.635), (0, -.63, -.872), (.852, -.43, -.68)], .08, dark)
    line([(-.87, -.53, -.611), (0, -.724, -.827), (.852, -.49, -.659)], .027, 'ffc469')


def shoe():
    oval((0, 0, -.279), (1.185, .74, .369), snow)
    oval((0, 0, -.069), (1.17, .744, .499), cap)
    oval((-.413, 0, .225), (.718, .671, .527), cap)
    oval((-.47, 0, .619), (.563, .537, .141), visor)
    line([(-.865, -.613, .211), (-.497, -.753, -.076), (.663, -.605, .091)], .082, visor)
    for x in (-.09, .11, .31):
        line([(x, -.512, .344-x*.11), (x, 0, .553-x*.175), (x, .512, .344-x*.11)], .044, snow)


def render(name, folder, slot=1, kit=False):
    global fur, cap, visor
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials.clear()
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 14
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = False
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = 336
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'Standard'
    scene.world = bpy.data.worlds.new('Daylight')
    scene.world.color = (.47, .53, .68)
    fur, cap, visor, code = clubs[name]
    fur = coats[name].split()[slot-1]
    if slot > 1:
        scene.render.resolution_x = scene.render.resolution_y = 272
    if slot >= 10:
        scene.render.resolution_x = scene.render.resolution_y = 200
        scene.cycles.samples = 7
    if kit:
        gear(name, code)
    else:
        make_head(name, code, slot)
    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 3
    lights = []
    for pos, power, size, color in [
        ((-3, -4, 5), 560, 3, (1, .87, .68)),
        ((3, -3, 1.5), 195, 4, (.64, .78, 1)),
        ((2, 3, 4), 960, 2.5, (.99, .85, .68)),
        ((-2, 3, .5), 445, 2, (.52, .79, 1)),
    ]:
        bpy.ops.object.light_add(type='AREA')
        lamp = bpy.context.object
        lamp.data.energy, lamp.data.size, lamp.data.color = power, size, color
        lights.append((lamp, pos))
    images = []
    for i, yaw in enumerate((0, 22, 42, 55, 68, 84, 112, 144, 180)):
        if kit and i in (7, 8):
            for obj in list(scene.objects):
                if obj.type not in {'LIGHT', 'CAMERA'}:
                    bpy.data.objects.remove(obj, do_unlink=True)
            if i == 7:
                equipment()
            else:
                shoe()
        a = radians((0, 30, 60, 90, 120, 150, 180, 0, 0)[i] if kit else yaw)
        for obj, (x, y, z) in [(camera, (0, -10, 1.37)), *lights]:
            obj.location = (x*cos(a)+y*sin(a), -x*sin(a)+y*cos(a), z)
            obj.rotation_euler = (Vector((0, 0, .10))-obj.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str(folder / f'{name}-{i}.png')
        bpy.ops.render.render(write_still=True)
        images.append(scene.render.filepath)
    suffix = 'kit' if kit else 'views'
    if slot > 1:
        suffix = f'{slot}-views'
    subprocess.run(['montage', *images, '-background', 'none', '-tile', '3x3', '-geometry',
                    '+0+0', '-quality', '93', f'assets/league/{name}-{suffix}.webp'], check=True)


if __name__ == '__main__':
    keys = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else clubs
    with TemporaryDirectory(dir=Path.cwd()) as tmp:
        for key in keys:
            render(key, Path(tmp), kit=True)
            for slot in range(1, 24):
                render(key, Path(tmp), slot)
