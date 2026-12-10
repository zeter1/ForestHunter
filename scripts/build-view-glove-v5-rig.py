"""Build editable QA mesh and real Blender armature from V5 indexed source.
NOT a production import. Run only after host resource checks:
blender --background --factory-startup --threads 1 --python-exit-code 1 --python scripts/build-view-glove-v5-rig.py -- <candidate directory>
Validates Blender LBS against archived CPU pose OBJs before saving.
"""
import bpy, json, math, sys
from pathlib import Path
from mathutils import Vector
D=Path(sys.argv[sys.argv.index('--')+1]).resolve()
assert D.is_dir() and D.name.startswith('view-glove-candidate-v5')
dest=D/'field-glove-rig-qa.blend'
assert not dest.exists(),'Never overwrite earlier rig evidence'
data=json.loads((D/'topology.json').read_text(encoding='utf8'))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
m=bpy.data.meshes.new('Original structured glove')
m.from_pydata(data['vertices'],[],data['faces']);m.update()
ob=bpy.data.objects.new('V5 QA glove',m);bpy.context.collection.objects.link(ob)
arm=bpy.data.armatures.new('QA hand armature');rig=bpy.data.objects.new('QA hand rig',arm)
bpy.context.collection.objects.link(rig);rig.show_in_front=True
bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name,b in data['bones'].items():
    eb=arm.edit_bones.new(name);eb.head=Vector(b['pivot'])
    eb.tail=Vector(b.get('tip',[.018,-.004,0]))
    if b['parent']:eb.parent=arm.edit_bones[b['parent']]
    eb.use_connect=False;eb.align_roll(Vector(b['axis']))
bpy.ops.object.mode_set(mode='OBJECT')
for name,b in data['bones'].items():
    axis=arm.bones[name].matrix_local.to_3x3()@Vector((0,0,1))
    assert axis.normalized().dot(Vector(b['axis']).normalized())>.9999,(name,'flex axis mismatch')
groups={name:ob.vertex_groups.new(name=name) for name in data['bones']}
for i,weights in enumerate(data['weights']):
    for name,w in weights.items():groups[name].add([i],w,'REPLACE')
mod=ob.modifiers.new('QA linear blend skin','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=False
for f in m.polygons:f.use_smooth=True
mat=bpy.data.materials.new('QA neutral matte');mat.diffuse_color=(.21,.26,.15,1);m.materials.append(mat)
def cpu_obj(name):
    return [Vector(tuple(map(float,l.split()[1:]))) for l in (D/(name+'.obj')).read_text().splitlines() if l.startswith('v ')]
report={}
for name,factor,frame in [('neutral',0,1),('relaxed',.25,11),('half',.5,21),('curl',1,41)]:
    for bone in rig.pose.bones:
        bone.rotation_mode='XYZ';bone.rotation_euler=(0,0,0)
        if bone.name!='palm':
            deg={'MCP':45,'PIP':60,'DIP':35,'CMC':20,'IP':35}[bone.name.split('.')[1]]
            bone.rotation_euler.z=math.radians(deg*factor)
        bone.keyframe_insert(data_path='rotation_euler',frame=frame,group=bone.name)
    bpy.context.scene.frame_set(frame);bpy.context.view_layer.update()
    ev=ob.evaluated_get(bpy.context.evaluated_depsgraph_get());em=ev.to_mesh()
    try:
        ref=cpu_obj(name);assert len(ref)==len(em.vertices)
        err=max((v.co-r).length for v,r in zip(em.vertices,ref))
        report[name]={'maxPositionDeltaM':err}
        assert err<2e-6,(name,err)
    finally:ev.to_mesh_clear()
bpy.context.scene.frame_start=1;bpy.context.scene.frame_end=41;bpy.context.scene.frame_set(1)
bpy.context.view_layer.objects.active=ob;ob.select_set(True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(dest))
(D/'blender-rig-parity.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(json.dumps(report))
