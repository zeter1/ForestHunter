"""Blender --background --factory-startup --python-exit-code 1 --python scripts/build-understory.py
Generate the editable woodland specimens and the compact runtime meshes together.
Back up any manual edits and add -- --replace to rebuild existing files.
Local Blender axes X, Y, Z become game axes X, Z, -Y. Dimensions are metres.
"""
import base64
import json
import math
import random
import struct
import sys
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
BLEND = ROOT / "art-source/understory.blend"
JS = ROOT / "src/assets/understory.js"
if not bpy.app.background:
    raise RuntimeError("Run as a separate background job with --factory-startup")
if (BLEND.exists() or JS.exists()) and "--replace" not in sys.argv:
    raise FileExistsError("Back up the existing art, then pass -- --replace to regenerate")
rng = random.Random(84179)
rnd = rng.uniform
tau = math.tau
up = Vector((0, 0, 1))
zero = Vector((0, 0, 0))
packed = {}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0


def horizontal(a):
    return Vector((math.cos(a), math.sin(a), 0))


def tint(hex_color, v=1):
    return tuple(min(255, round(((hex_color >> k) & 255)*v)) for k in (16, 8, 0))


def vert(pos, col):
    points.append(tuple(pos))
    colors.append(col)
    return len(points)-1


def tube(a, b, r, end, bark, sides=4, lid=False):
    axis = (b-a).normalized()
    x = axis.orthogonal().normalized()
    y = axis.cross(x)
    k = len(points)
    for i in range(sides):
        t = i*tau/sides
        d = x*math.cos(t) + y*math.sin(t)
        shade = rnd(.78, 1.12)
        vert(a+d*r, tint(bark, shade*.81))
        vert(b+d*end, tint(bark, shade))
    for i in range(sides):
        q, s = k+2*i, k+2*((i+1) % sides)
        faces.extend([(q, s, q+1), (s, s+1, q+1)])
    if lid:
        for i in range(1, sides-1):
            faces.append((k+1, k+1+2*i, k+3+2*i))


def leaf(a, b, width, col, brightness, lobe=False):
    d = b-a
    cross = d.cross(up).normalized()*width
    cross.z = width*rnd(-.55, .55)
    k = vert(a, tint(col, brightness*.57))
    for t, w in ((.42, 1), (.79, .76)) if lobe else ((.54, 1),):
        vert(a+d*t+cross*w, tint(col, brightness*.89))
        vert(a+d*t+up*(.34*width), tint(col, brightness*1.12))
        vert(a+d*t-cross*w, tint(col, brightness*.98))
    faces.extend([(k, k+1, k+2), (k, k+2, k+3)])
    if lobe:
        faces.extend([(k+1,k+4,k+2),(k+4,k+5,k+2),(k+2,k+5,k+3),(k+5,k+6,k+3)])
        k += 3
    vert(b, tint(col, brightness*1.17))
    faces.extend([(k+1,k+4,k+2),(k+2,k+4,k+3)])


def bulb(point, r, h, color, sides=5):
    k = vert(point-up*h, tint(color, .65))
    for i in range(sides):
        vert(point+horizontal(i*tau/sides)*r, tint(color, rnd(.82,1.08)))
    top = vert(point+up*h, tint(color, 1.4))
    for i in range(sides):
        q, s = k+1+i, k+1+(i+1)%sides
        faces.extend([(k,s,q),(q,s,top)])


def berry(red):
    for j in range(7 if red else 9):
        a = j*2.399+rnd(-.22,.22)
        h = rnd(.28,.48) if red else rnd(.42,.85)
        d = horizontal(a)
        last = d*rnd(.03,.12)-up*.018
        for n in range(1,5):
            f = n/4
            pt = d*(.08+f*(.36 if red else .5))+up*(f*h)+horizontal(rnd(0,tau))*.037
            tube(last,pt,.013-.0019*n,.011-.002*n,0x684d34,3)
            last = pt
            if n==1 and j%2:
                continue
            angle = a+(-1 if n%2 else 1)*rnd(.65,1.42)
            branch = pt+horizontal(angle)*rnd(.09,.17)+up*rnd(.035,.16)
            tube(pt,branch,.005,.002,0x76563b,3)
            for i in range(4):
                t = (i+1)/4
                base = pt.lerp(branch,t)
                size = rnd(.072,.124)*(.78 if red else 1)
                direction = horizontal(angle+(-1 if i%2 else 1)*rnd(.45,1.27))
                col = rng.choice([0x637b34,0x78872e,0x495f21,0x9ca447] if not red else [0x536b32,0x617b31,0x3e642d])
                leaf(base,base+direction*size+up*rnd(-.036,.058),size*.35,col,.68+.085*n,True)
            if rng.random()<.66:
                for k in range(3):
                    center = branch+horizontal(k*2.08)*.021-up*rnd(.01,.048)
                    bulb(center,.017,.018,0xa73827 if red else 0x37436c)


def pine(juniper):
    h = .85 if juniper else 1.48
    tube(zero,up*h,.032,.006,0x5c4232,5)
    for i in range(30 if juniper else 37):
        f = i/38
        a = i*2.39996+rnd(-.19,.19)
        d = horizontal(a)
        start = up*(.055+f*h*.91)
        reach = (.31 if juniper else .43)*(1-f*.76)*rnd(.78,1.22)
        end = start+d*reach+up*(.18 if juniper else rnd(-.055,.065))
        tube(start,end,.008,.003,0x594531,3)
        for k in range(8):
            base = start.lerp(end,(k+1)/8)
            tip = base+horizontal(a+(.82 if k%2 else -.82))*reach*.48+up*rnd(.05,.17)
            col = rng.choice([0x436045,0x536e4f,0x425f36] if juniper else [0x3e5a29,0x556e32,0x66823c])
            leaf(base,tip,.037,col,.76+f*.42)


