"""Real Blender LBS armature from pinned QA mesh and explicit pose-local rotations."""
import bpy, json, hashlib, sys, math
from pathlib import Path
from mathutils import Vector, Matrix
D=Path(sys.argv[sys.argv.index('--')+1]).resolve()
assert D.name.startswith('view-glove-b02-opposition-frames-')
dest=D/'field-glove-rig-qa.blend';assert not dest.exists()
contract=json.loads((D/'rig-contract.json').read_text())
src=Path(contract['source']);assert hashlib.sha256(src.read_bytes()).hexdigest()==contract['sourceSHA256']
data=json.loads(src.read_text())
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
m=bpy.data.meshes.new('Thenar Fold indexed QA mesh');m.from_pydata(data['vertices'],[],data['faces']);m.update()
ob=bpy.data.objects.new('Thenar Fold glove QA',m);bpy.context.collection.objects.link(ob)
arm=bpy.data.armatures.new('QA hand armature');rig=bpy.data.objects.new('QA hand rig',arm);bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True);rig.show_in_front=True
bpy.ops.object.mode_set(mode='EDIT')
for name,b in data['bones'].items():
    eb=arm.edit_bones.new(name);eb.head=Vector(b['pivot']);eb.tail=Vector(b.get('tip',[.018,-.004,0]))
    if b['parent']:eb.parent=arm.edit_bones[b['parent']]
    eb.use_connect=False;eb.align_roll(Vector(b['axis']))
bpy.ops.object.mode_set(mode='OBJECT')
groups={name:ob.vertex_groups.new(name=name) for name in data['bones']}
for i,weights in enumerate(data['weights']):
    for name,w in weights.items():groups[name].add([i],w,'REPLACE')
mod=ob.modifiers.new('QA linear blend skin','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=False
for f in m.polygons:f.use_smooth=True
mat=bpy.data.materials.new('QA neutral matte');mat.diffuse_color=(.21,.26,.15,1);m.materials.append(mat)
report={}
for j,(name,state) in enumerate(contract['states'].items()):
    frame=1+j*10
    for bone in rig.pose.bones:
        rest=bone.bone.matrix_local.to_3x3()
        rot=Matrix(state['localWorldRotations'][bone.name])
        bone.rotation_mode='QUATERNION'
        bone.rotation_quaternion=(rest.inverted()@rot@rest).to_quaternion()
        bone.keyframe_insert(data_path='rotation_quaternion',frame=frame,group=bone.name)
    bpy.context.scene.frame_set(frame);bpy.context.view_layer.update()
    ev=ob.evaluated_get(bpy.context.evaluated_depsgraph_get());em=ev.to_mesh()
    try:
        ref=state['vertices'];assert len(ref)==len(em.vertices)
        err=max((v.co-Vector(r)).length for v,r in zip(em.vertices,ref))
        report[name]={'frame':frame,'maxPositionDeltaM':err,'pass':err<2e-6}
    finally:ev.to_mesh_clear()
assert all(x['pass'] for x in report.values()),report
scene=bpy.context.scene;scene.frame_start=1;scene.frame_end=51;scene.frame_set(1)
bpy.context.view_layer.objects.active=ob;ob.select_set(True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(dest))
with (D/'blender-rig-parity.json').open('x') as q:json.dump(report,q,indent=2)
print('BLENDER PARITY',json.dumps(report))
