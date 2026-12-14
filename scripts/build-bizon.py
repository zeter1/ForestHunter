"""Blender -b --factory-startup --python scripts/build-bizon.py
Compact forest game prop. Decorative surfaces only, in arbitrary art coordinates.
"""
import base64
import json
import math
import struct
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
groups = {}
for key in ('Body', 'Roll', 'World', 'Left', 'Right', 'Thumb', 'Press'):
    groups[key] = bpy.data.collections.new(key)
    bpy.context.scene.collection.children.link(groups[key])
colors = dict(iron='313438', slate='212329', trim='77746e', dark='141416', gold='d79a29',
              glove='47452c', suede='272620', welt='111211', tack='98825b')
for name, color in colors.items():
    m = bpy.data.materials.new(name)
    m.diffuse_color = [(int(color[i:i+2],16)/255)**2.2 for i in (0,2,4)] + [1]
    m.metallic = .36 if name in ('iron','slate','trim') else .03
    m.roughness = .54

def shape(name, mat, verts, faces, bevel=0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x*.001,-z*.001,y*.001) for x,y,z in verts],[],faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel and not small:
        bmesh.ops.bevel(bm,geom=list(bm.edges),offset=bevel*.001,segments=2,profile=.5,
                        affect='EDGES',clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name,mesh)
    obj.data.materials.append(bpy.data.materials[mat])
    groups[group].objects.link(obj)
    return mesh

def panel(name,mat,x,width,points,edge=2):
    vs = [(u,y,z) for u in (x-width,x+width) for z,y in points]
    n = len(points)
    fs = [list(range(n)),list(range(n,2*n))]
    fs += [(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)]
    shape(name,mat,vs,fs,edge)

def lathe(name,mat,profile,y,steps=24):
    n = 12 if small else steps
    vs = [(r*math.cos(j*math.tau/n),y+r*math.sin(j*math.tau/n),z)
          for z,r in profile for j in range(n)]
    fs = [(i+j,i+(j+1)%n,i+(j+1)%n+n,i+j+n)
          for i in range(0,len(vs)-n,n) for j in range(n)]
    mesh = shape(name,mat,vs,fs+[list(range(n)),list(range(len(vs)-n,len(vs)))])
    for poly in mesh.polygons:
        poly.use_smooth = len(poly.vertices)==4

for small in (True,False):
    group = 'World' if small else 'Body'
    panel('Graphite','iron',0,47,[(-252,17),(-246,39),(-192,48),(94,48),(146,29),
          (164,16),(164,-25),(136,-44),(63,-41),(-234,-32),(-252,-17)],6)
    panel('Crown','slate',0,41,[(-229,42),(-209,58),(-162,71),(77,71),(137,39),(143,24),(96,41)],4)
    panel('Heel','dark',0,32,[(79,-35),(151,-34),(181,-169),(122,-174)],7)
    panel('Open frame','iron',0,16,[(134,22),(287,22),(305,5),(305,-67),
          (280,-72),(145,-23),(147,-6),(274,-51),(279,0),(140,0)],3)
    panel('Soft pad','dark',0,22,[(285,17),(307,7),(309,-70),(278,-74)],4)
    lathe('End','slate',[(-308,17),(-304,24),(-282,25),(-279,21),(-245,21)],0)
    if not small:
        lathe('Lip','trim',[(-303,24),(-301,25),(-298,25)],0)
        panel('Brow','iron',0,19,[(-251,29),(-251,65),(-225,65),(-223,35)])
        panel('Bridge','iron',0,20,[(83,49),(87,81),(113,81),(124,40)])
        panel('Inset','slate',-47,2,[(-220,29),(-209,37),(34,37),(52,21),(52,-20),(-216,-16)])
        panel('Skyline','trim',-42,1,[(-208,55),(-161,68),(76,68),(130,39),(78,70),(-162,70)],0)
        for z in (-202,131):
            for x,mat,r in [(-49,'trim',7),(-51,'dark',4)]:
                panel('Stud',mat,x,1.3,[(z+r*math.cos(j*math.pi/4),6+r*math.sin(j*math.pi/4)) for j in range(8)],.4)
        # Embossed, mirrored bison crest with sweeping horns.
        def crest(mat,x,points):
            panel('Bison',mat,x,1,[(88+z,4+y) for z,y in points],.24)
        crest('trim',-48,[(0,27),(15,24),(19,14),(14,3),(10,-16),(6,-23),(0,-26),
                          (-6,-23),(-10,-16),(-14,3),(-19,14),(-15,24)])
        for d in (-1,1):
            for mat,x,pts in [('trim',-49,[(12,16),(21,15),(28,22),(26,10),(19,5),(13,6)]),
                              ('dark',-50,[(5,3),(14,7),(9,0),(5,-1)])]:
                crest(mat,x,[(d*z,y) for z,y in pts])
        crest('slate',-50,[(-7,-12),(7,-12),(6,-19),(0,-21),(-6,-19)])
        panel('Loop','slate',0,6,[(31,-30),(32,-89),(93,-94),(89,-87),(39,-82),(38,-30)])
    group = 'World' if small else 'Roll'
    profile=[(-291,42),(-285,52),(-277,55),(-267,55),(-263,53)]
    if not small:
        for i in range(33):
            z=-207+i*7
            profile.extend([(z,53),(z+2,54.2),(z+5,54.2)])
    lathe('Corduroy','dark',profile+[(25,53),(28,55),(33,55),(36,48)],-87)
    for z in (-257,-235):
        lathe('Amber','gold',[(z,53.4),(z+1,54),(z+14,54),(z+15,53.4)],-87)
    if not small:
        lathe('Rim','iron',[(26,54),(28,56),(33,56),(35,53)],-87)

