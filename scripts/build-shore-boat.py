"""Blender -b --factory-startup --python-exit-code 1 --python scripts/build-shore-boat.py
Bake the dinghy, fireweed and beach grass into one classic-script asset.
Optional -- --blend PATH saves an editable, packed Blender scene.
"""
from pathlib import Path
from math import sin, cos, pi
import base64
import json
import random
import struct
import sys
import tempfile

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'src/assets/shore-boat.js'
TEX = ROOT / 'art-source/boat-planks.png'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.view_settings.view_transform = 'Standard'
image = bpy.data.images.load(str(TEX))
image.pack()
paint = bpy.data.materials.new('Worn marine paint and oak')
if not paint.node_tree:
    paint.use_nodes = True
nodes = paint.node_tree.nodes
tex = nodes.new('ShaderNodeTexImage')
tex.image = image
tex.location = (-490, 260)
paint.node_tree.links.new(tex.outputs['Color'], nodes.get('Principled BSDF').inputs['Base Color'])
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.quality = 85
with tempfile.TemporaryDirectory(dir=ROOT) as folder:
    webp = Path(folder) / 'boat.webp'
    image.save_render(str(webp), scene=scene)
    encoded = base64.b64encode(webp.read_bytes()).decode()

def mesh_object(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x, -z, y) for x, y, z in points], [], faces)
    if mesh.validate():
        raise ValueError('Invalid geometry ' + name)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    return obj

def b64(data):
    return base64.b64encode(data).decode('ascii')

