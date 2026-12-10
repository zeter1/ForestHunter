"""Pinned QA armature transfer and resumable matched renders (no production edits).

Default: original all-in-one workflow. Use --stage transfer first, then
--stage verify on the saved candidate, then --stage render --view ... --label ...
on the corresponding source/candidate blend. Each independent render writes a
unique evidence directory. Never overwrite an existing blend or report.
"""
import argparse, sys, ctypes, json, hashlib, uuid, math, struct
from datetime import datetime, timezone
from pathlib import Path

views = {
    'dorsal-neutral': ((-.25,.12,-.55), [(-.12,.1,-.25),(.18,-.15,-.12),(.08,.15,.15)], 1),
    'dorsal-end': ((-.25,.12,-.55), [(-.12,.1,-.25),(.18,-.15,-.12),(.08,.15,.15)], 41),
    'palmar-neutral': ((-.32,.19,.33), [(-.12,.1,.25),(.18,-.15,.12),(.08,.15,-.15)], 1),
}
p = argparse.ArgumentParser()
p.add_argument('directory', type=Path)
p.add_argument('--stage', choices=['all','preflight','transfer','verify','render','export','glb-check'], default='all')
p.add_argument('--view', choices=views)
p.add_argument('--label', choices=['baseline','candidate'])
p.add_argument('--glb', type=Path)
args = p.parse_args(sys.argv[sys.argv.index('--')+1:])
if (args.stage == 'render') != bool(args.view and args.label) or (args.stage != 'render' and (args.view or args.label)):
    p.error('--view and --label are required only for --stage render')
if (args.stage=='glb-check') != bool(args.glb):
    p.error('--glb is required only for --stage glb-check')
D = args.directory.resolve()
source = D.parent/'view-glove-b02-opposition-frames-20261209T161248594162Z'/'field-glove-rig-qa.blend'
base = D.parent/'view-glove-b02-thenar-fold-20261209T154749996538Z'/'topology.json'
dest = D/'field-glove-anatomy-relief-qa.blend'
parity_path = D/'blender-rig-parity.json'
SOURCE_SHA = '86ca97ef483d21890efd18199a0611fe2bda07167f87c837e8805951edf10cc0'
BASE_SHA = 'da42dce55c38a0806fc1144caa0afdcdafb64e3db569480dc0e483ddaa3f5d89'
CANDIDATE_SHA = '75be1075015c80a41b91128503a2fe6e839e5f320a3a0e31c7cfe21e4c3c1ab0'
CONTRACT_SHA = 'd993e6ea09119fbe701d2501006b3090c3377357e96bb3bc3fbe6ff7f882045f'
sha = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
def pinned():
    assert sha(source) == SOURCE_SHA
    assert sha(base) == BASE_SHA
    assert sha(D/'topology.json') == CANDIDATE_SHA
    assert sha(D/'rig-contract.json') == CONTRACT_SHA
pinned()
contract = json.loads((D/'rig-contract.json').read_text())
assert contract['sourceSHA256'] == CANDIDATE_SHA
assert list(contract['states']) == ['neutral','phase-025','phase-050','phase-075','phase-100','legacy-end']
data = json.loads((D/'topology.json').read_text())
baseline = json.loads(base.read_text())
assert all(data[k] == baseline[k] for k in ('faces','weights','bones'))
assert len(data['vertices'])==1145 and sum(len(f)-2 for f in data['faces'])==len(data['triangles'])==2286 and len(data['bones'])==16
assert all(len(state['vertices'])==1145 and all(len(q)==3 and all(math.isfinite(x) for x in q)
           for q in state['vertices']) for state in contract['states'].values())
assert all(abs(sum(w.values())-1)<1e-6 and 1<=len(w)<=4 and all(k in data['bones'] and 0<v<=1 for k,v in w.items())
           for w in data['weights'])

