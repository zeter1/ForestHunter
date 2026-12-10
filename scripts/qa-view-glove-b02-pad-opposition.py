"""B02 pad-oriented opposition: a bounded geometric target, not clinical ROM or final gameplay pose."""
import ast,copy,hashlib,json,math,sys,time
from pathlib import Path
from datetime import datetime,timezone
from PIL import Image,ImageDraw
import numpy as np
from scipy.optimize import least_squares
R=Path(__file__).resolve().parents[1];Q=R/'qa-output'
P=Q/'view-glove-b02-palm-sculpt-20261209T144703957091Z'/'topology.json'
h=hashlib.sha256(P.read_bytes()).hexdigest();assert h=='efcfbcf44fb9486588574ca5056f6f704b44beb7bbadc58e71087f48abd42b08'
d=json.loads(P.read_text());V,F,T,tags=[d[k] for k in ('vertices','faces','triangles','vertexTags')]
source=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(source.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
B=d['bones'];keys=list(B)
vh=np.column_stack([np.asarray(V),np.ones(len(V))])
W=np.array([[w.get(k,0) for k in keys] for w in d['weights']])
tri=np.asarray(T)
land=json.loads((Q/'view-glove-b02-cmc-landmarks-20261209T143203689433Z'/'landmarks.json').read_text())
pads={k:np.asarray(p['triangles']) for k,p in land['padDefinitions'].items()}
profile=json.loads((Q/'view-glove-b02-organic-verified-20261209T142957580951Z'/'topology.json').read_text())
pad_vertex_ids={i for ids in pads.values() for k in ids for i in T[k]}
assert all(V[i]==profile['vertices'][i] and d['weights'][i]==profile['weights'][i] for i in pad_vertex_ids)
# Exact geometric MC1 longitudinal axis, existing flex axis projected orthogonal to it.
unit=lambda x:np.asarray(x)/np.linalg.norm(x)
b=B['thumb.CMC'];l=unit(np.asarray(b['tip'])-b['pivot']);f=unit(np.asarray(b['axis'])-np.dot(b['axis'],l)*l);c=unit(np.cross(l,f))
def rot(axis,p,deg):return np.asarray(ns['transform'](list(axis),p,float(deg)))
def skin(x):
    flex,add,twist,mcp,ip,idx=x
    M={'palm':np.eye(4)}
    for k,b in B.items():
        if k=='palm':continue
        digit,j=k.split('.');p=b['pivot']
        if k=='thumb.CMC':
            # Intrinsic composition: twist around MC1, then cross, then flex in rest frame.
            L=rot(f,p,flex)@rot(c,p,add)@rot(l,p,twist)
        else:
            deg=mcp if k=='thumb.MCP' else ip if k=='thumb.IP' else idx*{'MCP':45,'PIP':60,'DIP':35}.get(j,0) if digit=='index' else 0
            L=rot(b['axis'],p,deg)
        M[k]=M[b['parent']]@L
    a=np.stack([M[k][:3,:] for k in keys])
    return np.einsum('vb,bvi->vi',W,np.einsum('bij,vj->bvi',a,vh))
def pad(v,k):
    t=v[tri[pads[k]]]
    n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);w=np.linalg.norm(n,axis=1)
    return (t.mean(axis=1)*w[:,None]).sum(axis=0)/w.sum(),unit(n.sum(axis=0))
def score(v):
    a,n=pad(v,'thumb');b,m=pad(v,'index');direction=unit(b-a)
    return {'centroidDistanceMM':float(np.linalg.norm(b-a)*1000),'normalDot':float(n@m),'thumbFacingIndex':float(n@direction),'indexFacingThumb':float(-m@direction),'thumbCenter':a.tolist(),'indexCenter':b.tolist(),'thumbNormal':n.tolist(),'indexNormal':m.tolist()}