# Sculpt the gloves around this prop, keeping the wrist origin shared with the sleeves.
anchors = {'Left':(-78,-110,-34),'Thumb':(-78,-110,-34),'Right':(81,-72,191)}
def cloth(name,mat,path,axis=(0,1,0),n=14):
    points=[Vector(row[:3]) for row in path]
    verts,faces=[],[]
    for i,point in enumerate(points):
        tangent=(points[min(i+1,len(points)-1)]-points[max(0,i-1)]).normalized()
        side=tangent.cross(Vector(axis)).normalized()
        up=side.cross(tangent)
        for j in range(n):
            angle=math.tau*j/n
            verts.append(point+up*math.cos(angle)*path[i][3]+side*math.sin(angle)*path[i][-1])
            k=i*n+j
            l=i*n+(j+1)%n
            if i:faces.append((k-n,l-n,l,k))
    if group in ('Left','Thumb'):
        # Fit the curved palm and its seams outside the ribbed surface.
        for v in verts:
            v.z+=31
            r=math.hypot(v.x,v.y+87)
            scale=max(1,56.5/r)
            v.x*=scale
            v.y=(v.y+87)*scale-87
    mesh=shape(name,mat,verts,faces+[list(range(n)),list(range(len(verts)-n,len(verts)))])
    if group in ('Left','Thumb'):
        # Long triangles may chord through the curve even if their corners fit.
        from mathutils.geometry import closest_point_on_tri
        for _ in range(5):
            mesh.calc_loop_triangles()
            for tri in mesh.loop_triangles:
                vv=[mesh.vertices[i] for i in tri.vertices]
                centre=Vector((0,0,-.087))
                projected=[Vector((v.co.x,0,v.co.z)) for v in vv]
                gap=(closest_point_on_tri(centre,*projected)-centre).length
                if .001<gap<.055:
                    for v in vv:
                        v.co.x*=.0552/gap
                        v.co.z=(v.co.z+.087)*.0552/gap-.087
        mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth=True

def thread(points):
    cloth('Welt','welt',[(*p,1.8) for p in points],(1,0,0),8)
    for a,b in zip(points,points[1:]):
        k=max(1,round(math.dist(a,b)/7))
        for i in range(k):
            cloth('Thread','tack',[(*(Vector(a).lerp(Vector(b),(i+t)/k)+Vector((-1.4,0,0))),.8)
                                   for t in (.1,.71)],(1,0,0),6)

group='Left'
cloth('Palm','glove',[(-79,-176,-40,30,36),(-75,-164,-46,36,45),(-57,-155,-67,34,52),
      (-32,-155,-84,19,57),(-6,-157,-90,15,54),(13,-152,-91,12,48)],(0,0,1),20)
cloth('Palm patch','suede',[(-84,-173,-36,25,32),(-83,-154,-54,29,39),
      (-72,-142,-75,25,43),(-58,-135,-80,17,36)],(0,0,1))
for i,z in enumerate((-133,-106,-79,-54)):
    cloth('Wrap','glove',[(0,-156,z,14),(22,-152,z,15),(41,-142,z-2,14),(56,-126,z-4,14),
          (65,-108,z-6,13),(68,-88,z-7,12),(65,-73+i*3,z-10,9),(63,-69+i*3,z-11,4)],(0,0,1))
group='Thumb'
cloth('Web','glove',[(-80,-164,-44,27,34),(-76,-146,-65,33,40),(-72,-127,-88,28,33),
       (-73,-111,-108,24,28),(-73,-97,-126,19,22),(-71,-86,-144,17,19),
       (-66,-75,-159,15,16),(-61,-70,-167,11,11),(-59,-69,-171,5,6)],(1,0,0),20)
cloth('Thumb pad','suede',[(-97,-154,-54,10,19),(-102,-136,-76,11,25),(-98,-118,-94,8,24),
       (-93,-107,-112,7,21),(-89,-97,-126,6,16)],(1,0,0))