def inspect_glb(path):
    # Structural checks only: no claim of Blender, runtime or GPU parity.
    raw=path.read_bytes()
    assert len(raw)>=20 and raw[:4]==b'glTF'
    version,total=struct.unpack_from('<II',raw,4)
    assert version==2 and total==len(raw)
    offset=12; chunks=[]
    while offset<len(raw):
        assert offset+8<=len(raw)
        size,kind=struct.unpack_from('<II',raw,offset); offset+=8
        assert size%4==0 and offset+size<=len(raw)
        chunks.append((kind,raw[offset:offset+size])); offset+=size
    assert len(chunks)==2 and chunks[0][0]==0x4e4f534a and chunks[1][0]==0x004e4942
    g=json.loads(chunks[0][1].decode('utf-8'))
    assert g['asset']['version']=='2.0'
    assert len(g['buffers'])==1 and 'uri' not in g['buffers'][0]
    assert 0<=len(chunks[1][1])-g['buffers'][0]['byteLength']<=3
    for v in g.get('bufferViews',[]):
        assert v['buffer']==0 and 0<=v.get('byteOffset',0)<=g['buffers'][0]['byteLength']
        assert 0<v['byteLength']<=g['buffers'][0]['byteLength']-v.get('byteOffset',0)
    acc=g['accessors']; nodes=g['nodes']; skins=g['skins']
    def read_acc(i):
        a=acc[i]
        assert 'sparse' not in a and 'bufferView' in a
        v=g['bufferViews'][a['bufferView']]
        n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        code,width={5121:('B',1),5123:('H',2),5125:('I',4),5126:('f',4)}[a['componentType']]
        size=n*width
        stride=v.get('byteStride',size)
        begin=a.get('byteOffset',0)
        assert a['count']>0 and stride>=size and begin>=0
        assert begin+(a['count']-1)*stride+size<=v['byteLength']
        start=v.get('byteOffset',0)+begin
        fmt='<'+code*n
        rows=[struct.unpack_from(fmt,chunks[1][1],start+k*stride) for k in range(a['count'])]
        assert all(math.isfinite(x) for r in rows for x in r)
        if a.get('normalized',False):
            divisor={5121:255,5123:65535}[a['componentType']]
            rows=[tuple(x/divisor for x in r) for r in rows]
        return rows
    assert len(skins)==1 and len(skins[0]['joints'])==16 and len(set(skins[0]['joints']))==16
    joints=skins[0]['joints']
    assert all(0<=j<len(nodes) for j in joints)
    assert {nodes[j].get('name') for j in joints}==set(data['bones'])
    ib=acc[skins[0]['inverseBindMatrices']]
    assert ib['count']==16 and ib['type']=='MAT4' and ib['componentType']==5126
    read_acc(skins[0]['inverseBindMatrices'])
    skinned=[n for n in nodes if n.get('skin')==0 and 'mesh' in n]
    assert len(skinned)==1
    mesh=g['meshes'][skinned[0]['mesh']]
    tris=verts=0
    for prim in mesh['primitives']:
        assert prim.get('mode',4)==4
        a=prim['attributes']
        assert {'POSITION','NORMAL','JOINTS_0','WEIGHTS_0'}<=set(a)
        pos,norm,jnt,w=[acc[a[k]] for k in ('POSITION','NORMAL','JOINTS_0','WEIGHTS_0')]
        assert pos['type']==norm['type']=='VEC3' and jnt['type']==w['type']=='VEC4'
        assert pos['componentType']==norm['componentType']==5126
        assert jnt['componentType'] in (5121,5123) and not jnt.get('normalized',False)
        assert w['componentType']==5126 or (w['componentType'] in (5121,5123) and w.get('normalized',False))
        assert pos['count']==norm['count']==jnt['count']==w['count']>0
        idx=acc[prim['indices']]
        assert idx['type']=='SCALAR' and idx['componentType'] in (5121,5123,5125) and idx['count']%3==0
        read_acc(a['POSITION']); read_acc(a['NORMAL'])
        joint_values=read_acc(a['JOINTS_0']); weight_values=read_acc(a['WEIGHTS_0'])
        assert all(0<=j<16 for row in joint_values for j in row)
        assert all(all(0<=x<=1 for x in row) and abs(sum(row)-1)<=.002 for row in weight_values)
        assert all(0<=x[0]<pos['count'] for x in read_acc(prim['indices']))
        tris+=idx['count']//3; verts+=pos['count']
    assert tris==2286
    expected=set()
    for b in data['bones']:
        rotations=[st['localWorldRotations'][b] for st in contract['states'].values()]
        if any(max(abs(a-z) for row0,row1 in zip(rotations[0],r) for a,z in zip(row0,row1))>1e-5 for r in rotations[1:]):
            expected.add(b)
    animated=set()
    for anim in g.get('animations',[]):
        for ch in anim['channels']:
            t=ch['target']
            if t.get('path')=='rotation' and t.get('node') in joints:
                sampler=anim['samplers'][ch['sampler']]
                inp,out=acc[sampler['input']],acc[sampler['output']]
                assert inp['type']=='SCALAR' and inp['componentType']==5126 and inp['count']>0
                assert out['type']=='VEC4' and out['componentType']==5126
                assert out['count']==inp['count']*(3 if sampler.get('interpolation')=='CUBICSPLINE' else 1)
                ts=read_acc(sampler['input']); qs=read_acc(sampler['output'])
                assert all(a[0]<b[0] for a,b in zip(ts,ts[1:]))
                keys=qs[1::3] if sampler.get('interpolation')=='CUBICSPLINE' else qs
                assert all(abs(sum(x*x for x in q)-1)<1e-3 for q in keys)
                animated.add(nodes[t['node']]['name'])
    assert expected and expected<=animated,(expected,animated)
    return {'status':'PASS','scope':'GLB structural checks only','sha256':sha(path),'bytes':len(raw),
            'triangles':tris,'exportedVertices':verts,'skins':1,'joints':16,'animationCount':len(g['animations']),
            'animatedExpectedBones':sorted(expected),'animatedRotationBones':sorted(animated),
            'BlenderCPUParity':'separate','ThreeJSRuntime':'NOT RUN','GPU':'NOT RUN'}

