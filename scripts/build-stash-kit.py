"""Original canvas knapsack and leather game bag, in metres.
Blender -b --factory-startup --python-exit-code 1 -P scripts/build-stash-kit.py
Use -- --out qa-output/<new directory> for a staged export.
"""
import base64
import json
from math import cos, sin, pi, copysign
from pathlib import Path
import struct
import sys
import tempfile

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'src/assets'
if '--out' in sys.argv:
    OUT = (ROOT / sys.argv[sys.argv.index('--out') + 1]).resolve()
    if not OUT.is_relative_to((ROOT / 'qa-output').resolve()):
        raise ValueError('Expected a staging path in qa-output')
    OUT.mkdir(exist_ok=False)
target = OUT / 'stash-kit.js'
if target.exists():
    raise FileExistsError(target)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.view_settings.view_transform = 'Standard'
image = bpy.data.images.load(str(ROOT / 'art-source/stash-materials.png'))
image.pack()
material = bpy.data.materials.new('Warden field kit')
if not material.node_tree:
    material.use_nodes = True
nodes = material.node_tree.nodes
sampler = nodes.new('ShaderNodeTexImage')
sampler.image = image
material.node_tree.links.new(sampler.outputs['Color'], nodes.get('Principled BSDF').inputs['Base Color'])
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.quality = 86
with tempfile.TemporaryDirectory(dir=OUT) as folder:
    webp = Path(folder) / 'kit.webp'
    image.save_render(str(webp), scene=scene)
    encoded = base64.b64encode(webp.read_bytes()).decode('ascii')

CLOTH, HIDE, STEEL, BRASS = range(4)
parts = {}


def signpow(t, power):
    return copysign(abs(t) ** power, t)


