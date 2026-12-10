"""QA-only fixed-palm / MC1 frame separation and phased precision pinch probe."""
import hashlib,json,math
from pathlib import Path
from datetime import datetime,timezone
import numpy as np
from scipy.optimize import least_squares
R=Path(__file__).resolve().parents[1];Q=R/'qa-output'
src=(R/'scripts/qa-view-glove-b02-thumb-rest.py').read_text(encoding='utf8')
exec(compile(src.split('twist=-35.',1)[0],'<historical-prefix>','exec'))
P=Q/'view-glove-b02-thenar-fold-20261209T154749996538Z'/'topology.json'
h=hashlib.sha256(P.read_bytes()).hexdigest()
assert h=='da42dce55c38a0806fc1144caa0afdcdafb64e3db569480dc0e483ddaa3f5d89'
d=json.loads(P.read_text());C=np.array(d['vertices']);candidate=d
exec(compile(src[src.index('edges=sorted'):src.index('old=json.loads')],'<metrics>','exec'))
exec(compile(src[src.index('land=json.loads'):src.index('control=np.max')],'<historical-kinematics>','exec'))
legacy_skin=skin
params=np.array(json.loads((Q/'view-glove-b02-thumb-rest-20261209T152047304849Z/results.json').read_text())['oppositionParameters'])
surface=(P.parent/'surface-audit.py').read_text()
exec(compile(surface[surface.index('def dot('):surface.index('report=')],'<surface-controls>','exec'))
I=np.repeat(pads['thumb'],len(pads['index']));J=np.tile(pads['index'],len(pads['thumb']))
out=Q/('view-glove-b02-opposition-frames-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
# Fixed trapezium proxy inherits historical orientation; not CT-derived articular frame.
def frame(longitudinal,flex):
    z=unit(longitudinal);x=unit(flex-z*np.dot(flex,z));y=np.cross(z,x)
    M=np.column_stack([x,y,z])
    assert np.max(abs(M.T@M-np.eye(3)))<1e-12 and np.linalg.det(M)>0.999999
    return M
oldframe=frame(B['thumb.CMC']['longitudinal'],B['thumb.CMC']['axis'])
frames={k:frame(np.array(b['tip'])-b['pivot'],np.array(b['axis'])) for k,b in B.items() if k!='palm'}
M=frames['thumb.CMC'];fixed=oldframe
# Fixed proximal flex axis, distal axis carried by proximal rotation, actual MC1 axial twist.
# Historical composition remains separate, unmodified.
def newskin(x):
    flex,add,axial,mcp,ip,im,ipip,idip=x
    mats={'palm':np.eye(4)}
    for k,b in B.items():
        if k=='palm':continue
        p0=b['pivot']
        if k=='thumb.CMC':
            # first fixed-axis swing, then local swing around actual MC1 cross axis, then axial rotation
            L=rot(fixed[:,0],p0,flex)@rot(M[:,1],p0,add)@rot(M[:,2],p0,axial)
        else:
            deg={'thumb.MCP':mcp,'thumb.IP':ip,'index.MCP':im,'index.PIP':ipip,'index.DIP':idip}.get(k,0)
            L=rot(frames[k][:,0],p0,deg)
        mats[k]=mats[b['parent']]@L
    return np.einsum('vb,bvi->vi',W,np.einsum('bij,vj->bvi',np.stack([mats[k][:3] for k in keys]),vh))
def gap(v):
    ds=np.sqrt(np.maximum(0,closest(v[tri[I]],v[tri[J]])))*1000
    k=int(ds.argmin())
    return float(ds[k]),[int(I[k]),int(J[k])],int(np.count_nonzero(ds<=1)),float(np.partition(ds,9)[9])
def metrics(v):
    a=evaluate(v);a.update(score(v))
    g,pair,n,q=gap(v);a.update(gapMM=g,closestPair=pair,pairsWithin1MM=n,tenthPairGapMM=q)
    return a
def stage(x,t):
    # Palmar swing leads, axial rotation and distal flex lag, index closes with thumb.
    z=np.array([smooth(t),smooth(min(1,t/.75)),smooth((t-.15)/.85),smooth((t-.20)/.80),smooth((t-.30)/.70),smooth((t-.10)/.90),smooth((t-.20)/.80),smooth((t-.30)/.70)])
    return x*z
seed=np.r_[params[:5],params[5]*np.array([45,60,35])]
lo=np.array([-10,-50,-45,5,5,15,20,10]);hi=np.array([55,25,25,55,50,45,60,35])
seed=np.clip(seed,lo+1e-4,hi-1e-4)
plan={'inputSHA256':h,'hypothesis':'separate proximal proxy and actual MC1 axis; independent index joints and staged closure, no increase in twist limit','goal':'0-1 mm gap, opposing pads, no detected contacts or triangles below .25, retain 43 historical and 37 legacy samples','limits':[lo.tolist(),hi.tolist()],'sourceAccess':'indexed abstracts PMID 28888568,30068246; indexed PMC3935621, PMC3594374, PMC3940763; no clinical angles transferred','stop':'one bounded numerical candidate; if geometry/strain fails, examine actual offending surfaces before any new angle study'}
(out/'plan.json').write_text(json.dumps(plan,indent=2))
assert np.max(abs(newskin(np.zeros(8))-C))<1e-12
legacy=metrics(legacy_skin(params))
assert abs(legacy['gapMM']-3.130513)<1e-4,legacy['gapMM']
# Surface residual includes nearest gap and tenth nearest pair, oriented pad normals,
# regularization and area/edge strain penalties in endpoint and late staged state.
def residual(x):
    v=newskin(x);a,n=pad(v,'thumb');b,m=pad(v,'index')
    g,_,_,q=gap(v)
    penalties=[]
    for vv in (v,newskin(stage(x,.8))):
        ar=areas(vv)/base;er=lengths(vv)/restE
        penalties.extend(np.maximum(0,.29-ar)*30)
        penalties.extend(np.maximum(0,er-1.95)*5)
    return np.r_[(g-.65)*4,max(0,q-2.0)*2,(n+m)*8,(a-b-m*.007)*250,(x-seed)*.065,penalties]
opt=least_squares(residual,seed,bounds=(lo,hi),max_nfev=35,diff_step=1e-4)
x=opt.x
path={}
for t in sorted(set(np.round(np.r_[np.linspace(0,1,21),np.arange(.81,1.,.01)],8))):
    path[str(round(float(t),4))]=metrics(newskin(stage(x,float(t))))
end=path['1.0']
v=newskin(x); aa=v[tri[I]];bb=v[tri[J]]
ds=np.sqrt(np.maximum(0,closest(aa,bb)))*1000
near=ds<=1
nn=np.cross(aa[:,1]-aa[:,0],aa[:,2]-aa[:,0]);mm=np.cross(bb[:,1]-bb[:,0],bb[:,2]-bb[:,0])
dots=np.sum(nn*mm,axis=1)/(np.linalg.norm(nn,axis=1)*np.linalg.norm(mm,axis=1))
k=int(ds.argmin()); a0=areas(v)
end['localClosestNormalDot']=float(dots[k]);end['nearPairNormalDots']=dots[near].tolist()
end['nearThumbTriangleCount']=int(len(set(I[near])));end['nearIndexTriangleCount']=int(len(set(J[near])))
end['nearThumbTriangleAreaMM2']=float(sum(a0[list(set(I[near]))])*1e6)
end['nearIndexTriangleAreaMM2']=float(sum(a0[list(set(J[near]))])*1e6)
edgeRatios=lengths(v)/restE
end['maxStretchEdge']=E[int(np.argmax(edgeRatios))].tolist()
# Preserve exact geometry and historical tests; verify the historical pose matrix and legacy trajectory.
history={k:evaluate(np.array(pose(d,fac,ang))) for k,fac,ang in poses}
legacy_times=sorted(set(np.round(np.r_[np.linspace(0,1,21),np.arange(.81,1.,.01)],8)))
assert len(legacy_times)==37; legacy_path={str(t):evaluate(legacy_skin(params*t)) for t in legacy_times}
def clean(a):return not a['contacts'] and not a['compressedTriangles'] and a['minAreaRatio']>=.25
def obj(name,v):
    with (out/(name+'.obj')).open('x') as ff:
        ff.writelines('v %.12f %.12f %.12f\n'%tuple(q) for q in v)
        ff.writelines('f %d %d %d\n'%tuple(i+1 for i in t) for t in tri)
obj('legacy',legacy_skin(params));obj('phased-end',newskin(x));obj('phased-mid',newskin(stage(x,.5)))
report={'frames':{k:v.tolist() for k,v in frames.items()},'palmFrame':np.eye(3).tolist(),'trapeziumProxy':fixed.tolist(),'oldToMC1':(M.T@fixed).tolist(),'legacyEndpoint':legacy,'newParameters':x.tolist(),'optimizer':{'success':bool(opt.success),'nfev':opt.nfev},'newPath':path,'historical':history,'legacyPath':legacy_path,'historicalPass':sum(clean(a) for a in history.values()),'legacyPass':sum(clean(a) for a in legacy_path.values()),'newPass':sum(clean(a) for a in path.values()),'endpointGapTargetMet':0<end['gapMM']<=1,'inputUnchanged':hashlib.sha256(P.read_bytes()).hexdigest()==h,'status':'QA PARTIAL; not artistic or contact acceptance'}
(out/'results.json').write_text(json.dumps(report,indent=2,default=lambda o:o.item() if isinstance(o,np.generic) else list(o)))
print('OUTPUT',out)
print(json.dumps({k:report[k] for k in ['newParameters','optimizer','historicalPass','legacyPass','newPass','endpointGapTargetMet','inputUnchanged']},indent=2))
print('END',end['gapMM'],end['normalDot'],end['contacts'],end['minAreaRatio'],end['maxStretch'],end['pairsWithin1MM'])
