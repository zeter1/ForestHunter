"""Original Forest Hunter collectible. Run with blender -b --factory-startup --python scripts/build-krot.py."""
import base64
import bpy
import json
import math
import struct
from pathlib import Path
from math import cos,sin,pi

ROOT = Path(__file__).resolve().parents[1]
blend = ROOT/'art-source/krot.blend'
js = ROOT/'src/assets/krot.js'
blend.parent.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
if hasattr(bpy.context.preferences.filepaths,'file_preview_type'):
    bpy.context.preferences.filepaths.file_preview_type='NONE'
palette = {}
for key, rgb in dict(paint='576036',grip='302b23',brass='b16a31',line='2b2416',gold='f69a24',face='30241d',mark='f7da98').items():
    mat = bpy.data.materials.new(key)
    mat.diffuse_color = tuple((v/255)**2.2 for v in bytes.fromhex(rgb))+(1,)
    mat.metallic = .48 if key in ['brass','face'] else .09
    mat.roughness = .53
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=mat.diffuse_color
    shader.inputs['Metallic'].default_value=mat.metallic
    shader.inputs['Roughness'].default_value=.53
    palette[key] = mat
objects=[]
# Vertices are authored in game axes (Y up). Blender uses Z up.
def piece(name, mat, pts, faces, smooth=False, uv=None):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata([(x,-z,y) for x,y,z in pts],[],faces)
    mesh.materials.append(palette[mat])
    mesh.update()
    assert not mesh.validate(), name
    layer=mesh.uv_layers.new(name='Surface')
    for loop in mesh.loops:
        x,y,z=pts[loop.vertex_index]
        layer.data[loop.index].uv=uv(x,y,z) if uv else (.5+x/.44,.5-z/.44)
    for p in mesh.polygons:
        p.use_smooth=smooth and len(p.vertices)==4
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    objects.append((mat,obj))
def bridge(n,k,closed=True):
    return [(j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n)
            for j in range(k-1) for i in range(n if closed else n-1)]
# Six tangent-continuous Bezier arcs, starting at the back lobe.
knots=[(0,-.188),(.057,-.159),(.181,.041),(.135,.119),(-.135,.119),(-.181,.041),(-.057,-.159),(0,-.188)]
handles=[((.024,-.188),(.041,-.177)),((.120,-.092),(.161,-.019)),
         ((.201,.098),(.175,.116)),((.05,.129),(-.05,.129)),
         ((-.175,.116),(-.201,.098)),((-.161,-.019),(-.120,-.092)),((-.041,-.177),(-.024,-.188))]
outline=[]
for i,num in enumerate([6,14,10,20,10,14,6]):
    for j in range(num):
        t=j/num
        outline.append(tuple(sum(q[d]*w for q,w in zip((knots[i],*handles[i],knots[i+1]),
             ((1-t)**3,3*t*(1-t)**2,3*t*t*(1-t),t**3))) for d in (0,1)))
n=len(outline)
def shell(name,mat,profile):
    pts=[(x*r,y,z*r) for r,y in profile for x,z in outline]
    k=len(profile)
    faces=bridge(n,k)+[tuple(range(n)),tuple(reversed(range((k-1)*n,k*n)))]
    piece(name,mat,pts,faces,True)
shell('Worn enamel • river pebble','paint',[(.88,0),(.961,.005),(.99,.011),(1,.02),(1,.05),(.989,.060),(.951,.069),(.884,.076),(.8,.079)])
shell('Copper reveal','brass',[(1,.018),(1.008,.019),(1.008,.022),(1,.023)])
shell('Inset shadow','line',[(1.001,.023),(1.002,.026)])
for start,stop,label in [(-9,9,'Crown'),(16,32,'Right'),(48,64,'Left')]:
    rim=[outline[i%n] for i in range(start,stop+1)]
    profile=[(.86,.0001),(.98,.001),(1.034,.009),(1.047,.022),(1.044,.056),(1.012,.07),(.942,.081),(.810,.084),(.761,.079),(.744,.074)]
    pts=[]
    for r,y in profile:
        for i,(x,z) in enumerate(rim):
            u=(2*i/(len(rim)-1)-1)**6
            f=r+(1-r)*u*.59
            pts.append((x*f,y+(.032-y)*u*.28,z*f))
    count=len(rim)
    faces=bridge(count,len(profile),False)
    faces.extend([tuple(reversed(range(0,len(pts),count))),tuple(range(count-1,len(pts),count))])
    piece('Rubber • '+label,'grip',pts,faces,True)
def band(name,mat,path,y,width):
    pts=[]
    for off in [-width/2,width/2]:
        pts.extend([(x+dx*off,y,z+dz*off) for x,z,dx,dz in path])
    piece(name,mat,pts,[tuple(reversed(f)) for f in bridge(len(path),2,False)])
