"""QA-only bounded thumb rest-frame reconstruction."""
import copy,hashlib,json,math,sys
from pathlib import Path
from datetime import datetime,timezone
from PIL import Image,ImageDraw
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation
R=Path(__file__).resolve().parents[1];Q=R/'qa-output'
P=Q/'view-glove-b02-mcp-transition-20261209T145501997162Z'/'topology.json'
h=hashlib.sha256(P.read_bytes()).hexdigest()
assert h=='014f60fff05a43f72c352fa8470697b1d30376567c6901f3e957d8b6666035e1'
d=json.loads(P.read_text());candidate=copy.deepcopy(d)
V,F,T,tags=[d[k] for k in ('vertices','faces','triangles','vertexTags')]
source=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(source.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
unit=lambda x:np.asarray(x)/np.linalg.norm(x)
A=np.array(V);tri=np.array(T)
ids=np.array([i for i,t in enumerate(tags) if t=='thumb'])
assert list(ids)==list(range(988,1145))
assert T[193]==[99,135,101] and T[1974]==[994,995,137]
B=d['bones']; b=B['thumb.CMC']; p=np.array(b['pivot']); l=unit(np.array(b['tip'])-p); f=unit(b['axis'])
def rotation(axis,deg):return Rotation.from_rotvec(unit(axis)*math.radians(deg)).as_matrix()
def smooth(x):x=np.clip(x,0,1);return x*x*(3-2*x)
twist=-35.; swing=6.
out=Q/('view-glove-b02-thumb-rest-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
plan={'inputSHA256':h,'hypothesis':'Rest thumb pad and parallel MCP/IP axes too aligned with palm. Remodel cross sections and their flex planes instead of compensating solely at CMC.','engineeringTrial':{'restAxialDeg':twist,'restVolarSwingDeg':swing},'fixed':'palm vertices, first thumb ring, other digit vertices/bones, all weights, indexed topology, CMC historical flex/cross axes','sources':['PMID 28888568 abstract','PMID 30068246 abstract','NBK580533 full text','PMC3940763 Fig 1 visual reference'],'acceptance':'zero historical nonincident contacts and severe compression; separately assess opposition with constrained coupled CMC and active MCP/IP; reject if regression. No clinical ROM transfer.'}
(out/'plan.json').write_text(json.dumps(plan,indent=2))
C=A.copy()
for j in range(1,13):
    ring=ids[j*12:(j+1)*12]; w=smooth(j/5)
    C[ring]=p+(A[ring]-p)@(rotation(f,swing*w)@rotation(l,twist*w)).T
M=rotation(f,swing)@rotation(l,twist)
C[ids[-1]]=p+M@(A[ids[-1]]-p)
candidate['vertices']=C.tolist()
for k in ('thumb.MCP','thumb.IP'):
    q=candidate['bones'][k]
    for field in ('pivot','tip'):q[field]=(p+M@(np.asarray(q[field])-p)).tolist()
    for field in ('axis','longitudinal'):q[field]=(M@np.asarray(q[field])).tolist()
candidate['bones']['thumb.CMC']['tip']=candidate['bones']['thumb.MCP']['pivot']
assert candidate['weights']==d['weights'] and candidate['faces']==F and candidate['triangles']==T
assert np.array_equal(C[:988],A[:988]) and np.array_equal(C[988:1000],A[988:1000])
(out/'topology.json').write_text(json.dumps(candidate))
edges=sorted({tuple(sorted((a,b))) for face in F for a,b in zip(face,face[1:]+face[:1])})
E=np.array(edges)
def lengths(v):return np.linalg.norm(v[E[:,0]]-v[E[:,1]],axis=1)
def areas(v):return .5*np.linalg.norm(np.cross(v[tri[:,1]]-v[tri[:,0]],v[tri[:,2]]-v[tri[:,0]]),axis=1)
base=areas(C);restE=lengths(C)
ns.update(V=C.tolist(),F=F,T=T,tags=tags,base=base.tolist())
def evaluate(v):
    a=ns['analyze']([tuple(q) for q in v]);ar=areas(v)/base
    a.update(maxStretch=float(max(lengths(v)/restE)),minAreaRatio=float(min(ar)))
    return a
digits=['little','ring','middle','index','thumb']
def allf(f):return dict.fromkeys(digits,f)
poses=[(f'curl-{i}',allf(i/10),0) for i in range(11)]+[('relaxed',allf(.25),0)]+[(k,{k:1},0) for k in digits]+[(f'dense-{i}',allf(i/100),0) for i in range(91,100)]+[(f'stress-{i}',{'thumb':.5},i) for i in [-10,-11,-12,-13,-13.25,-13.5,-13.75,-14,-14.25,-14.5,-14.75,-15,15]]+[('index-thumb',{'index':.7,'thumb':.7},0),('little-ring',{'little':1,'ring':1},0),('asymmetric',{'little':1,'ring':.8,'middle':.6,'index':.35,'thumb':.5},0),('mixed-positive',{'index':.7,'thumb':.5},15)]
old=json.loads((P.parent/'results.json').read_text())['cases']['candidate']
assert set(old)=={k for k,_,_ in poses}
rec={}
for k,fac,ang in poses:
    v=np.array(pose(candidate,fac,ang));rec[k]=evaluate(v)
    if k in digits:rec[k]['otherDigitMaxMM']=max(np.linalg.norm(v[i]-C[i])*1000 for i,t in enumerate(tags) if t not in ('palm',k))
    if rec[k]['contacts'] or rec[k]['compressedTriangles']:print('REGRESSION',k,rec[k]['contacts'],len(rec[k]['compressedTriangles']),flush=True)
land=json.loads((Q/'view-glove-b02-cmc-landmarks-20261209T143203689433Z'/'landmarks.json').read_text())
pads={k:np.array(v['triangles']) for k,v in land['padDefinitions'].items()}
def pad(v,k):
    t=v[tri[pads[k]]]; n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);w=np.linalg.norm(n,axis=1)
    return (t.mean(axis=1)*w[:,None]).sum(0)/w.sum(),unit(n.sum(0))
def score(v):
    a,n=pad(v,'thumb');b,m=pad(v,'index');q=unit(b-a)
    return dict(centroidDistanceMM=float(np.linalg.norm(b-a)*1000),normalDot=float(n@m),thumbFacingIndex=float(n@q),indexFacingThumb=float(-m@q),thumbNormal=n.tolist())
B=candidate['bones']; keys=list(B);W=np.array([[w.get(k,0) for k in keys] for w in candidate['weights']])
vh=np.column_stack([C,np.ones(len(C))])
lnew=unit(np.array(B['thumb.CMC']['tip'])-p);cross=unit(np.cross(l,f))
def rot(axis,p,deg):return np.asarray(ns['transform'](list(axis),p,float(deg)))
def skin(x):
    flex,add,axial,mcp,ip,idx=x; mats={'palm':np.eye(4)}
    for k,b in B.items():
        if k=='palm':continue
        digit,j=k.split('.');p0=b['pivot']
        if k=='thumb.CMC':L=rot(f,p0,flex)@rot(cross,p0,add)@rot(lnew,p0,axial)
        else:
            deg=mcp if k=='thumb.MCP' else ip if k=='thumb.IP' else idx*{'MCP':45,'PIP':60,'DIP':35}.get(j,0) if digit=='index' else 0
            L=rot(b['axis'],p0,deg)
        mats[k]=mats[b['parent']]@L
    return np.einsum('vb,bvi->vi',W,np.einsum('bij,vj->bvi',np.stack([mats[k][:3] for k in keys]),vh))
control=np.max(np.abs(skin([10,-15,0,22.5,17.5,.7])-np.array(pose(candidate,{'thumb':.5,'index':.7},-15))))
assert control<1e-10
seed=np.array([20,-15,-15,20,15,.7])
def residual(x):
    v=skin(x);a,n=pad(v,'thumb');b,m=pad(v,'index')
    return np.r_[(a-b-m*.007)*1000,(n+m)*18,(x[:5]-seed[:5])*.06,(x[5]-.7)*2]
opt=least_squares(residual,seed,bounds=([-10,-50,-45,5,5,.45],[55,25,25,55,50,1]),max_nfev=80)
path=[]
for t in np.linspace(0,1,21):
    v=skin(opt.x*t);a=evaluate(v);a.update(score(v),t=float(t));path.append(a)
    if a['contacts'] or t in (0,1):print('OPPOSITION',float(t),a['contacts'],a['centroidDistanceMM'],a['normalDot'],flush=True)
def obj(name,v):
    with (out/(name+'.obj')).open('x') as fp:
        for q in v:fp.write('v %.9f %.9f %.9f\n'%tuple(q))
        for face in F:fp.write('f '+' '.join(str(i+1) for i in face)+'\n')
for name,fac in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:obj(name,pose(candidate,allf(fac)))
obj('opposition',skin(opt.x))
sheet=Image.new('RGB',(1200,1290),(20,25,30));dr=ImageDraw.Draw(sheet)
for row,(name,v) in enumerate([('MCP Transition rest',A),('Thumb rest reconstruction',C),('New fitted opposition / diagnostic',skin(opt.x))]):
    for col,(label,view) in enumerate([('PALM',(0,0,1)),('OBLIQUE',(-.32,.19,.33)),('SIDE',(0,1,.05))]):
        im=ns['render']([tuple(q) for q in v],F,view,False);x=col*400;y=row*430
        sheet.paste(im,(x,y+30));dr.text((x+8,y+7),name+' | '+label,fill='white')
sheet.save(out/'matched-cpu.png')
r={'plan':plan,'outputSHA256':hashlib.sha256((out/'topology.json').read_bytes()).hexdigest(),'changedVertices':int(np.count_nonzero(np.linalg.norm(C-A,axis=1)>1e-12)),'maxDisplacementMM':float(np.max(np.linalg.norm(C-A,axis=1))*1000),'restAreaRatioMin':float(min(base/areas(A))),'restPadBefore':score(A),'restPadAfter':score(C),'historical':rec,'historicalPass':all(not a['contacts'] and not a['compressedTriangles'] for a in rec.values()),'oppositionParameters':opt.x.tolist(),'oppositionControlMaxDeltaM':float(control),'oppositionPath':path,'oppositionPass':False,'limits':'No continuous collision proof; pad centroid is not surface gap; no clinical calibration. Candidate not accepted automatically.'}
assert hashlib.sha256(P.read_bytes()).hexdigest()==h
(out/'results.json').write_text(json.dumps(r,indent=2))
print('RESULT',json.dumps({k:r[k] for k in ('changedVertices','maxDisplacementMM','restAreaRatioMin','restPadBefore','restPadAfter','historicalPass','oppositionParameters','outputSHA256')}),flush=True)
print('CURL',rec['curl-10']['contacts'],len(rec['curl-10']['compressedTriangles']),rec['curl-10']['maxStretch'],'OPPOSITION FINAL',path[-1]['contacts'],path[-1]['maxStretch'],flush=True)
