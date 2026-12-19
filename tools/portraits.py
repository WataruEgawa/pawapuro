"""Render individual broadcast portraits with the same models as the field.
Run from the project root with blender -b -t 4 -P tools/portraits.py.
Optionally pass one or more team names after --.
"""
from contextlib import contextmanager
from math import sin, cos, pi
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import sys

import bpy
from mathutils import Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
import mascots as m


@contextmanager
def group(location, scale=1, angles=(0, 0, 0)):
    collection = bpy.context.collection
    parent = bpy.data.objects.new('Pose', None)
    collection.objects.link(parent)
    existing = set(collection.objects)
    yield
    for child in set(collection.objects) - existing:
        if not child.parent:
            child.parent = parent
    parent.location = location
    parent.rotation_euler = angles
    parent.scale = (scale,) * 3


def bat_part(start, end, r1, r2, color):
    bpy.ops.mesh.primitive_cone_add(vertices=16 if m.realtime else 64, radius1=r1, radius2=r2,
                                  depth=end-start, location=(0, 0, (start+end)/2))
    obj = bpy.context.object
    m.paint(obj, color)
    bevel = obj.modifiers.new('Lacquer', 'BEVEL')
    bevel.width = min(.012, (end-start)/3)
    bevel.segments = 1 if m.realtime else 3


def grip(away):
    m.oval((0, .026, 0), (.262, .229, .196), m.snow)
    m.oval((.08, .043, -.01), (.234, .162, .181), m.visor if away else m.cap)
    for n in range(4):
        m.oval((-.048, -.127, -.155+n*.098), (.179, .121, .067), m.snow, -5)
    m.oval((.134, -.194, .013), (.115, .077, .167), m.snow, -27)
    m.oval((.134, -.263, .0), (.061, .014, .092), m.visor, -27)


def at_bat(slot):
    with group((-.735, -.865, -1.016), angles=(.03, -.28 - (slot % 4)*.012, .02)):
        bat_part(-.53, .69, .067, .074, '1e1831')
        bat_part(-.54, -.465, .111, .111, 'c38942')
        bat_part(.65, 1.48, .074, .15, 'df985a')
        bat_part(1.46, 2.34, .15, .17, 'fcca7a')
        m.oval((0, 0, 2.34), (.17, .17, .09), 'efb964')
        for pos, length, col in ((1.52, .345, m.cap), (1.9, .055, m.visor), (2.02, .028, m.cap)):
            bat_part(pos, pos+length, .156, .163, col)
        for k in (-1, 1):
            with group((0, 0, k*.215), angles=(0, 0, k*.22)):
                grip(k == -1)
    m.oval((-.673, -.352, -1.078), (.277, .388, .257), m.cap, -38)
    m.oval((.33, -.416, -1.32), (.347, .232, .237), m.cap, 10)
    m.oval((-.004, -.723, -1.343), (.462, .245, .209), m.cap, -11)
    m.oval((-.282, -.79, -1.30), (.121, .242, .211), m.visor, -11)


def pitch():
    with group((.878, -.797, -1.032), .559, (.11, .35, -.29)):
        m.equipment()
    m.oval((.47, -.42, -1.215), (.47, .285, .295), m.cap)
    m.oval((-.704, -.35, -.914), (.273, .382, .461), m.cap, 29)
    m.oval((-1.047, -.623, -.686), (.238, .166, .258), m.fur, -23)
    with group((-1.147, -.855, -.364), .338, (.22, -.38, -.064)):
        m.oval((0, 0, 0), (1, 1, 1), m.snow)
        for k in (-1, 1):
            def seam(t, delta=0):
                a = k*(.404+.47*sin(t)**2) + delta
                return (sin(a), -cos(a)*cos(t), cos(a)*sin(t))
            m.line([seam(i*pi/24) for i in range(49)], .018, 'ab231d')
            for i in range(50):
                t = i*pi/25
                m.line([seam(t-.03, -.069), seam(t+.027), seam(t-.03, .069)], .028, 'da141a')
        for i in range(3):
            m.oval((-.91+.25*i, -.304, -.386-.175*i), (.199, .357, .222), m.fur, 36)


def render(name, slot, path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m.materials.clear()
    _, m.cap, m.visor, code = m.clubs[name]
    m.fur = m.coats[name].split()[slot-1]
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = False
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.world = bpy.data.worlds.new('Sky')
    scene.world.color = (.42, .51, .72)
    with group((0, 0, .045), angles=(.074, -.105+(slot % 3)*.071, .25+(slot % 4)*.054)):
        m.make_head(name, code, slot)
    with group((.061, .054, -1.265), .634, (.015, .108, -.21)):
        m.gear(name, code)
    if slot == 9:
        pitch()
    else:
        at_bat(slot)
    bpy.ops.object.camera_add(location=(-.16, -10.4, .316))
    camera = scene.camera = bpy.context.object
    camera.data.lens = 108
    camera.rotation_euler = (Vector((-.155, 0, -.248))-camera.location).to_track_quat('-Z', 'Y').to_euler()
    for pos, power, size, color in [
        ((2, -4, 3), 840, 2.9, (1, .87, .72)),
        ((-3, -2, .3), 143, 3, (.62, .74, 1)),
        ((-.5, 2, 4), 1400, 2.1, (1, .88, .76)),
        ((-3, 2, 1), 1350, 1.9, (.49, .73, 1)),
        ((3, 1, -.7), 910, 1.5, (1, .56, .26)),
    ]:
        bpy.ops.object.light_add(type='AREA', location=pos)
        lamp = bpy.context.object
        lamp.data.energy, lamp.data.size, lamp.data.color = power, size, color
        lamp.rotation_euler = (-lamp.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    subprocess.run(['convert', str(path), '-quality', '92',
                    f'assets/league/{name}-{slot}-portrait.webp'], check=True)


if __name__ == '__main__':
    keys = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else m.clubs
    with TemporaryDirectory() as tmp:
        for club in keys:
            for index in (1, 9, 4, 2, 3, 5, 6, 7, 8):
                render(club, index, Path(tmp)/'player.png')
