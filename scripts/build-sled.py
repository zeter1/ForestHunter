"""Blender background build for the fictional «След» game prop, in view-model coordinates."""
import base64
import json
import math
import struct
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
scene = bpy.context.scene
parts = {}
colors = dict(iron=(.085,.067,.053), dark=(.026,.024,.021), rim=(.27,.23,.18),
              amber=(.87,.42,.055), copper=(.59,.23,.082), leather=(.23,.093,.027))
mats = {}
for key, rgb in colors.items():
    m = bpy.data.materials.new(key)
    m.diffuse_color = (*rgb, 1)
    m.metallic = .15 if key in ('leather','amber') else .53
    m.roughness = .58
    mats[key] = m
for name in ('Frame','West','East','Loop'):
    part = bpy.data.collections.new(name)
    scene.collection.children.link(part)
    parts[name] = part


def loft(group, name, key, rings, bevel=0, smooth=False):
    """Closed cross-sections with a shared profile, recalculated outward normals."""
    n = len(rings[0])
    faces = [list(range(n)), list(range(n*(len(rings)-1),n*len(rings)))]
    for j in range(len(rings)-1):
        for i in range(n):
            a, b = j*n+i, j*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(x,-z,y) for row in rings for x,y,z in row],[],faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel:
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0)>.46],
                        offset=bevel,segments=1,clamp_overlap=True,affect='EDGES')
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    for f in mesh.polygons:
        f.use_smooth = smooth and len(f.vertices) == 4
    obj = bpy.data.objects.new(name,mesh)
    obj.data.materials.append(mats[key])
    parts[group].objects.link(obj)
    uv = mesh.uv_layers.new()
    for f in mesh.polygons:
        axes = sorted(range(3),key=lambda a:abs(f.normal[a]))[:2]
        for j in f.loop_indices:
            v = mesh.vertices[mesh.loops[j].vertex_index].co
            uv.data[j].uv = tuple(.5+v[i]*1.63 for i in axes)
    return obj


def plate(name,key,points,y,h,b=.001):
    loft('Frame',name,key,[[(x,k,z) for x,z in points] for k in (y,y+h)],b)


def coin(name,key,r,y,h,x=0,z=0,n=40):
    plate(name,key,[(x+r*math.cos(i*math.tau/n),z+r*math.sin(i*math.tau/n))
                     for i in range(n)],y,h,min(.0013,h*.24) if r>.01 else 0)


def arc(part,name,key,r1,r2,y,profile,b=0):
    rings=[]
    for a,h in profile:
        c,s=math.cos(a),math.sin(a)
        rings.append([(r*c,k,r*s) for r,k in ((r1,y),(r2,y),(r2,h),(r1,h))])
    loft(part,name,key,rings,b)


for i in range(4):
    a=math.pi*(.25+.5*i)
    c,s=math.cos(a),math.sin(a)
    plate('Spoke','iron',[(r*c-w*s,r*s+w*c) for r,w in
          ((.044,-.015),(.081,-.011),(.146,-.021),(.15,.021),(.081,.011),(.044,.015))],.005,.012,.002)
    coin('Stud','rim',.0042,.017,.002,.112*c,.112*s,12)
for side,group in ((0,'East'),(math.pi,'West')):
    arc('Frame','Base','dark',.131,.162,.003,[(side+i*math.pi/28,.019) for i in range(29)],.0018)
    arc('Frame','Welt','rim',.161,.163,.009,[(side+i*math.pi/28,.012) for i in range(29)])
    # Rounded scalloped silhouette, matte enamel and paired ochre markings.
    profile=[]
    for i in range(5):
        for f,h in ((0,.042),(.14,.042),(.24,.046),(.32,.063),(.4,.066),(.68,.066),(.76,.062),(.84,.046),(.91,.042)):
            profile.append((side-1.544+(i+f)*3.088/5,h))
    profile.append((side+1.544,.042))
    arc(group,'Scallop','iron',.138,.156,.020,profile,.00165)
    for i in range(5):
        a=side-1.544+(i+.4)*3.088/5
        arc(group,'Burnish','rim',.140,.154,.065,[(a,.0664),(a+.08,.0664),(a+.17,.0664)])
    a=math.pi/2+(-1 if not side else 1)*.125
    arc(group,'Twin stripe','amber',.136,.158,.019,[(a+t,.043) for t in (-.039,0,.039)])
    arc('Frame','Badge','amber',.156,.165,.004,[(a+t,.0205) for t in (-.039,0,.039)])
