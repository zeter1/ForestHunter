"""Matched diagnostic Cycles renders of the actual evaluated armature, not imported posed OBJs."""
import bpy,sys,ctypes,json
from pathlib import Path
from mathutils import Vector
D=Path(sys.argv[sys.argv.index('--')+1]).resolve()
class Mem(ctypes.Structure):
    _fields_=[('length',ctypes.c_ulong),('load',ctypes.c_ulong)]+[(s,ctypes.c_ulonglong) for s in ['total','avail','totalPage','availPage','totalVirtual','availVirtual','availExt']]
def memory():
    m=Mem();m.length=ctypes.sizeof(Mem);assert ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m));return m.avail//1024
scene=bpy.context.scene
ob=bpy.data.objects['Thenar Fold glove QA']
rig=bpy.data.objects['QA hand rig']
mat=ob.data.materials[0];mat.use_nodes=True
bs=mat.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(.24,.26,.23,1);bs.inputs['Roughness'].default_value=.85
center=sum((v.co for v in ob.data.vertices),Vector())/len(ob.data.vertices)
def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
camdata=bpy.data.cameras.new('Matched QA camera');cam=bpy.data.objects.new('Matched QA camera',camdata);scene.collection.objects.link(cam);scene.camera=cam
cam.location=center+Vector((-.32,.19,.33));aim(cam,center);camdata.type='ORTHO';camdata.ortho_scale=.285
for name,delta,power,size in [('Key',(-.12,.1,.25),3,.20),('Fill',(.18,-.15,.12),1.5,.18),('Rim',(.08,.15,-.15),2,.18)]:
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.shape='DISK';data.size=size
    o=bpy.data.objects.new(name,data);scene.collection.objects.link(o);o.location=center+Vector(delta);aim(o,center)
scene.world.color=(.2,.2,.2);scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=8;scene.cycles.use_denoising=True
scene.render.threads_mode='FIXED';scene.render.threads=1
scene.render.resolution_x=400;scene.render.resolution_y=400;scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False
scene.view_settings.view_transform='AgX'
report={}
for label,frame in [('neutral',1),('legacy-end',51),('phased-end',41)]:
    avail=memory();report[label]={'frame':frame,'freeKiB':avail,'status':'NOT RUN'}
    if avail<1500000:break
    target=D/('blender-matte-'+label+'.png');assert not target.exists()
    scene.frame_set(frame);scene.render.filepath=str(target)
    bpy.ops.render.render(write_still=True)
    report[label]['status']='PASS';report[label]['path']=target.name
with (D/'blender-matte-report.json').open('x') as q:json.dump(report,q,indent=2)
print('RENDER REPORT',json.dumps(report))
