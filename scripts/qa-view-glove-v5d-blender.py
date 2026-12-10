"""QA only: evaluate Blender preserve-volume skinning and scoped new poses.
Does not save changes to the input .blend. Outputs exclusively to a new folder.
"""
import bpy, json, math, sys
from pathlib import Path
from datetime import datetime, timezone
D=Path(sys.argv[sys.argv.index('--')+1]).resolve()
assert D.name.startswith('view-glove-candidate-v5d-')
out=D/('blender-skin-study-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ'))
out.mkdir(exist_ok=False)
rig=bpy.data.objects['QA hand rig']; ob=bpy.data.objects['V5 QA glove']; mod=ob.modifiers['QA linear blend skin']
rig.animation_data_clear()
angles={'MCP':45,'PIP':60,'DIP':35,'CMC':20,'IP':35}
def evaluate(factor,mode,extra=None,digit=None):
    mod.use_deform_preserve_volume=mode=='DQS'
    for b in rig.pose.bones:
        b.rotation_mode='XYZ'; b.rotation_euler=(0,0,0)
        if b.name!='palm' and (digit is None or b.name.startswith(digit+'.')):
            b.rotation_euler.z=math.radians(angles[b.name.split('.')[1]]*factor)
        if extra and b.name in extra:
            for i,a in enumerate(extra[b.name]):b.rotation_euler[i]+=math.radians(a)
    bpy.context.view_layer.update()
    ev=ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); m=ev.to_mesh()
    try:return [list(v.co) for v in m.vertices]
    finally:ev.to_mesh_clear()
report={}
for mode in ('LBS','DQS'):
    report[mode]={str(f):evaluate(f,mode) for f in [0,.1,.2,.25,.3,.4,.5,.6,.7,.8,.9,1]}
    for digit in ['little','ring','middle','index','thumb']:
        report[mode]['isolated-'+digit]=evaluate(1,mode,digit=digit)
    # Exploratory, not anatomically calibrated opposition (local x and y plus flex).
    for f in [.25,.5,1.]:
        report[mode]['opposition-'+str(f)]=evaluate(.5,mode,{'thumb.CMC':(f*15,f*30,0)})
    report[mode]['wrist-20']=evaluate(.5,mode,{'palm':(0,0,20)})
(out/'evaluated-poses.json').open('x',encoding='utf8').write(json.dumps(report,separators=(',',':')))
print('POSE_STUDY='+str(out))