def fern(full):
    for i in range(7 if full else 5):
        a = i*2.39996
        d = horizontal(a)
        side = horizontal(a+math.pi/2)
        h, radius = rnd(.18,.39), rnd(.28,.54)
        def point(t):
            return d*radius*t+up*h*(3.25*t-2.6*t*t)
        n = 9 if full else 6
        for j in range(n):
            t = (j+1)/n
            prev, pt = point(j/n), point(t)
            q = vert(prev-side*.005,tint(0x526324))
            vert(prev+side*.005,tint(0x657724))
            vert(pt+side*.004,tint(0x8c9b32))
            vert(pt-side*.004,tint(0x75902e))
            faces.extend([(q,q+1,q+2),(q,q+2,q+3)])
            if j==0:
                continue
            for sign in (-1,1):
                l = (.036+.086*math.sin(math.pi*t))*(.64 if t==1 else 1)
                end = pt+side*(l*sign)+d*.069-up*(l*.22)
                leaf(pt,end,l*(.28 if full else .36),0x88a23c,rnd(.85,1.07)*(.74+.32*t))


def stone():
    # Irregular grey boulder with lichen and a raised edge of moss.
    n=13
    for j,(r,h) in enumerate(((.86,-.14),(1,.11),(.93,.27),(.62,.42),(.18,.48))):
        for i in range(n):
            d=horizontal(i*tau/n+.035*j)*rnd(.88,1.07)*r
            v=Vector((d.x*.59,d.y*.46,h+rnd(-.042,.042)+d.x*.08))
            c=0x6f6f62 if j<3 and (j!=2 or i%3==0) else rng.choice([0x526126,0x717e33,0x69762e])
            k=vert(v,tint(c,rnd(.72,1.22)*min(1,.43+.25*j)))
            if j:
                b=k+1 if i<n-1 else k+1-n
                faces.extend([(k-n,b-n,k),(k,b-n,b)])
    for i in range(1,n-1):
        faces.append((n*4,n*4+i,n*4+i+1))


def log(stump):
    a=zero-up*.09 if stump else Vector((-.72,0,.098))
    b=up*.34 if stump else Vector((.72,.14,.12))
    axis=(b-a).normalized()
    r=.235 if stump else .102
    tube(a,b,r*1.19,r,0x544131,13,True)
    tube(b,b+axis*.006,r*.88,r*.86,0xb58d5b,12,True)
    tube(b+axis*.006,b+axis*.009,r*.55,r*.54,0x886141,12,True)
    for i in range(8):
        d=horizontal(i*tau/8)
        if stump:
            tube(b*.66+d*.16,d*.48,.075,.026,0x443825,5)
        else:
            t=a.lerp(b,(i+1)/10)
            tube(t,t+up*rnd(.13,.25)+d*.15,.029,.008,0x524335,4)
        bulb((b if stump else a.lerp(b,.1+i*.11)+up*.109)+d*(.235 if stump else .05),.067,.038,0x505e23)


def litter():
    for i in range(3):
        q=horizontal(i*2.4)*rnd(.035,.16)
        tip=q+up*rnd(.065,.13)
        tube(q,tip,.014,.009,0xc3ac85,5)
        bulb(tip,.046,.026,0xac5528,9)
    for i in range(4):
        q=horizontal(i*1.71)*rnd(.2,.34)
        for j in range(5):
            bulb(q+up*.02+horizontal(i)*(.013*j),.023-.002*j,.021-.001*j,0x6a462a,5)


mat=bpy.data.materials.new('Foliage • vertex tints')
mat.use_nodes=True
nodes=mat.node_tree.nodes
rgb=nodes.new('ShaderNodeVertexColor')
rgb.layer_name='Tint'
mat.node_tree.links.new(rgb.outputs['Color'],nodes.get('Principled BSDF').inputs['Base Color'])
for j,(name,model) in enumerate((
        ('bilberry',lambda:berry(False)),('lingonberry',lambda:berry(True)),('juniper',lambda:pine(True)),
        ('spruce',lambda:pine(False)),('fern',lambda:fern(False)),('fernFine',lambda:fern(True)),
        ('mossRock',stone),('stump',lambda:log(True)),('snag',lambda:log(False)),('cones',litter))):
    points,faces,colors=[],[],[]
    model()
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(points,[],faces)
    mesh.update()
    assert not mesh.validate() and len(points)<65536
    paint=mesh.color_attributes.new(name='Tint',type='BYTE_COLOR',domain='POINT')
    for v,c in zip(paint.data,colors):
        v.color_srgb=(*(n/255 for n in c),1)
    mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh)
    obj.location=(j%4*2,j//4*2,0)
    bpy.context.collection.objects.link(obj)
    data=b''.join(struct.pack('<hhhBBB',round(x*10000),round(z*10000),round(-y*10000),*c)
                  for (x,y,z),c in zip(points,colors))
    data+=b''.join(struct.pack('<HHH',*f) for f in faces)
    packed[name]=(len(points),base64.b64encode(data).decode())
    print(name,len(points),len(faces))
BLEND.parent.mkdir(exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND),compress=True)
JS.write_text('// Generated by scripts/build-understory.py. XYZ in 0.1 mm, sRGB, u16 indices.\nForestHunter.assets.understory='+
              json.dumps(packed,separators=(',',':'))+';\n',encoding='utf-8')

