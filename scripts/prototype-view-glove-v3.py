"""V3 original anatomical glove/cuff study, isolated from game runtime.
Blender --background --factory-startup --threads 1 --python-exit-code 1 --python scripts/prototype-view-glove-v3.py
Optional -- --preview enables a small CPU render. No game assets overwritten.
"""
import bpy
import json
import math
import bmesh
import sys
from pathlib import Path
from mathutils import Vector

root=Path(__file__).resolve().parents[1]
out=root/'qa-output/view-glove-candidate-v3-20261209'
out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
parts=[]
# Local sculpt axes: x from fingers to wrist, y across knuckle row, z across grip.
# Not a rig: this study evaluates a closed, glove-like silhouette first.
def ellipsoid(name,center,scale):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,location=center)
    ob=bpy.context.object
    ob.name=name
    ob.scale=scale
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    parts.append(ob)
    return ob
def tube(name, centers, radii, n=14):
    points=[Vector(v) for v in centers]
    # Catmull-Rom centerline gives rounder bends without spherical joint lumps.
    cs=[]; rs=[]
    for k in range(len(points)-1):
        p0,p1,p2,p3=points[max(0,k-1)],points[k],points[k+1],points[min(len(points)-1,k+2)]
        for step in range(4):
            t=step/4
            cs.append(.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t))
            rs.append(radii[k]*(1-t)+radii[k+1]*t)
    cs.append(points[-1]);rs.append(radii[-1]);radii=rs
    vertices=[]
    for j,c in enumerate(cs):
        tangent=(cs[min(j+1,len(cs)-1)]-cs[max(0,j-1)]).normalized()
        a=tangent.cross(Vector((0,1,0))).normalized()
        if a.length<.1: a=tangent.cross(Vector((0,0,1))).normalized()
        b=tangent.cross(a).normalized()
        for i in range(n):
            angle=2*math.pi*i/n
            vertices.append(c+a*math.cos(angle)*radii[j]+b*math.sin(angle)*radii[j]*.93)
    faces=[]
    for j in range(len(cs)-1):
        for i in range(n):
            k=j*n+i; l=j*n+(i+1)%n
            faces.append((k,l,l+n,k+n))
    faces.extend((tuple(reversed(range(n))),tuple((len(cs)-1)*n+i for i in range(n))))
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces);mesh.update()
    ob=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(ob)
    parts.append(ob)
    return ob

# The previous wrist was offset along the finger row. In V3 the wrist
# extends proximally (+X), centered on the palm. Finger lengths, knuckle
# offsets and nonuniform taper describe a relaxed curled hand, not a rig.
palm=ellipsoid('Palm core',(.018,-.003,.005),(.044,.045,.023))
ellipsoid('Hypothenar heel',(.041,-.021,.009),(.029,.023,.023))
ellipsoid('Thenar eminence',(.036,.024,.011),(.032,.023,.025))
ellipsoid('Wrist transition',(.062,-.004,.003),(.031,.027,.020))
# Flattened, continuous cuff with a shaped flare and a rolled outer edge.
profiles=[(.052,.026,.021),(.069,.027,.021),(.076,.030,.023),
          (.082,.030,.023),(.086,.033,.025),(.100,.033,.025),
          (.104,.031,.023)]
n=32; verts=[]; faces=[]
for x,ry,rz in profiles:
    for i in range(n):
        t=2*math.pi*i/n
        verts.append((x,-.004+ry*math.cos(t),.003+rz*math.sin(t)))
for j in range(len(profiles)-1):
    for i in range(n):
        k=j*n+i;l=j*n+(i+1)%n
        faces.append((k,l,l+n,k+n))
