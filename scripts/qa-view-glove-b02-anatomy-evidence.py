"""Lightweight anatomy QA evidence: OBJ parity, matched face lighting, material-point pairs."""
import sys
from pathlib import Path
R=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]).resolve()
source=(R/'scripts/qa-view-glove-b02-opposition-frames.py').read_text(encoding='utf8')
exec(compile('\n'.join(l for l in source[:source.index('plan=')].splitlines() if not l.startswith('out=Q/')),'<frames-prefix>','exec'))
previous=Q/'view-glove-b02-opposition-frames-20261209T161248594162Z'
candidate=json.loads((out/'topology.json').read_text())
for name,t in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:
    v0=pose(candidate,dict.fromkeys(['little','ring','middle','index','thumb'],t),0)
    with (out/(name+'.obj')).open('x') as q:
        q.writelines('v %.12f %.12f %.12f\n'%tuple(p) for p in v0)
        q.writelines('f '+' '.join(str(i+1) for i in f)+'\n' for f in F)
# Use same established face renderer, with mirrored light for dorsal view. Both rows identical lighting.
import inspect,ast
from PIL import Image,ImageDraw
s=(R/'scripts/validate-view-glove-v5.py').read_text()
fn=next(z for z in ast.parse(s).body if isinstance(z,ast.FunctionDef) and z.name=='render')
render_src=ast.get_source_segment(s,fn).replace('light=unit((-.35,.4,.85))','light=unit((-.35,.4,.85 if cam[2]>=0 else -.85))')
exec(compile(render_src,'<matched-lit-cpu>','exec'),ns)
sheet=Image.new('RGB',(1600,860),(20,25,30));dr=ImageDraw.Draw(sheet)
for row,(label,data) in enumerate([('Thenar Fold',d),('Anatomy relief',candidate)]):
    for col,(viewname,view,fac) in enumerate([('DORSAL',(-.25,.12,-.55),0),('BACK',(0,0,-1),0),('DORSAL HALF',(-.25,.12,-.55),.5),('DORSAL CURL',(-.25,.12,-.55),1)]):
        vv=pose(data,dict.fromkeys(['little','ring','middle','index','thumb'],fac),0)
        im=ns['render']([tuple(q) for q in vv],F,view,False);sheet.paste(im,(col*400,row*430+30));dr.text((col*400+5,row*430+7),label+' | '+viewname,fill='white')
sheet.save(out/'matched-cpu-dorsal-lit.png')
# Track the neutral ray endpoints by triangle barycentric coordinates, then move them with the rig.
# This is a material-point distance proxy, not guaranteed thickness along a material normal.
rig=json.loads((previous/'rig-contract.json').read_text())['states'];newrig=json.loads((out/'rig-contract.json').read_text())['states']
section=json.loads((P.parent/'section-audit.json').read_text())
def hits(v,px,py):
    a=v[tri]*1000;ab=a[:,1]-a[:,0];ac=a[:,2]-a[:,0]
    det=ab[:,0]*ac[:,1]-ab[:,1]*ac[:,0];valid=np.abs(det)>1e-10
    xx=px-a[:,0,0];yy=py-a[:,0,1]
    u=np.divide(xx*ac[:,1]-yy*ac[:,0],det,out=np.zeros_like(det),where=valid)
    w=np.divide(ab[:,0]*yy-ab[:,1]*xx,det,out=np.zeros_like(det),where=valid)
    ok=valid&(u>=-1e-9)&(w>=-1e-9)&(u+w<=1+1e-9)
    z=a[:,0,2]+u*ab[:,2]+w*ac[:,2]
    items=sorted((float(z[i]),int(i),[float(1-u[i]-w[i]),float(u[i]),float(w[i])]) for i in np.flatnonzero(ok))
    return [t for i,t in enumerate(items) if i==0 or t[0]-items[i-1][0]>1e-5]
report={}
for label,states in [('baseline',rig),('candidate',newrig)]:
    neutral=np.array(states['neutral']['vertices'])
    ref=[]
    for s in section['samples']:
        hh=hits(neutral,s['xMM'],s['yMM'])
        if len(hh)!=2:continue
        ref.append({'xMM':s['xMM'],'yMM':s['yMM'],'restSpanMM':hh[1][0]-hh[0][0],'triangles':[hh[0][1],hh[1][1]],'barycentric':[hh[0][2],hh[1][2]]})
    rr={}
    for name in ['neutral','phase-025','phase-050','phase-075','phase-100']:
        v=np.array(states[name]['vertices'])*1000; records=[]
        for r in ref:
            a,b=[np.array(w)@v[tri[i]] for i,w in zip(r['triangles'],r['barycentric'])]
            sep=float(np.linalg.norm(b-a))
            records.append({**r,'pointDistanceMM':sep,'ratio':sep/r['restSpanMM'],'vectorMM':(b-a).tolist()})
        rr[name]={'count':len(records),'minRatio':min(r['ratio'] for r in records),'maxRatio':max(r['ratio'] for r in records),'minRecord':min(records,key=lambda r:r['ratio']),'records':records}
    report[label]=rr
(out/'tracked-pair-diagnostics.json').open('x').write(json.dumps({'method':'Track neutral two-hit ray endpoints with fixed triangle barycentrics; 3D pair separation, not anatomical thickness/volume','results':report},indent=2))
for k,rr in report.items():print(k,[(name,round(a['minRatio'],4),round(a['maxRatio'],4)) for name,a in rr.items()],flush=True)
print('DONE',flush=True)