if args.stage=='preflight':
    print(json.dumps({'status':'PASS','sourceRigSHA256':SOURCE_SHA,'baselineSHA256':BASE_SHA,
          'candidateSHA256':CANDIDATE_SHA,'contractSHA256':CONTRACT_SHA,'states':list(contract['states']),
          'candidateBlendExists':dest.exists(),'parityRecordExists':parity_path.exists()},indent=2))
    sys.exit(0)
if args.stage=='glb-check':
    print(json.dumps(inspect_glb(args.glb.resolve()),indent=2))
    sys.exit(0)
import bpy
from mathutils import Vector
candidate_open = args.stage in ('verify','export') or (args.stage == 'render' and args.label == 'candidate')
assert Path(bpy.data.filepath).resolve() == (dest if candidate_open else source)
scene = bpy.context.scene
ob = bpy.data.objects['Thenar Fold glove QA']
rig = bpy.data.objects['QA hand rig']
assert len(ob.data.vertices) == len(data['vertices']) == 1145 and len(rig.data.bones) == 16
assert list(tuple(f.vertices) for f in ob.data.polygons) == [tuple(f) for f in data['faces']]
assert len(ob.modifiers) == 1 and ob.modifiers[0].object == rig and not ob.modifiers[0].use_deform_preserve_volume
assert set(b.name for b in rig.data.bones) == set(data['bones'])
for name,b in data['bones'].items():
    bone=rig.data.bones[name]
    assert (bone.parent.name if bone.parent else None) == b['parent']
    assert (bone.head_local-Vector(b['pivot'])).length < 2e-6
    assert (bone.tail_local-Vector(b.get('tip',[.018,-.004,0]))).length < 2e-6
for i,v in enumerate(ob.data.vertices):
    assert set(ob.vertex_groups[g.group].name for g in v.groups) == set(data['weights'][i])
    for g in v.groups:
        assert abs(g.weight-data['weights'][i][ob.vertex_groups[g.group].name]) < 1e-6
def check_coords(coords):
    assert all((v.co-Vector(q)).length < 1e-8 for v,q in zip(ob.data.vertices,coords))