faces.extend((tuple(reversed(range(n))),tuple((len(profiles)-1)*n+i for i in range(n))))
mesh=bpy.data.meshes.new('Cuff profile');mesh.from_pydata(verts,[],faces);mesh.update()
cuff=bpy.data.objects.new('Cuff profile',mesh);bpy.context.collection.objects.link(cuff);parts.append(cuff)
# Staggered MCP line, tapered fingers, and progressively stronger curl
# toward the little finger. Independent roots overlap the palm envelope.
for i,(y,root_x,length,r,spread,curl) in enumerate([
    (.034,-.007,.94,.0122,.002,.001),
    (.010,-.014,1.00,.0131,.000,.000),
    (-.014,-.010,.94,.0121,-.002,.003),
    (-.035,-.001,.77,.0105,-.004,.006)]):
    pts=[(root_x+.013,y,-.008),(root_x-.010,y,-.023),
         (root_x-.031*length,y+spread*.4,-.034),
         (root_x-.043*length,y+spread*.8,-.023+curl),
         (root_x-.044*length,y+spread,.001+curl),
         (root_x-.034*length,y+spread,.019+curl),
         (root_x-.019*length,y+spread,.024+curl)]
    tube('Curved finger %d'%(i+1),pts,[r*1.12,r*1.06,r,r*.94,r*.86,r*.79,r*.72])
    ellipsoid('Rounded fingertip %d'%(i+1),pts[-1],(r*.78,r*.74,r*.80))
# Opposed thumb grows out of the side of the thenar pad, not the wrist.
thumb=[(.045,.022,.008),(.035,.044,.003),(.022,.056,-.010),
       (.006,.056,-.021),(-.009,.049,-.025)]
tube('Opposing thumb',thumb,[.016,.015,.0135,.012,.0105])
ellipsoid('Thumb tip',thumb[-1],(.011,.011,.011))
bpy.ops.object.select_all(action='DESELECT')
for ob in parts: ob.select_set(True)
bpy.context.view_layer.objects.active=palm
bpy.ops.object.join()
ob=bpy.context.object
ob.name='Field glove | connected silhouette study'
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
# Ensure closed component orientation before volumetric union.
bm=bmesh.new();bm.from_mesh(ob.data);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(ob.data);bm.free()
ob.data.remesh_voxel_size=.0018
ob.data.remesh_voxel_adaptivity=0
bpy.ops.object.voxel_remesh()
smooth=ob.modifiers.new('Subtle seam-free surface relaxation','SMOOTH')
smooth.factor=.55;smooth.iterations=5
bpy.ops.object.modifier_apply(modifier=smooth.name)
ob.data.calc_loop_triangles()
initial=len(ob.data.loop_triangles)
dec=ob.modifiers.new('Game mesh budget','DECIMATE');dec.ratio=min(1,2400/initial)
bpy.ops.object.modifier_apply(modifier=dec.name)
relax=ob.modifiers.new('Post-decimation tangent relaxation','SMOOTH');relax.factor=.22;relax.iterations=2
bpy.ops.object.modifier_apply(modifier=relax.name)
for f in ob.data.polygons: f.use_smooth=True
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.025)
bpy.ops.object.mode_set(mode='OBJECT')
m=ob.data;m.calc_loop_triangles()
bm=bmesh.new();bm.from_mesh(m)
remaining=set(bm.verts); components=0
while remaining:
    components+=1;todo=[remaining.pop()]
    while todo:
        v=todo.pop()
        for e in v.link_edges:
            w=e.other_vert(v)
            if w in remaining: remaining.remove(w);todo.append(w)
report={'triangles':len(m.loop_triangles),'vertices':len(m.vertices),'source_triangles':initial,
        'components':components,'nonmanifold_edges':sum(not e.is_manifold for e in bm.edges),
        'degenerate_faces':sum(f.calc_area()<1e-12 for f in bm.faces)}
bm.free()
uv=m.uv_layers.active
assert uv is not None
report['degenerate_uv_triangles']=0
for t in m.loop_triangles:
    a,b,c=[uv.data[i].uv for i in t.loops]
    if abs((b-a).cross(c-a))<1e-12: report['degenerate_uv_triangles']+=1