thread([(-109,-149,-68),(-113,-136,-76),(-106,-118,-94),(-100,-107,-112),(-95,-97,-126),
        (-88,-86,-144),(-81,-75,-159),(-72,-70,-167)])
group='Right'
cloth('Palm','glove',[(89,-134,217,30,34),(81,-129,199,39,40),(72,-120,177,49,35),
      (65,-118,151,51,30),(58,-117,124,48,23),(45,-117,100,35,12)],n=20)
cloth('Thenar','glove',[(87,-129,212,33,31),(65,-119,207,38,34),(37,-105,206,35,29),
      (10,-98,202,33,26),(-14,-91,199,27,24),(-35,-86,187,23,21),
      (-48,-84,167,18,17),(-51,-84,149,18,17),(-48,-84,134,12,13),(-46,-84,128,6)])
cloth('Thumb gusset','glove',[(38,-99,228,20,10),(10,-90,224,23,10),(-13,-88,218,23,10),
      (-40,-85,205,20,10),(-58,-86,183,17,9),(-63,-85,166,15,7),(-64,-84,151,8,5)])
thread([(-63,-86,190),(-70,-85,168),(-69,-84,151),(-60,-84,133)])
for i,y in enumerate((-108,-134,-157)):
    z=82+i*9
    cloth('Curled finger','glove',[(57,y,z+47,14),(48,y,z+15,14),(31,y,z,14),
          (10,y,z-4,14),(-13,y,z-4,14),(-32,y,z,13),(-44,y,z+13,12),
          (-47,y,z+31,14),(-46,y,z+44,10),(-45,y,z+51,5)])
    cloth('Reinforced tip','suede',[(-38,y,z-3,6,4),(-52,y,z+9,11,6),(-56,y,z+22,10,6),
          (-56,y,z+36,9,5),(-51,y,z+46,6,5)],n=10)
# Padding bridges the curled fingers on the viewer-facing side.
cloth('Side gusset','glove',[(-44,-104,116,8,11),(-44,-117,120,11,17),
      (-44,-139,128,11,20),(-43,-155,132,9,16),(-43,-164,135,6,9)],(1,0,0))
group='Press'
cloth('Index','glove',[(64,-81,131,15),(54,-74,101,15),(46,-71,80,14),
      (30,-69,65,13),(12,-68,58,12),(-5,-68,56,11),(-16,-67,58,6)])


def pack(buf):
    return base64.b64encode(buf).decode('ascii')

def export(collection):
    # Bake short-range ambient shading separately for each moving group.
    verts,faces=[],[]
    for obj in collection.objects:
        mesh=obj.data
        start=len(verts)
        verts.extend(v.co.copy() for v in mesh.vertices)
        faces.extend([start+i for i in f.vertices] for f in mesh.polygons)
    tree=BVHTree.FromPolygons(verts,faces)
    samples=[Vector(v).normalized() for v in [(x,y,z) for x in (-1,0,1)
             for y in (-1,0,1) for z in (-1,0,1) if x or y or z]]
    buffers={}
    for obj in collection.objects:
        mesh=obj.data
        mesh.calc_loop_triangles()
        data,idx,shade=buffers.setdefault(obj.active_material.name,(bytearray(),bytearray(),bytearray()))
        cache={}
        for tri in mesh.loop_triangles:
            for loop in tri.loops:
                v=mesh.vertices[mesh.loops[loop].vertex_index]
                normal=mesh.corner_normals[loop].vector
                key=(v.index,tuple(normal))
                if key not in cache:
                    cache[key]=len(shade)
                    x,y,z=v.co
                    a,b,c=normal
                    hit=0
                    for d in samples:
                        if normal.dot(d)>.1:
                            dist=tree.ray_cast(v.co+normal*.00025,d,.055)[3]
                            if dist is not None:
                                hit+=1-dist/.055
                    shade.append(max(100,round(255-14*hit)))
                    ax,ay,az=anchors.get(collection.name,(0,0,0))
                    values=(x-ax*.001,z-ay*.001,-y-az*.001,a,c,-b,.5-y*1.5+x,.5+z*2+x)
                    data.extend(struct.pack('<8h',*(round(k*32000) for k in values)))
                idx.extend(struct.pack('<H',cache[key]))
    print(collection.name,sum(len(i)//6 for v,i,s in buffers.values()),'triangles')
    return {k:[pack(v),pack(i),pack(s)] for k,(v,i,s) in buffers.items()}

model={name:export(collection) for name,collection in groups.items()}
groups['World'].hide_viewport=groups['World'].hide_render=True
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art-source/bizon.blend'),compress=True)
(root/'src/assets/bizon.js').write_text('// Generated by scripts/build-bizon.py\nForestHunter.assets.bizon='+
    json.dumps(model,separators=(',',':'))+';\n',encoding='utf8')

