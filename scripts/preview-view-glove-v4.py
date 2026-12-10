"""Matched isolated V2/V4 comparison; never save loaded blend.
Run with Blender, --python scripts/preview-view-glove-v4.py -- v2 neutral
or v4 neutral / v4 dressed. Same camera, light, exposure, resolution.
"""
import bpy,sys
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parents[1]
version,mode=sys.argv[sys.argv.index('--')+1:]
assert version in ('v2','v4','v4-uv','v4-packed') and mode in ('neutral','dressed')
assert version!='v2' or mode=='neutral'
out=root/f'qa-output/view-glove-candidate-{version if version != "v2" else "v4"}-20261209'
src=root/f'qa-output/view-glove-candidate-{version}-20261209/field-glove-candidate.blend'
bpy.ops.wm.open_mainfile(filepath=str(src))
ob=next(o for o in bpy.context.scene.objects if o.type=='MESH')
if mode=='neutral':
    mat=bpy.data.materials.new('Matched matte olive')
    mat.use_nodes=True
    bsdf=mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value=(.115,.145,.09,1)
    bsdf.inputs['Roughness'].default_value=.88
    ob.data.materials.clear();ob.data.materials.append(mat)
    for f in ob.data.polygons:f.material_index=0
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=12
scene.render.threads_mode='FIXED';scene.render.threads=1
scene.render.resolution_x=512;scene.render.resolution_y=512;scene.render.resolution_percentage=100
scene.view_settings.exposure=-.65
scene.world.color=(.20,.20,.20)
def aim(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
for pos,power,size in [((.25,.25,.35),8,.28),((-.25,-.1,.20),4,.22),((.1,.15,-.3),7,.22)]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    l=bpy.context.object;l.data.energy=power;l.data.shape='DISK';l.data.size=size;aim(l,(0,0,0))
bpy.ops.object.camera_add(location=(-.32,.19,.33))
cam=bpy.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=.24
scene.camera=cam
for view,pos in [('palm',(-.32,.19,.33)),('back',(.32,.16,-.33))]:
    cam.location=pos;aim(cam,(.015,0,0))
    scene.render.filepath=str(out/f'{version}-{mode}-{view}.png')
    bpy.ops.render.render(write_still=True)