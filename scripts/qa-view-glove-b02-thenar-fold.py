"""QA-only bounded local fold reconstruction around common edge 135-137."""
import copy,hashlib,json,math,sys
from pathlib import Path
from datetime import datetime,timezone
from collections import Counter
import numpy as np
from scipy.optimize import least_squares
from PIL import Image,ImageDraw
R=Path(__file__).resolve().parents[1];Q=R/'qa-output'
src=(R/'scripts/qa-view-glove-b02-thumb-rest.py').read_text(encoding='utf8')
exec(compile(src.split('twist=-35.',1)[0],'<thumb-prefix>','exec'))
P=Q/'view-glove-b02-thenar-selected-20261209T154456447987Z'/'topology.json'
assert hashlib.sha256(P.read_bytes()).hexdigest()=='dfe08bac9c561dfea62365db3d14477e64ffdd2bb06dc61589b6c1fff94add94'
d=json.loads(P.read_text());C=np.array(d['vertices']);A=C.copy();candidate=copy.deepcopy(d)
exec(compile(src[src.index('edges=sorted'):src.index('old=json.loads')],'<metrics>','exec'))
exec(compile(src[src.index('land=json.loads'):src.index('control=np.max')],'<kinematics>','exec'))
patchsrc=(R/'scripts/qa-view-glove-b02-thenar-patch.py').read_text(encoding='utf8')
exec(compile(patchsrc[patchsrc.index('def setup(c):'):patchsrc.index('setup(d); before=')],'<setup-check>','exec'))
params=np.array(json.loads((Q/'view-glove-b02-thumb-rest-20261209T152047304849Z/results.json').read_text())['oppositionParameters'])
out=Q/('view-glove-b02-thenar-fold-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
setup(d);assert T[196]==[101,135,137] and T[263]==[135,171,137]
adj=[set() for _ in A]
for i,j in edges:adj[i].add(j);adj[j].add(i)
allowed=set(json.loads((Q/'view-glove-b02-thenar-patch-20261209T154456447987Z/plan.json').read_text())['patch'])
seeds={101,135,137,171,103}
ids=sorted((seeds|{j for i in seeds for j in adj[i]})&allowed)
ids=np.array(ids,dtype=int);n=len(ids)
affected=np.flatnonzero(np.any(np.isin(tri,ids),axis=1));localtri=tri[affected]
localedges=E[np.any(np.isin(E,ids),axis=1)]
nodes=np.unique(np.r_[localtri.ravel(),localedges.ravel()]);mapidx={int(j):i for i,j in enumerate(nodes)}
lt=np.vectorize(mapidx.get)(localtri);le=np.vectorize(mapidx.get)(localedges);inds=np.array([mapidx[int(j)] for j in ids]);w0=np.array([d['weights'][int(i)].get('thumb.CMC',0) for i in ids])
def area(v):return np.linalg.norm(np.cross(v[lt[:,1]]-v[lt[:,0]],v[lt[:,2]]-v[lt[:,0]]),axis=1)
def edge(v):return np.linalg.norm(v[le[:,0]]-v[le[:,1]],axis=1)
rest=A[nodes];a0=area(rest);e0=edge(rest)
# Preserve other digits, pad proxies, first web; all editable vertices have only palm/CMC support.
assert all(set(d['weights'][int(i)])<={'palm','thumb.CMC'} for i in ids)
assert not set(ids)&set(tri[np.r_[pads['thumb'],pads['index']]].ravel())
states=[]
p=np.array(B['thumb.CMC']['pivot']);lnew=unit(np.array(B['thumb.CMC']['tip'])-p)
for t in [.65,.8,.85,.9,.95,1.]:
    x=params*t;M=rot(f,p,x[0])@rot(cross,p,x[1])@rot(lnew,p,x[2])
    states.append(('opposition',t,skin(x)[nodes],M))
for t,ang in [(1,0),(.5,-15),(.5,15),(.75,0),(.5,0)]:
    M=rot(f,p,t*20)@rot(cross,p,ang)
    states.append(('historic',t,np.array(pose(d,allf(t),ang))[nodes],M))
def newpos(x):
    delta=x[:n*3].reshape(n,3)/1000.;w=w0+x[n*3:]
    v=rest.copy();v[inds]+=delta
    return v,w
def residual(x):
    v,w=newpos(x);ar=area(v)/a0;er=edge(v)/e0
    q=v[inds];res=[x[:n*3]*.35,x[n*3:]*8,(ar-1)*1.5,(er-1)*1.5]
    for name,t,ref,M in states:
        v2=ref.copy();z=q@M[:3,:3].T+M[:3,3]
        v2[inds]=(1-w[:,None])*q+w[:,None]*z
        a=area(v2)/area(v);e=edge(v2)/edge(v)
        res.extend([np.minimum(a-.32,0)*15,np.minimum(e-.40,0)*9,np.maximum(e-1.8,0)*3])
    return np.concatenate(res)
lb=np.r_[np.full(3*n,-2.),np.maximum(-.14,-w0)];ub=np.r_[np.full(3*n,2.),np.minimum(.14,1-w0)]
# least_squares needs strict bounds, but zero or unit initial weights are allowed at bounds.
plan={'inputSHA256':hashlib.sha256(P.read_bytes()).hexdigest(),'editableVertices':ids.tolist(),'affectedTriangles':affected.tolist(),'criteria':'same 43 historical cases and 21 opposition samples zero detected contacts and area < .25; aim local area >= .32, edge >= .40; keep neutral shape via tether and edge/area preservation; no angle changes','targetEdge':[135,137],'limits':'Engineering thresholds only, not medical ROM or continuous proof'}
(out/'plan.json').write_text(json.dumps(plan,indent=2))
opt=least_squares(residual,np.zeros(4*n),bounds=(lb,ub),max_nfev=70,ftol=1e-6,xtol=1e-6,gtol=1e-6)
v,w=newpos(opt.x);c=copy.deepcopy(d);X=A.copy();X[nodes]=v;c['vertices']=X.tolist()
for i,z in zip(ids,w):c['weights'][int(i)]={k:float(a) for k,a in {'palm':1-z,'thumb.CMC':z}.items() if a>0}
setup(c);path=check(c,True);historical={k:evaluate(np.array(pose(c,fac,ang))) for k,fac,ang in poses}
# Additional 1% samples across the previously problematic late portion, not CCD.
dense={}
for t in np.arange(.81,1.,.01):
    z=skin(params*t);dense[str(round(float(t),3))]=evaluate(z)
def obj(name,v):
    with (out/(name+'.obj')).open('x') as fp:
        for q in v:fp.write('v %.9f %.9f %.9f\n'%tuple(q))
        for face in F:fp.write('f '+' '.join(str(i+1) for i in face)+'\n')
for k,t in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:obj(k,pose(c,allf(t)))
obj('opposition',skin(params))
(out/'topology.json').write_text(json.dumps(c))
def ratio(v):return float(np.linalg.norm(v[135]-v[137])/np.linalg.norm(X[135]-X[137]))
r={'history':historical,'path':path,'dense':dense,'historicalPass':all(not a['contacts'] and not a['compressedTriangles'] for a in historical.values()),'oppositionPass':all(not a['contacts'] and not a['compressedTriangles'] for a in list(path.values())+list(dense.values())),'restAreaMin':float(min(areas(X)/areas(A))),'maxDisplacementMM':float(max(np.linalg.norm(X-A,axis=1))*1000),'maxWeightChange':float(max(abs(w-w0))),'edge135_137Ratio':ratio(skin(params)),'parameters':params.tolist(),'hash':hashlib.sha256((out/'topology.json').read_bytes()).hexdigest(),'optimizer':{'nfev':opt.nfev,'cost':float(opt.cost),'success':bool(opt.success)}}
(out/'results.json').write_text(json.dumps(r,indent=2))
sheet=Image.new('RGB',(800,860),(20,25,30));dr=ImageDraw.Draw(sheet)
for row,(name,c0) in enumerate([('Thenar patch B',d),('Fold reconstruction',c)]):
    setup(c0)
    for col,(label,v0) in enumerate([('REST',C),('FIXED OPPOSITION',skin(params))]):
        im=ns['render']([tuple(q) for q in v0],F,(-.32,.19,.33),False);sheet.paste(im,(col*400,row*430+30));dr.text((col*400+5,row*430+7),name+' | '+label,fill='white')
sheet.save(out/'matched-cpu.png')
print('RESULT',json.dumps({k:v for k,v in r.items() if k not in ('path','dense','history')}),flush=True)
print('final',path['1.0']['contacts'],path['1.0']['compressedTriangles'],path['1.0']['minAreaRatio'],flush=True)
print('failures',[(k,v['contacts'],v['compressedTriangles']) for k,v in {**path,**dense}.items() if v['contacts'] or v['compressedTriangles']],flush=True)