class Part:
    def __init__(self):
        self.points, self.faces, self.props = [], [], []

    def sweep(self, rings, tile, tone=1., closed=True):
        # Give each section its share of fabric by physical length.
        count = len(rings[0])
        lengths = [0.]
        for i in range(1,count):
            lengths.append(lengths[-1]+sum((r[i]-r[i-1]).length for r in rings))
        for i, ring in enumerate(rings):
            for j, point in enumerate(ring):
                self.points.append((point[0], -point[2], point[1]))
                u, v = lengths[j] / lengths[-1], i / (len(rings)-1)
                light = tone * (.74 + .26 * min(1., v * 3)) * (.96 + .04 * cos(j * 2.4))
                self.props.append(((tile % 2 + .038 + u * .924) / 2,
                                   (1 - tile // 2 + .038 + v * .924) / 2, light))
                if i and j:
                    n = len(self.points)-1
                    face = (n-count-1, n-count, n, n-1)
                    self.faces.append(face)
        if closed:
            # Caps need their own planar UV island and a hard normal at the rim.
            for ring,flip in [(rings[0],True),(rings[-1],False)]:
                center = sum(ring[:-1],Vector()) / (count-1)
                extent = [max(abs(q[i]-center[i]) for q in ring) for i in range(3)]
                a,b = sorted(range(3),key=lambda j:-extent[j])[:2]
                cap = []
                for q in ring[:-1]:
                    cap.append(len(self.points))
                    self.points.append((q.x,-q.z,q.y))
                    self.props.append(((tile%2+.5+.45*(q[a]-center[a])/extent[a])/2,
                                       (1-tile//2+.5+.45*(q[b]-center[b])/extent[b])/2,tone*(.45 if flip else 1.)))
                self.faces.append(tuple(reversed(cap)) if flip else tuple(cap))

    def loft(self, center, profile, tile, tone=1, power=.46, wrinkles=0, axis='y', count=28):
        rings = []
        for i, (height, w, d) in enumerate(profile):
            ring = []
            for j in range(count+1):
                a = 2*pi*j/count
                drape = sin(pi*i/(len(profile)-1)) * wrinkles
                dip = drape*(.63*cos(a*7+height*23) + .37*sin(a*11-height*12))
                x = (w+dip)*signpow(sin(a),power)
                z = (d+dip)*signpow(cos(a),power)
                y = height + drape*sin(a*4+height*7)
                pt = (y,-x,z) if axis=='x' else (x,-z,y) if axis=='z' else (x,y,z)
                ring.append(Vector(center)+Vector(pt))
            rings.append(ring)
        self.sweep(rings, tile, tone)

    def strap(self, path, width, thick, tile, tone=1):
        rings = []
        for i, point in enumerate(path):
            tangent = (Vector(path[min(len(path)-1, i+1)])-Vector(path[max(0, i-1)])).normalized()
            side = Vector((1,0,0))
            normal = side.cross(tangent).normalized()
            rings.append([Vector(point)+side*(x*width)+normal*(z*thick)
                          for x,z in [(0,1),(.48,1),(.5,0),(.48,-1),(-.48,-1),(-.5,0),(-.48,1),(0,1)]])
        self.sweep(rings, tile, tone)

    def pipe(self, path, radius, tile, tone=1, axis=(0,0,1)):
        rings = []
        for i, point in enumerate(path):
            tangent = (Vector(path[min(len(path)-1,i+1)]) - Vector(path[max(i-1,0)])).normalized()
            side = tangent.cross(Vector(axis)).normalized()
            rings.append([Vector(point)+radius*(cos(a*pi/3)*Vector(axis)+sin(a*pi/3)*side) for a in range(7)])
        self.sweep(rings, tile, tone, False)

    def clasp(self, x, y, z, width=.042):
        w = width
        self.pipe([(x+u*w,y+v*.035,z) for u,v in
                   [(0,1),(1,1),(1.2,.7),(1.2,-.7),(1,-1),(-1,-1),(-1.2,-.7),(-1.2,.7),(-1,1),(0,1)]],.006,BRASS,1.4)
        self.pipe([(x,y+.035,z),(x,y-.012,z+.003)],.005,BRASS,1.45)
        for offset in (-.069,.068):
            self.loft((x,y+offset,z-.014),[(0,.012,.012),(.007,.009,.009),(.01,.004,.004)],BRASS,1.3,1,axis='z',count=10)

    def export(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        if mesh.validate():
            raise ValueError('Invalid geometry '+name)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)
        mesh.materials.append(material)
        uv = mesh.uv_layers.new(name='Atlas')
        for loop in mesh.loops:
            uv.data[loop.index].uv = self.props[loop.vertex_index][:2]
        for poly in mesh.polygons:
            poly.use_smooth = len(poly.vertices) == 4
        mesh.calc_loop_triangles()
        # Short-range ambient occlusion catches seams under the buckles,
        # between pockets and inside the open bag without a real-time shadow map.
        tree = BVHTree.FromPolygons(self.points,self.faces)
        directions = []
        for i in range(32):
            y = (i+.5)/16-1
            radius = (1-y*y)**.5
            directions.append(Vector((radius*cos(i*2.4),radius*sin(i*2.4),y)))
        data = bytearray()
        for v,(u,t,gain) in zip(mesh.vertices,self.props):
            rays = [d for d in directions if v.normal.dot(d)>.1]
            origin = v.co + .002*v.normal
            hits = sum(tree.ray_cast(origin,d,.15)[0] is not None for d in rays)
            gain *= 1-.84*hits/max(1,len(rays))
            if t>.5:
                gain *= .58 if u<.5 else .7
            x,z,y = v.co
            nx,nz,ny = v.normal
            data.extend(struct.pack('<hhhbbbHHB', round(x*10000),round(y*10000),round(-z*10000),
                                    round(nx*127),round(ny*127),round(-nz*127),round(u*65535),round(t*65535),round(gain*95)))
        triangles = 0
        for face in mesh.loop_triangles:
            # Cap triangulation can yield collinear points after 0.1 mm quantization.
            a,b,c = [struct.unpack_from('<hhh',data,i*14) for i in face.vertices]
            ab = [b[i]-a[i] for i in range(3)]
            ac = [c[i]-a[i] for i in range(3)]
            if all(ab[i]*ac[i-1] == ab[i-1]*ac[i] for i in range(3)):
                continue
            data.extend(struct.pack('<HHH',*face.vertices))
            triangles += 1
        parts[name] = [len(mesh.vertices),base64.b64encode(data).decode('ascii')]
        print(name,len(mesh.vertices),'vertices',triangles,'triangles')

for name,w,h,d in [('pack',.56,.65,.38), ('snare',.87,.39,.45)]:
    pack = name=='pack'
    shell, flap = Part(), Part()
    skin = CLOTH if pack else HIDE
    x,z = w/2,d/2
    shell.loft((0,0,0), [(0,x*.78,z*.71),(.034,x*.96,z*.94),(.08,x,z),(.32*h,x*1.03,z*1.02),
                (.51*h,x*.98,z),(.65*h,x*1.01,z*.98),(.82*h,x*.96,z),(.94*h,x*.93,z*.92),
                (h,x*.85,z*.84),(h+.012,x*.79,z*.77),(h*.72,x*.73,z*.63)],skin,1.36,.53,.019,count=40)
    shell.loft((0,0,0),[(0,x*.81,z*.72),(.025,x*.97,z*.95),(.063,x*1.02,z*1.014),(.074,x*1.03,z*1.024)],
               HIDE,.78,.51,.004)
    # Front pouch, rolled leather binding and hand-stitched welt.
    shell.loft((0,0,z*.95),[(.066,x*.61,.045),(.09,x*.78,.093),(.31*h,x*.8,.105),
               (.53*h,x*.79,.101),(.59*h,x*.75,.083)],skin,1.42,.41,.01)
    shell.pipe([(i*x*.07,.57*h+.008*cos(i*.25),z+.083-.026*(i/10)**6) for i in range(-10,11)],
               .008,HIDE,.7)
    shell.pipe([(i*x*.07,.54*h+.008*cos(i*.25),z+.087-.021*(i/10)**6) for i in range(-10,11)],
               .0025,BRASS,1.32)
    for j in [-1,1]:
        a = j*w*.293
        shell.strap([(a,.052,-z*.72),(a,.12,-z*1.36),(a,.64*h,-z*1.43),(a,.92*h,-z*.98)],
                    .072,.015,HIDE,.74)
        shell.loft((j*x,0,0),[(.05,.076,.085),(.11,.119,.132),(h*.43,.117,.128),
                   (h*.62,.11,.121),(h*.69,.086,.092)],skin,1.21,.65,.009,count=20)
        shell.loft((j*x,0,0),[(h*.54,.117,.136),(h*.57,.121,.137),(h*.68,.108,.122),(h*.72,.087,.094)],
                   HIDE,.98,.58,.004,count=20)
        shell.strap([(a,.04,z*.74),(a,.091,z+.09),(a,h*.51,z+.11),(a,h*.74,z+.071),(a,h*.97,z*.86)],
                    .063,.008,HIDE,.82)
        shell.clasp(a,h*.59,z+.12,.035)
        # Caps use the local coordinates of a hinge on the back of the bag.
        flap.strap([(a,-.25*h,d+.093),(a,.022,d+.076),(a,.125,d*.87),(a,.138,d*.46),(a,.11,.027),(a,0,0)],
                   .056,.009,HIDE,.87)
    flap.loft((0,0,z),[(-.052,x*.91,z*1.024),(-.035,x*1.028,z*1.09),
              (.033,x*1.039,z*1.09),(.092,x*.967,z*1.017),(.119,x*.86,z*.85)],skin,1.58,.51,.009,count=36)
    flap.loft((0,0,d+.019),[(-.127,x*.71,.024),(-.113,x*.91,.03),
              (-.045,x*.96,.045),(.036,x*.95,.031),(.068,x*.87,.019)],skin,1.41,.4,.007,count=32)
    flap.pipe([(i*x*.074,-.105+.022*(i/12)**4,d+.053-.012*(i/12)**8) for i in range(-12,13)],
              .006,HIDE,.72)
    if pack:
        # Rolled blanket cinched at two points. The end face follows a spiral.
        roll = [(u,.114-.013*cos(u*21)**10,.119-.013*cos(u*21)**10) for u in [(i-9)*.041 for i in range(19)]]
        flap.loft((0,.198,.114),roll,CLOTH,1.24,1,.005,'x',22)
        for j in [-1,1]:
            end = j*.373
            flap.pipe([(end,.198+cos(i*.38)*(.014+i*.0022),.114+sin(i*.38)*(.014+i*.0022)) for i in range(47)],
                      .006,HIDE,1.04,(1,0,0))
            flap.loft((j*.164,.198,.114),[(-.031,.118,.121),(-.027,.12,.124),(.027,.12,.124),(.031,.118,.121)],
                      HIDE,.69,1,axis='x',count=22)
            flap.clasp(j*.164,.204,.238,.03)
        # Enamel flask in a dark leather sling.
        shell.loft((-.364,0,.026),[(.145,.073,.087),(.287,.072,.089),(.36,.083,.101),
                   (.452,.075,.096),(.49,.062,.074),(.51,.031,.034),(.54,.031,.034)],STEEL,1.24,.79,count=20)
        shell.loft((-.364,0,.026),[(.532,.038,.038),(.565,.039,.039),(.57,.03,.03)],BRASS,1.1,1,count=16)
        shell.loft((-.364,0,.026),[(.26,.084,.105),(.30,.086,.107),(.34,.091,.108)],HIDE,.68,.78,count=20)
    else:
        # Cartridge loops and a coiled snare wire.
        for i in range(-3,4):
            shell.loft((i*.052,0,z+.125),[(.063,.022,.022),(.185,.022,.022)],HIDE,1.46,1,count=12)
            shell.loft((i*.052,0,z+.125),[(.175,.023,.023),(.21,.024,.024),(.215,.018,.018)],
                       BRASS,1.44,1,count=12)
        shell.strap([(0,.093,z+.149),(0,.148,z+.154)],.391,.006,HIDE,.87)
        shell.pipe([(-x-.114+.016*cos(i*.63),.223+.17*sin(i*.27),.02+.149*cos(i*.27)) for i in range(103)],
                   .009,BRASS,1.07,(1,0,0))
        flap.pipe([(i*.035,.14+.102*(1-(i/5)**4),z) for i in range(-5,6)],.034,HIDE,.85)
    shell.export(name)
    flap.export(name+'-lid')

data = {'parts':parts,'webp':'data:image/webp;base64,'+encoded}
with target.open('x',encoding='utf-8') as file:
    file.write('// Generated by scripts/build-stash-kit.py\nForestHunter.assets.stashKit=')
    json.dump(data,file,separators=(',',':'))
    file.write(';\n')
print('Field kit bytes', target.stat().st_size)