check_coords((data if candidate_open else baseline)['vertices'])
old = [Vector(q) for q in baseline['vertices']]
def assign(coords):
    for v,q in zip(ob.data.vertices,coords): v.co=Vector(q)
    ob.data.update()
    bpy.context.view_layer.update()
def check_parity():
    parity={}
    for j,(name,state) in enumerate(contract['states'].items()):
        frame=1+j*10
        scene.frame_set(frame)
        bpy.context.view_layer.update()
        ev=ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        em=ev.to_mesh()
        try:
            assert len(em.vertices)==len(state['vertices'])==1145
            err=max((v.co-Vector(q)).length for v,q in zip(em.vertices,state['vertices']))
        finally:
            ev.to_mesh_clear()
        parity[name]={'frame':frame,'maxPositionDeltaM':err,'pass':err<2e-6}
    assert all(v['pass'] for v in parity.values()),parity
    scene.frame_set(1)
    return parity
def exclusive_json(path, value):
    with path.open('x',encoding='utf-8') as f: json.dump(value,f,indent=2)
def parity_record(parity):
    pinned()
    return {'states':parity,'sourceUnchanged':True,'newRigSHA256':sha(dest),
            'candidateTopologySHA256':CANDIDATE_SHA,'contractSHA256':sha(D/'rig-contract.json')}
def verify_record():
    record=json.loads(parity_path.read_text())
    assert record['sourceUnchanged'] and record['newRigSHA256']==sha(dest)
    assert record.get('candidateTopologySHA256')==CANDIDATE_SHA
    assert record.get('contractSHA256')==sha(D/'rig-contract.json')
    assert list(record['states'])==list(contract['states'])
    assert all(s['pass'] and s['maxPositionDeltaM']<2e-6 and s['frame']==1+j*10
               for j,s in enumerate(record['states'].values()))
if args.stage in ('all','transfer'):
    assert not dest.exists() and not parity_path.exists(), 'Use verify if the blend was already saved.'
    if args.stage=='all':
        assert not (D/'blender-render-report.json').exists()
        assert not any((D/('blender-'+v+'-'+label+'.png')).exists() for v in views for label in ('baseline','candidate'))
    assign(data['vertices'])
    parity=check_parity()
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(dest))
    exclusive_json(parity_path,parity_record(parity))
    print('PARITY',parity,flush=True)
elif args.stage=='verify':
    parity=check_parity()
    if parity_path.exists(): verify_record()
    else: exclusive_json(parity_path,parity_record(parity))
    print('REOPENED PARITY',parity,flush=True)
elif candidate_open:
    verify_record()
    if args.stage=='export':
        parity=check_parity()
        stamp=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
        out=D/('glb-qa-'+stamp+'-'+uuid.uuid4().hex[:8])
        out.mkdir(exist_ok=False)
        target=out/'field-glove-anatomy-relief-qa.glb'
        # No production import, no edits or save to the original blend.
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True);rig.select_set(True)
        bpy.context.view_layer.objects.active=ob
        available=set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
        opts={'filepath':str(target),'export_format':'GLB','use_selection':True,
              'export_skins':True,'export_animations':True,'export_yup':True,
              'export_force_sampling':True,'export_frame_range':True}
        assert set(opts)<=available,sorted(set(opts)-available)
        if 'export_animation_mode' in available: opts['export_animation_mode']='ACTIONS'
        elif 'export_nla_strips' in available: opts['export_nla_strips']=False
        exclusive_json(out/'export-plan.json',{'options':opts,'sourceRigSHA256':sha(dest),
                       'scriptSHA256':sha(Path(__file__)),'scope':'QA only; legacy endpoint is not a production clip'})
        try:
            assert bpy.ops.export_scene.gltf(**opts)=={'FINISHED'}
            result=inspect_glb(target)
            result['reopenedParity']=parity
            exclusive_json(out/'export-results.json',result)
        except Exception as exc:
            exclusive_json(out/'export-results.json',{'status':'FAIL','error':repr(exc),
                           'glbExists':target.exists(),'sha256':sha(target) if target.exists() else None})
            raise
        pinned();verify_record()
        print('GLB QA EVIDENCE',out,flush=True)

