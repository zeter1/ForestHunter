"""B02 MCP transition correction: fit local longitudinal skin gradients, no geometry or bone edits."""
import copy,hashlib,json,math,sys,time
from pathlib import Path
from datetime import datetime,timezone
from PIL import Image,ImageDraw
import numpy as np
from scipy.optimize import minimize
R=Path(__file__).resolve().parents[1];Q=R/'qa-output'
P=Q/'view-glove-b02-palm-sculpt-20261209T144703957091Z'/'topology.json'
h=hashlib.sha256(P.read_bytes()).hexdigest();assert h=='efcfbcf44fb9486588574ca5056f6f704b44beb7bbadc58e71087f48abd42b08'
d=json.loads(P.read_text());candidate=copy.deepcopy(d)
V,F,T,tags=[d[k] for k in ('vertices','faces','triangles','vertexTags')]
source=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(source.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
digits=['little','ring','middle','index','thumb']
def allf(f):return dict.fromkeys(digits,f)
edges=sorted({tuple(sorted((a,b))) for face in F for a,b in zip(face,face[1:]+face[:1])})
A=np.asarray(V);tri=np.array(T);E=np.array(edges)
def lengths(v,e):return np.linalg.norm(v[e[:,1]]-v[e[:,0]],axis=1)
def areas(v,t):return .5*np.linalg.norm(np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]]),axis=1)
factors=(.5,.75,1)
ref={f:np.asarray(pose(d,allf(f),0)) for f in factors}
out=Q/('view-glove-b02-mcp-transition-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
plan={'baseSHA256':h,'hypothesis':'All eight compressed full-curl triangles are MCP root ring transitions. A steep shared palm/MCP weight jump at the inner bend collapses short longitudinal edges; fit three ordered ring weights per digit using actual incident geometry including fixed palm and distal boundaries.','fixed':'vertices, faces, triangles, bones, index/thumb weights, palm vertices and weights, historical pose amplitudes','fit':'minimize excessive log-edge stretch/compression beyond ratio 1.35, area compression below 0.55 and area expansion above 1.8 over .5/.75/1 curl, regularize weight deviations; these are soft fitting targets, not acceptance thresholds','acceptance':'zero new SAT contacts in full historical matrix, reduce severe area compression without worse global max stretch; independent validator and visual review; reject if not met'}
(out/'plan.json').write_text(json.dumps(plan,indent=2))
report={'plan':plan,'fits':{},'cases':{}}
for digit in ['little','ring','middle']:
    ids=[i for i,t in enumerate(tags) if t==digit];rings=[ids[i*12:(i+1)*12] for i in range(3)]
    k=digit+'.MCP';orig=np.array([d['weights'][r[0]].get(k,0) for r in rings])
    assert all(all(abs(d['weights'][i].get(k,0)-w)<1e-12 and set(d['weights'][i])<={k,'palm'} for i in ring) for ring,w in zip(rings,orig))
    ids=np.array(sum(rings,[]));ss=set(ids.tolist())
    et=E[np.array([bool(ss.intersection(e)) for e in E])];tt=tri[np.array([bool(ss.intersection(t)) for t in tri])]
    le=lengths(A,et);ar=areas(A,tt)
    b=d['bones'][k];rotated={}
    for fac in factors:
        M=np.asarray(ns['transform'](b['axis'],b['pivot'],45*fac))
        rotated[fac]=A[ids]@M[:3,:3].T+M[:3,3]
    def posed(x,fac):
        v=ref[fac].copy()
        w=np.repeat(x,12)[:,None]
        v[ids]=(1-w)*A[ids]+w*rotated[fac]
        return v
    for fac in factors:assert np.max(np.abs(posed(orig,fac)-ref[fac]))<1e-10
    def objective(x):
        loss=0.
        for fac in factors:
            v=posed(x,fac);er=np.maximum(lengths(v,et)/le,1e-9);ra=np.maximum(areas(v,tt)/ar,1e-9)
            loss+=np.mean(np.maximum(np.abs(np.log(er))-math.log(1.35),0)**2)
            loss+=2*np.mean(np.maximum(math.log(.55)-np.log(ra),0)**2)+.3*np.mean(np.maximum(np.log(ra)-math.log(1.8),0)**2)
        return float(loss/len(factors)+.03*np.sum((x-orig)**2))
    opt=minimize(objective,orig,method='SLSQP',bounds=[(0,.45),(.15,.85),(.55,1)],constraints=[{'type':'ineq','fun':lambda x:np.diff(x)}],options={'maxiter':80,'ftol':1e-11})
    x=opt.x;assert opt.success and min(np.diff(x))>=-1e-8
    for ring,w in zip(rings,x):
        for i in ring:
            candidate['weights'][i]={key:float(v) for key,v in [('palm',1-w),(k,w)] if v>1e-12}
    def local(q):
        v=posed(q,1);a=areas(v,tt)/ar;e=lengths(v,et)/le
        return {'minAreaRatio':float(a.min()),'compressed':int((a<.25).sum()),'maxEdgeRatio':float(e.max()),'minEdgeRatio':float(e.min())}
    report['fits'][digit]={'rings':rings,'oldWeights':orig.tolist(),'newWeights':x.tolist(),'oldLocal':local(orig),'newLocal':local(x),'lossOld':objective(orig),'lossNew':objective(x),'iterations':opt.nit}
    print(digit,json.dumps(report['fits'][digit]),flush=True)
assert all(candidate[k]==d[k] for k in ('vertices','faces','triangles','bones','vertexTags'))
assert all(abs(sum(w.values())-1)<1e-9 for w in candidate['weights'])
(out/'topology.json').write_text(json.dumps(candidate))
poses=[(f'curl-{i}',allf(i/10),0) for i in range(11)]+[('relaxed',allf(.25),0)]+[(k,{k:1},0) for k in digits]+[(f'dense-{i}',allf(i/100),0) for i in range(91,100)]+[(f'stress-{i}',{'thumb':.5},i) for i in [-10,-11,-12,-13,-13.25,-13.5,-13.75,-14,-14.25,-14.5,-14.75,-15,15]]+[('index-thumb',{'index':.7,'thumb':.7},0),('little-ring',{'little':1,'ring':1},0),('asymmetric',{'little':1,'ring':.8,'middle':.6,'index':.35,'thumb':.5},0),('mixed-positive',{'index':.7,'thumb':.5},15)]
base=[ns['area'](V,t) for t in T];ns.update(V=V,F=F,T=T,tags=tags,base=base)
# Pinned baseline was run in the current session on precisely the same poses.
old=json.loads((P.parent/'results.json').read_text())['cases']['palm-sculpt']['poses'];assert set(old)=={k for k,_,_ in poses}
rec={}
for key,f,ang in poses:
    v=pose(candidate,f,ang);a=ns['analyze'](v)
    a['maxStretch']=max(math.dist(v[i],v[j])/math.dist(V[i],V[j]) for i,j in edges)
    a['minAreaRatio']=min(ns['area'](v,t)/r for t,r in zip(T,base))
    if key in digits:a['otherDigitMaxMM']=max(math.dist(v[i],V[i]) for i,t in enumerate(tags) if t not in ('palm',key))*1000
    rec[key]=a
report['cases']={'baseline':old,'candidate':rec}
report['acceptedTechnicalTrial']=all(a['contacts']==0 for a in rec.values()) and len(rec['curl-10']['compressedTriangles'])<len(old['curl-10']['compressedTriangles']) and rec['curl-10']['maxStretch']<=old['curl-10']['maxStretch']+1e-9
report['outputSHA256']=hashlib.sha256((out/'topology.json').read_bytes()).hexdigest()
for name,f in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:
    with (out/(name+'.obj')).open('x') as fp:
        for p in pose(candidate,allf(f)):fp.write('v %.9f %.9f %.9f\n'%p)
        for f0 in F:fp.write('f '+' '.join(str(i+1) for i in f0)+'\n')
sheet=Image.new('RGB',(1200,860),(20,25,30));dr=ImageDraw.Draw(sheet)
for row,(name,data) in enumerate([('Palm Sculpt / old weights',d),('MCP gradient / candidate',candidate)]):
    for col,(label,view) in enumerate([('PALM',(0,0,1)),('OBLIQUE',(-.32,.19,.33)),('SIDE',(0,1,.05))]):
        im=ns['render'](pose(data,allf(1)),F,view,False);x=col*400;y=row*430
        sheet.paste(im,(x,y+30));dr.text((x+8,y+7),name+' | '+label,fill='white')
sheet.save(out/'matched-cpu.png')
assert hashlib.sha256(P.read_bytes()).hexdigest()==h
(out/'results.json').write_text(json.dumps(report,indent=2))
print('RESULT',json.dumps({'contacts':{k:a['contacts'] for k,a in rec.items() if a['contacts']},'oldCurl':{k:old['curl-10'][k] for k in ('maxStretch','compressedTriangles','minAreaRatio')},'newCurl':{k:rec['curl-10'][k] for k in ('maxStretch','compressedTriangles','minAreaRatio')},'technicalTrial':report['acceptedTechnicalTrial'],'SHA256':report['outputSHA256']}),flush=True)