assert report['components']==1 and report['nonmanifold_edges']==0 and report['degenerate_faces']==0
assert report['triangles']<=2500 and report['degenerate_uv_triangles']==0
# Original palette and procedural cloth microstructure. The shader is a
# Blender preview material; texture baking/game parity is a later gate.
def fabric(name,color,roughness,scale,strength):
    mat=bpy.data.materials.new(name);mat.diffuse_color=(*color,1);mat.use_nodes=True
    nt=mat.node_tree;bsdf=nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value=(*color,1)
    bsdf.inputs['Roughness'].default_value=roughness
    tex=nt.nodes.new('ShaderNodeTexNoise');tex.inputs['Scale'].default_value=scale
    tex.inputs['Detail'].default_value=2
    bump=nt.nodes.new('ShaderNodeBump');bump.inputs['Strength'].default_value=strength
    bump.inputs['Distance'].default_value=.00025
    nt.links.new(tex.outputs['Fac'],bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'],bsdf.inputs['Normal'])
    return mat
for mat in [
    fabric('Olive woven shell',(.095,.125,.070),.86,140,.28),
    fabric('Charcoal grip reinforcement',(.033,.039,.033),.82,95,.22),
    fabric('Dark elastic cuff',(.045,.057,.040),.91,180,.30),
    fabric('Cuff binding',(.070,.075,.050),.78,110,.20)]:
    m.materials.append(mat)
for f in m.polygons:
    x,y,z=f.center
    if x>.086: f.material_index=2
    elif x>.077: f.material_index=3
    elif (x<-.011 and z<-.026) or (x>.001 and x<.048 and z>.023):
        f.material_index=1
    else: f.material_index=0
report['material_slots']=[mat.name for mat in m.materials]
report['material_face_counts']=[sum(f.material_index==i for f in m.polygons) for i in range(len(m.materials))]
# Candidate data in existing game-local axis convention, not integrated.
data={'position':[],'normal':[],'uv':[]}
for t in m.loop_triangles:
    for li in t.loops:
        data['position'].extend(round(x,6) for x in m.vertices[m.loops[li].vertex_index].co)
        data['normal'].extend(round(x,6) for x in m.corner_normals[li].vector)
        data['uv'].extend(round(x,6) for x in uv.data[li].uv)
assert all(math.isfinite(x) for a in data.values() for x in a)
(out/'glove-right-candidate.json').write_text(json.dumps(data,separators=(',',':')),encoding='utf-8')
report['status']='QA-only V3 static anatomy/cuff and material zones; no rig, grip fitting, baked textures or seam acceptance'
# Set a helpful editor view; do not claim in-game acceptance.
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'field-glove-candidate.blend'))
(out/'material-indices.json').write_text(json.dumps([m.polygons[t.polygon_index].material_index for t in m.loop_triangles]),encoding='utf-8')
(out/'audit.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report))
if '--preview' in sys.argv:
    scene=bpy.context.scene
    scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=12
    scene.render.threads_mode='FIXED';scene.render.threads=1
    scene.render.resolution_x=512;scene.render.resolution_y=512;scene.render.resolution_percentage=100
    scene.view_settings.exposure=-.65
    scene.world.color=(.20,.20,.20)
    def aim(o,target): o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
    for pos,power,size in [((.25,.25,.35),8,.28),((-.25,-.1,.20),4,.22),((.1,.15,-.3),7,.22)]:
        bpy.ops.object.light_add(type='AREA',location=pos)
        l=bpy.context.object;l.data.energy=power;l.data.shape='DISK';l.data.size=size;aim(l,(0,0,0))
    bpy.ops.object.camera_add(location=(-.32,.19,.33))
    cam=bpy.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=.24;aim(cam,(.015,0,0));scene.camera=cam
    scene.render.filepath=str(out/'glove-palm-preview.png');bpy.ops.render.render(write_still=True)
    cam.location=(.32,.16,-.33);aim(cam,(.015,0,0))
    scene.render.filepath=str(out/'glove-back-preview.png');bpy.ops.render.render(write_still=True)