def arc(name,mat,r,a,b,width,y,wobble=0):
    path=[]
    for i in range(65):
        t=a+(b-a)*i/64
        rad=r+wobble*(sin(4*t)+.64*cos(7*t+r*18))
        path.append((rad*cos(t),rad*sin(t)-.004,cos(t),sin(t)))
    band(name,mat,path,y,width)
for i in range(9):
    arc('Growth ring %02d'%i,'line',.012+i*.0104,-pi,pi,.00095,.07918,.0012)
arc('Amber inlay • bezel','line',.088,-1.69,-.21,.012,.07944)
arc('Amber inlay • stroke','gold',.088,-1.665,-.235,.006,.07985)
# Raised, original mole profile, with a warm metallic edge.
head=[(-58,27),(-39,9),(-26,-6),(-16,-18),(-5,-23),(8,-25),(26,-19),(32,-13),
      (49,-10),(58,-5),(57,1),(47,5),(31,8),(17,16),(10,25),(-12,23),(-31,20)]
for size,mat,y in [(1.072,'brass',.0801),(1,'face',.08045)]:
    pts=[(x*.001*size,y,z*.001*size) for x,z in head]
    piece('Forest mole • '+mat,mat,pts,[tuple(reversed(range(len(pts))))])
arc('Mole eye','brass',.003,0,2*pi,.004,.0807)
eye=objects[-1][1]
for v in eye.data.vertices:v.co.x+=.018;v.co.y+=.007
# The browser paints the Cyrillic stencil into this UV patch.
pts=[]
for y in (.028,.054):
    for i in range(13):
        x=(i-6)*.008
        pts.append((x,y,.1272-.42*x*x))
piece('КРОТ • lettering panel','mark',pts,[tuple(reversed(f)) for f in bridge(13,2,False)],False,lambda x,y,z:(.5+x/.096,(y-.028)/.026))
objects[-1][1].data.materials[0]=palette['paint']
# Stencil and ochre brush strokes visible in the editable file.
bpy.ops.object.text_add(location=(0,-.128,.041),rotation=(pi/2,0,0))
title=bpy.context.object
title.name='КРОТ • stencil preview'
title.data.body='КРОТ';title.data.align_x='CENTER';title.data.align_y='CENTER';title.data.size=.024
title.data.materials.append(palette['mark'])
winfont=Path('C:/Windows/Fonts/arialbd.ttf')
if winfont.exists():
    title.data.font=bpy.data.fonts.load(str(winfont))
    bpy.ops.object.convert(target='MESH')
for j in range(2):
    x=-.099+j*.015
    piece('Trail marks','gold',[(x,.080,-.011),(x+.009,.080,-.011),(x+.024,.080,-.052),(x+.015,.080,-.052)],[(0,1,2,3)])
# Scene for editing. No external runtime dependencies.
bpy.ops.object.light_add(type='AREA',location=(-.42,-.45,.82))
lamp=bpy.context.object;lamp.data.energy=17;lamp.data.shape='DISK';lamp.data.size=.62
bpy.ops.object.camera_add(location=(.14,-.65,.57))
camera=bpy.context.object
from mathutils import Vector
camera.rotation_euler=(Vector((0,.012,.028))-camera.location).to_track_quat('-Z','Y').to_euler()
bpy.context.scene.camera=camera
bpy.context.scene.world=bpy.data.worlds.new('Overcast clearing')
bpy.context.scene.world.color=(.42,.45,.48)
bpy.context.scene.render.resolution_x=1100;bpy.context.scene.render.resolution_y=820
bpy.context.scene.render.engine='CYCLES';bpy.context.scene.cycles.samples=6
bpy.ops.object.select_all(action='DESELECT')
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        space=area.spaces.active;space.overlay.show_overlays=False
        space.shading.color_type='MATERIAL';space.region_3d.view_distance=.59
        space.region_3d.view_rotation=camera.rotation_euler.to_quaternion()
data={}
for key,obj in objects:
    me=obj.data
    me.calc_loop_triangles()
    vertices,indices,seen=data.setdefault(key,(bytearray(),bytearray(),{}))
    for tri in me.loop_triangles:
        for i in tri.loops:
            l=me.loops[i]
            x,y,z=me.vertices[l.vertex_index].co
            a,b,c=me.corner_normals[i].vector
            raw=struct.pack('<8h',*(round(v*32000) for v in (x,z,-y,a,c,-b,*me.uv_layers.active.data[i].uv)))
            if raw not in seen:
                seen[raw]=len(seen);vertices.extend(raw)
            indices.extend(struct.pack('<H',seen[raw]))
packed={k:[base64.b64encode(buf).decode() for buf in v[:2]] for k,v in data.items()}
js.write_text('// Generated by scripts/build-krot.py\nForestHunter.assets.krot='+json.dumps({'Body':packed},separators=(',',':'))+';\n',encoding='utf8')
bpy.ops.wm.save_as_mainfile(filepath=str(blend),check_existing=False)
print('KROT',sum(len(v[1])//6 for v in data.values()),'triangles',js.stat().st_size,'bytes')