seed=np.array([14,-15,0,31.5,24.5,.7])
# Controls: existing ordinary and historical cross composition are unchanged at zero twist.
ref=pose(d,{'thumb':.7,'index':.7},0)
control=float(np.max(np.linalg.norm(skin([14,0,0,31.5,24.5,.7])-np.asarray(ref),axis=1)))
assert control<1e-10
ref2=pose(d,{'thumb':.5,'index':.7},-15)
control2=float(np.max(np.linalg.norm(skin([10,-15,0,22.5,17.5,.7])-np.asarray(ref2),axis=1)))
assert control2<1e-10
out=Q/('view-glove-b02-pad-opposition-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
plan={'inputSHA256':h,'method':'Fit actual distal pad centroids and opposing normals using a coupled CMC frame, independent MCP/IP and index flex; verify path with unchanged SAT','targetGapMM':7,'engineeringBoundsNotROM':{'CMCflex':[-15,65],'CMCcross':[-75,35],'MC1twist':[-100,100],'MCP':[0,65],'IP':[0,55],'indexFactor':[.45,1]},'limits':'Proxy pads and engineering standoff, not measured anatomical axes/clinical ranges; no changes to bones, weights, production or historical -15 test. Discrete nonincident SAT.'}
(out/'plan.json').write_text(json.dumps(plan,indent=2))
def residual(x):
    v=skin(x);a,n=pad(v,'thumb');b,m=pad(v,'index')
    return np.r_[(a-b-m*.007)*1000,(n+m)*18,(x[:5]-seed[:5])*.025,(x[5]-.7)*2]
opt=least_squares(residual,seed,bounds=([-15,-75,-100,0,0,.45],[65,35,100,65,55,1]),max_nfev=100,ftol=1e-10,xtol=1e-10,gtol=1e-9)
x=opt.x;v0=d['vertices'];base=[ns['area'](v0,t) for t in T]
ns.update(V=v0,F=F,T=T,tags=tags,base=base)
edges={tuple(sorted((a,b))) for face in F for a,b in zip(face,face[1:]+face[:1])}
def evaluate(q):
    v=skin(q);vs=[tuple(p) for p in v];a=ns['analyze'](vs)
    a.update(score(v))
    a['maxStretch']=max(math.dist(v[i],v[j])/math.dist(V[i],V[j]) for i,j in edges)
    return a
path=[]
for t in np.linspace(0,1,21):
    a=evaluate(x*t);a['t']=float(t);path.append(a)
    if t in (0,.5,1) or a['contacts']:print('POSE',round(float(t),3),'contacts',a['contacts'],'gap',round(a['centroidDistanceMM'],3),'normal',round(a['normalDot'],3),flush=True)
last=path[-1]
safe=next((i-1 for i,a in enumerate(path) if a['contacts']),len(path)-1)
safe=max(0,safe)
for name,q in [('target',x),('last-prefix-clear',x*path[safe]['t'])]:
    v=skin(q)
    with (out/(name+'.obj')).open('x') as fp:
        for p in v:fp.write('v %.9f %.9f %.9f\n'%tuple(p))
        for f0 in F:fp.write('f '+' '.join(str(i+1) for i in f0)+'\n')
sheet=Image.new('RGB',(1200,860),(20,25,30));dr=ImageDraw.Draw(sheet)
for row,(name,q) in enumerate([('Historical index/thumb 70%',np.array([14,0,0,31.5,24.5,.7])),('Fitted opposition target',x)]):
    v=skin(q);vv=[tuple(p) for p in v]
    for col,(label,view) in enumerate([('Palm',(0,0,1)),('Oblique',(-.32,.19,.33)),('Side',(0,1,.05))]):
        im=ns['render'](vv,F,view,False);xp=col*400;yp=row*430
        sheet.paste(im,(xp,yp+30));dr.text((xp+8,yp+7),name+' | '+label,fill='white')
sheet.save(out/'matched-cpu.png')
r={'plan':plan,'controlsMaxDeltaM':[control,control2],'axes':{'MC1':l.tolist(),'flex':f.tolist(),'cross':c.tolist()},'optimizedParameters':x.tolist(),'optimizer':{'success':bool(opt.success),'message':opt.message,'evaluations':opt.nfev,'cost':float(opt.cost)},'historical':score(skin([14,0,0,31.5,24.5,.7])),'path':path,'lastPrefixClearIndex':safe,'targetAccepted':bool(all(a['contacts']==0 for a in path) and last['normalDot']<-.5 and last['thumbFacingIndex']>.5 and last['indexFacingThumb']>.5 and last['centroidDistanceMM']<15),'note':'Target diagnostic criteria are provisional, not B02 acceptance. No continuous collision proof, no local volume or anatomical calibration.'}
assert hashlib.sha256(P.read_bytes()).hexdigest()==h
(out/'results.json').write_text(json.dumps(r,indent=2))
print('RESULT',json.dumps({'params':x.tolist(),'last':{k:last[k] for k in ('contacts','contactRegionCounts','centroidDistanceMM','normalDot','thumbFacingIndex','indexFacingThumb','maxStretch')},'safeT':path[safe]['t'],'accepted':r['targetAccepted'],'controls':[control,control2]}),flush=True)