class Mem(ctypes.Structure):
    _fields_=[('length',ctypes.c_ulong),('load',ctypes.c_ulong)]+[(s,ctypes.c_ulonglong) for s in ['total','avail','totalPage','availPage','totalVirtual','availVirtual','availExt']]
def memory():
    m=Mem()
    m.length=ctypes.sizeof(Mem)
    assert ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m))
    return m.avail//1024
def render_jobs():
    mat=ob.data.materials[0]
    mat.use_nodes=True
    bs=mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(.24,.26,.23,1)
    bs.inputs['Roughness'].default_value=.85
    center=sum(old,Vector())/len(old)
    def aim(o,q): o.rotation_euler=(Vector(q)-o.location).to_track_quat('-Z','Y').to_euler()
    camdata=bpy.data.cameras.new('Anatomy matched QA camera')
    cam=bpy.data.objects.new('Anatomy matched QA camera',camdata)
    scene.collection.objects.link(cam)
    scene.camera=cam
    camdata.type='ORTHO'
    camdata.ortho_scale=.285
    lights=[]
    for name,power,size in [('Key',3,.20),('Fill',1.5,.18),('Rim',2,.18)]:
        dt=bpy.data.lights.new(name,'AREA')
        dt.energy=power
        dt.shape='DISK'
        dt.size=size
        o=bpy.data.objects.new(name,dt)
        scene.collection.objects.link(o)
        lights.append(o)
    scene.world.color=(.2,.2,.2)
    scene.render.engine='CYCLES'
    scene.cycles.device='CPU'
    scene.cycles.samples=8
    scene.cycles.use_denoising=True
    scene.render.threads_mode='FIXED'
    scene.render.threads=1
    scene.render.resolution_x=400
    scene.render.resolution_y=400
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.film_transparent=False
    scene.view_settings.view_transform='AgX'
    out=D
    if args.stage=='render':
        stamp=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
        out=D/('render-'+args.view+'-'+args.label+'-'+stamp+'-'+uuid.uuid4().hex[:8])
        out.mkdir(exist_ok=False)
    jobs=[(args.view,args.label)] if args.stage=='render' else [(v,l) for v in views for l in ('baseline','candidate')]
    report={}
    for view,label in jobs:
        camdelta,lightdeltas,frame=views[view]
        cam.location=center+Vector(camdelta)
        aim(cam,center)
        for o,delta in zip(lights,lightdeltas):
            o.location=center+Vector(delta)
            aim(o,center)
        key=view+'-'+label
        avail=memory()
        item={'freeKiB':avail,'status':'NOT RUN','frame':frame,'view':view,'label':label,
              'topologySHA256':BASE_SHA if label=='baseline' else CANDIDATE_SHA,
              'sourceRigSHA256':SOURCE_SHA,'candidateRigSHA256':sha(dest) if dest.exists() else None,
              'scriptSHA256':sha(Path(__file__))}
        report[key]=item
        if avail<1500000:
            item['status']='BLOCKED'
            print('RENDER RESOURCE GATE',key,avail,flush=True)
        else:
            if args.stage=='all': assign(old if label=='baseline' else data['vertices'])
            scene.frame_set(frame)
            bpy.context.view_layer.update()
            target=out/('blender-'+key+'.png')
            assert not target.exists()
            scene.render.filepath=str(target)
            bpy.ops.render.render(write_still=True)
            assert target.is_file() and target.stat().st_size>0
            item.update(status='PASS',path=target.name,imageSHA256=sha(target))
            print('RENDER PASS',key,flush=True)
        exclusive_json(out/('blender-'+key+'-report.json'),item)
    exclusive_json(out/'blender-render-report.json',report)
    pinned()
    if dest.exists() and parity_path.exists(): verify_record()
    print('RENDER EVIDENCE',out,flush=True)
if args.stage in ('all','render'): render_jobs()
pinned()
print('DONE',args.stage,flush=True)