coin('Bezel','dark',.061,.012,.014)
coin('Copper','copper',.055,.024,.011)
coin('Face','copper',.050,.034,.002)
for i in range(12):
    a=i*math.tau/12
    coin('Dot','dark',.0018,.0358,.001,.044*math.cos(a),.044*math.sin(a),8)
for side in (-1,1):
    points=[(.004,-.034),(.012,-.028),(.022,-.012),(.028,.005),(.027,.017),
            (.021,.025),(.012,.026),(.006,.021),(.003,.011)]
    plate('Track','dark',[(x*side,z) for x,z in points],.0358,.0018,.0006)
    coin('Print','dark',.004,.036,.001,.025*side,.028,10)
for j in range(11):
    r=.017 if j in (0,10) else .0135
    x=.180
    z=.021+j*.011
    loft('Loop','Carry','dark' if j in (0,10) else 'copper' if j in (1,9) else 'leather',
         [[(x+r*math.cos(i*math.tau/14),.021+r*math.sin(i*math.tau/14),k)
           for i in range(14)] for k in (z,z+.011)],.001,True)
for i in range(7):
    z=.045+i*.011
    loft('Loop','Wrap','dark',[[(.18+.0139*math.cos(j*math.tau/14),.021+.0139*math.sin(j*math.tau/14),k)
           for j in range(14)] for k in (z,z+.0015)],0,True)
for z in (.023,.135):
    loft('Loop','Tab','iron',[[(x,y,k) for k,y in ((z-.008,.008),(z-.008,.029),(z+.008,.029),(z+.008,.008))]
                              for x in (.129 if z<.1 else .078,.184)],.002)
    coin('Trim','copper',.006,.030,.003,.173,z,14)
# Export split normals and UV seams in the same format as the other packed view meshes.
asset={}
for group,collection in parts.items():
    buffers={}
    for obj in collection.objects:
        mesh=obj.data
        mesh.calc_loop_triangles()
        verts,indices,seen=buffers.setdefault(obj.active_material.name,(bytearray(),bytearray(),{}))
        for tri in mesh.loop_triangles:
            for j in tri.loops:
                x,y,z=mesh.vertices[mesh.loops[j].vertex_index].co
                nx,ny,nz=mesh.corner_normals[j].vector
                row=struct.pack('<8h',*(round(k*32000) for k in
                                 (x,z,-y,nx,nz,-ny,*mesh.uv_layers.active.data[j].uv)))
                if row not in seen:
                    seen[row]=len(seen)
                    verts.extend(row)
                indices.extend(struct.pack('<H',seen[row]))
    asset[group]={k:[base64.b64encode(a).decode() for a in (v,i)] for k,(v,i,_) in buffers.items()}
    print(group,sum(len(i)//6 for v,i,d in buffers.values()),'triangles')
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            view=area.spaces.active
            view.shading.color_type='MATERIAL'
            view.overlay.show_overlays=False
            view.region_3d.view_distance=.61
            view.region_3d.view_rotation=Vector((.45,.64,-.64)).to_track_quat('-Z','Y')
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art-source/sled.blend'),compress=True)
(root/'src/assets/sled.js').write_text('// Generated by scripts/build-sled.py\nForestHunter.assets.sled='+
      json.dumps(asset,separators=(',',':'))+';\n',encoding='utf8')