# A strake is a stack of four-corner sections. Each board has its own UV island.
boat = bytearray()
parts = []
def board(name, rings, band=3, gain=1):
    points = [p for ring in rings for p in ring]
    faces, uvs = [], []
    def add(face, a, b):
        faces.append(face)
        uvs.append([(a, .12), (b, .12), (b, .88), (a, .88)])
    for i in range(len(rings)-1):
        for j in range(4):
            a, b = 4*i+j, 4*i+(j+1)%4
            add([a,a+4,b+4,b], i/(len(rings)-1), (i+1)/(len(rings)-1))
    add([0,1,2,3],0,.085)
    add(list(range(len(points)-1,len(points)-5,-1)),.88,.97)
    # Mirrored strakes must keep their outward normals and the same UV direction.
    volume = 0
    for face in faces:
        a,b,c,d = (Vector(points[i]) for i in face)
        volume += a.dot(b.cross(c)+c.cross(d))
    if volume < 0:
        for face, coords in zip(faces,uvs):
            face.reverse()
            coords.reverse()
    obj = mesh_object(name, points, faces)
    mesh = obj.data
    mesh.materials.append(paint)
    layer = mesh.uv_layers.new(name='Planks')
    parts.append(len(boat)//10)
    for face, coords in zip(mesh.polygons, uvs):
        for k, (u,v) in zip(face.loop_indices,coords):
            p = mesh.vertices[mesh.loops[k].vertex_index].co
            u = .035+.93*u
            layer.data[k].uv = (u,1-(band+v)*.25)
            boat.extend(struct.pack('<hhhBBBB', round(p.x*10000),round(p.z*10000),round(-p.y*10000),
                                    round(255*u),round(255*v),band,round(210*gain)))

def block(name, x,y,z, w,h,d,band=3, gain=1):
    board(name, [[(x+s*w/2, y+a*h/2, z+b*d/2) for a,b in [(-1,-1),(-1,1),(1,1),(1,-1)]]
                 for s in [-1,1]], band, gain)

def width(t):
    return .76*(1-.18*t*t-.77*max(0,t)**2.4-.18*max(0,-t)**4)
def keel(t):
    return .048+.108*t*t+.115*max(0,t)**3
def frame(t, f):
    return width(t)*(.47+.53*f**.55), keel(t)+f*(.664+.06*t*t)
samples = [i/10 for i in range(-10,11)]
for side in [-1,1]:
    for j in range(7):
        rings=[]
        for t in samples:
            a,b = (j/6,(j+.99)/6) if j<6 else (1,1.055)
            lip = .012 if j<6 else .039
            rings.append([(side*(frame(t,f)[0]+s),frame(t,f)[1],2.32*t)
                          for f,s in [(a,lip),(b,lip+.007),(b,-.033),(a,-.033)]])
        board('Gunwale' if j==6 else 'Lapstrake',rings,[0,0,0,0,2,0,3][j],.72+j*.045)
    for t in [-.84,-.54,-.22,.13,.47,.74]:
        rings=[]
        for k in range(7):
            x,y=frame(t,k/6)
            rings.append([(side*(x-.033-a),y,2.32*t+z) for a,z in [(0,-.03),(0,.03),(.032,.03),(.032,-.03)]])
        board('Oak rib',rings,3,.64)
for j in range(5):
    rings=[]
    for t in samples:
        rings.append([(width(t)*((j-2)*.188+s*.096),keel(t)+y,2.32*t)
                      for s,y in [(-1,.03),(1,.03),(1,-.027),(-1,-.027)]])
    board('Sole',rings,3,.62+.04*(j%2))
for j in range(6):
    block('Transom',0,keel(-1)+.061+j*.12,-2.31,2*frame(-1,(j+.5)/6)[0],.118,.045,2 if j==4 else 0)
block('Stem',0,.65,2.32,.08,.82,.075,3,.76)
for t in [-.68,-.08,.54]:
    for d in [-.081,.081]:
        ends = [t+(d+edge)/2.32 for edge in [-.079,.079]]
        span = min(frame(s,(.524-keel(s))/(.664+.06*s*s))[0] for s in ends)
        block('Thwart',0,.548,t*2.32+d,2*span-.077,.047,.157,3,.99)
    for side in [-1,1]:
        block('Seat bracket',side*.56*width(t),.49,t*2.32,.16,.078,.297,3,.64)
for side in [-1,1]:
    def oar(y,w,h,z):
        x=side*(.282-.043*z)
        t=z/2.32
        inside=frame(t,(.602+y-h-keel(t))/(.664+.06*t*t))[0]-.033
        if abs(x)+w>=inside:
            raise ValueError('Oar crosses hull')
        return [(x+dx*w,.602+y+dy*h,z) for dx,dy in [(-1,-1),(-1,1),(1,1),(1,-1)]]
    board('Oar shaft',[oar(0,.026,.027,z) for z in [-1.6,.79]],3,.73)
    board('Handgrip',[oar(0,.031,.032,z) for z in [-1.62,-1.34]],2,.72)
    board('Paddle blade',[oar(0,w,.018,z) for z,w in [(.74,.026),(.94,.104),(1.49,.115),(1.55,.088)]],1,.93)
    block('Rowlock',side*.761,.774,.025,.046,.128,.088,2,.61)

# Understory format shared by vegetation and shore plants.
def plant(kind, shift):
    rng = random.Random(1471)
    pts, colors, faces = [], [], []
    def quad(a,b,c,d,col,shade=1):
        base=len(pts)
        pts.extend([a,b,c,d])
        colors.extend([tuple(round(v*shade*f) for v in col) for f in [.7,.7,1,1]])
        faces.extend([(base,base+1,base+2),(base,base+2,base+3)])
    rush=kind=='rush'
    for k in range(7 if rush else 4):
        angle=k*2.4
        x,z=cos(angle)*.076*k,sin(angle)*.076*k
        h=rng.uniform(.78,1.41) if rush else rng.uniform(.72,1.13)
        def point(t,u=0,v=0):
            return Vector((x+.08*t*t*cos(angle)+u,t*h,z+.092*t*sin(angle)+v))
        for i in range(4):
            a,b=i*pi/2,(i+1)*pi/2
            def tip(t,a,r):return point(t,r*cos(a),r*sin(a))
            quad(tip(-.14,a,.013),tip(-.14,b,.013),tip(1,b,.006),tip(1,a,.006),(98,123,46))
            if rush:
                quad(tip(.82,a,.026),tip(.82,b,.026),tip(.99,b,.022),tip(.99,a,.022),(104,57,27))
        for i in range(8):
            a=i*2.4+angle
            side=Vector((sin(a),0,-cos(a)))
            base=point(-.12 if rush else i*.076)
            length=rng.uniform(.57,1.15) if rush else .245
            def edge(t,s):
                w=.026*(1-.93*t*t)
                return base+side*(s*w)+Vector((.47*t*t*cos(a), t-.55*t**3 if rush else t*.49, .47*t*t*sin(a)))*length
            for j in range(3):
                lo,hi=j/3,(j+1)/3
                quad(edge(lo,-1),edge(lo,1),edge(hi,1),edge(hi,-1),(129,151,47) if rush else (73,131,55),.66+lo*.47)
        if not rush:
            for i in range(24):
                t=.67+.34*i/24
                a=i*2.4
                p=point(t,.035*cos(a),.035*sin(a))
                side=Vector((sin(a),0,-cos(a)))*.033
                up=Vector((.02*cos(a),.046,.02*sin(a)))
                quad(p-side,p+side,p+up+side*.33,p+up-side*.33,(238,117+i*3,181),.95)
    obj=mesh_object(kind,pts,faces)
    obj.location.x=shift
    mesh=obj.data
    data=bytearray()
    tint=mesh.color_attributes.new(name='Color',type='BYTE_COLOR',domain='POINT')
    mat=bpy.data.materials.new(kind)
    if not mat.node_tree:
        mat.use_nodes=True
    color=mat.node_tree.nodes.new('ShaderNodeVertexColor')
    color.layer_name=tint.name
    color.location=(-420,230)
    mat.node_tree.links.new(color.outputs['Color'],mat.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])
    mesh.materials.append(mat)
    for v, col in zip(mesh.vertices,colors):
        a,b,c=v.co
        data.extend(struct.pack('<hhhBBB',round(a*10000),round(c*10000),round(-b*10000),*col))
        tint.data[v.index].color_srgb=(*[x/255 for x in col],1)
    for face in mesh.polygons:
        data.extend(struct.pack('<HHH',*face.vertices))
    return [len(pts),b64(data)]

assets={'boat':b64(boat),'parts':parts,'plants':{'rush':plant('rush',2),'fireweed':plant('fireweed',-2)}}
js='// Generated by scripts/build-shore-boat.py\n(()=>{const a=ForestHunter.assets.shore='+json.dumps(assets,separators=(',',':'))+';\n'
js+="a.paint=new Image();a.paint.src='data:image/webp;base64,"+encoded+"';})();\n"
OUT.write_text(js,encoding='utf-8')
if '--blend' in sys.argv:
    destination=Path(sys.argv[sys.argv.index('--blend')+1]).resolve()
    if destination.exists():
        raise FileExistsError(destination)
    bpy.ops.wm.save_as_mainfile(filepath=str(destination),compress=True,copy=True)
print('Boat boards',len(parts),'quads',len(boat)//40,'asset bytes',OUT.stat().st_size)
