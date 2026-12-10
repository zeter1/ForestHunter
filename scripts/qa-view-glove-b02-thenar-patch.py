"""QA-only pose-aware local thenar patch reconstruction, immutable input."""
import copy,hashlib,json,math,sys
from pathlib import Path
from datetime import datetime,timezone
from collections import Counter
import numpy as np
from PIL import Image,ImageDraw
R=Path(__file__).resolve().parents[1];Q=R/'qa-output'
src=(R/'scripts/qa-view-glove-b02-thumb-rest.py').read_text(encoding='utf8')
exec(compile(src.split('twist=-35.',1)[0],'<thumb-prefix>','exec'))
MCP=copy.deepcopy(d)
P=Q/'view-glove-b02-thumb-rest-20261209T152047304849Z'/'topology.json'
assert hashlib.sha256(P.read_bytes()).hexdigest()=='21912375e9ce8321ac2875c92a8a0ac922a0234cc30b7fdb180fca40f17fe886'
d=json.loads(P.read_text());C=np.array(d['vertices']); A=C.copy();candidate=copy.deepcopy(d)
exec(compile(src[src.index('edges=sorted'):src.index('old=json.loads')],'<metrics>','exec'))
exec(compile(src[src.index('land=json.loads'):src.index('control=np.max')],'<kinematics>','exec'))
params=np.array(json.loads((P.parent/'results.json').read_text())['oppositionParameters'])
out=Q/('view-glove-b02-thenar-patch-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
seeds=sorted(set(map(int,tri[[192,193,196,263,1974,1977,1999,2000,2020,2021,2023,2025]].ravel())))
adj=[set() for _ in A]
for i,j in edges:adj[i].add(j);adj[j].add(i)
def eligible(i):
    return (tags[i] in ('palm','thumb') and i<1036 and set(d['weights'][i])<= {'palm','thumb.CMC'} and i not in (60,61,62,63,66,67,70,71,997,998,999,1000,1010,1011,1012,1022,1023,1024,1034,1035))
patch=set(seeds)
for _ in range(2):patch |= {j for i in patch for j in adj[i] if eligible(j)}
patch=sorted(i for i in patch if eligible(i));n=len(patch)
assert n>10 and not any(tags[i] not in ('palm','thumb') for i in patch)
loc={v:i for i,v in enumerate(patch)}
# Inverse-distance normalized polygon-edge Laplacian: smooth only the connected thenar seam.
L=np.zeros((n,len(A)))
for row,i in enumerate(patch):
    js=sorted(adj[i]);q=1/np.maximum(np.linalg.norm(A[js]-A[i],axis=1),.001);q/=q.sum()
    L[row,i]=1;L[row,js]=-q
Lp=L[:,patch]
def setup(c):
    global C,W,vh,B,keys,base,restE
    C=np.array(c['vertices']);B=c['bones'];keys=list(B)
    W=np.array([[w.get(k,0) for k in keys] for w in c['weights']]);vh=np.column_stack([C,np.ones(len(C))])
    base=areas(C);restE=lengths(C);ns.update(V=C.tolist(),F=F,T=T,tags=tags,base=base.tolist())
def check(c,full=False):
    setup(c);r={}
    for t in np.linspace(0,1,21) if full else [.8,.85,.9,.95,1.]:
        v=skin(params*t);a=evaluate(v);a.update(score(v));a['classification']=dict(Counter(cross_kind([v[k] for k in T[i]],[v[k] for k in T[j]]) for i,j in a['contactPairs']));r[str(round(float(t),3))]=a
    return r
setup(d); before=check(d)
# Preserve other digits and pad landmarks; compare same joint parameters on both rest frames.
setup(MCP);p=np.array(MCP['bones']['thumb.CMC']['pivot']);lnew=unit(np.array(MCP['bones']['thumb.CMC']['tip'])-p)
matchedBaseline=check(MCP)
setup(d);p=np.array(d['bones']['thumb.CMC']['pivot']);lnew=unit(np.array(d['bones']['thumb.CMC']['tip'])-p)
plan={'patch':patch,'seedVertices':seeds,'fixedWeb':True,'fixedPad':True,'criteria':'historical 43/43, zero severe compression and proper crossing on same 21-point opposition, preserve geometry outside patch; not clinical thresholds','input':str(P),'source':'NBK580533 full text; PMC3935621 indexed text; PMID28888568 indexed abstract','variants':[]}
(out/'plan.json').write_text(json.dumps(plan,indent=2))
# Target smooth posed section rather than changing angle or expanding radius.
# Fixed boundary; harmonic weight transition with tether; inverse skin least squares
# across neutral, historical stress and opposition samples. Preserve neutral detail.
results={}
for name,weightStrength,poseStrength in [('A',.35,.8),('B',.65,1.6)]:
    c=copy.deepcopy(d);w0=np.array([w.get('thumb.CMC',0) for w in d['weights']])
    dw=np.linalg.lstsq(np.vstack([np.eye(n),2*Lp]),np.r_[np.zeros(n),-2*L@w0],rcond=None)[0]*weightStrength
    for i,delta in zip(patch,dw):
        w=float(np.clip(w0[i]+delta,0,1));c['weights'][i]={k:v for k,v in {'palm':1-w,'thumb.CMC':w}.items() if v>0}
    setup(c)
    rows=[np.eye(n*3)*1.0,np.kron(Lp,np.eye(3))*1.1];rhs=[np.zeros(n*3),(-.20*L@A).ravel()*1.1]
    # Per-vertex affine pose differential obtained directly from the existing skin.
    for t,strength in [(.65,.25),(.85,poseStrength),(1.,poseStrength)]:
        setup(c);v=skin(params*t);mat=np.zeros((len(A),3,3))
        for axis in range(3):
            vh[:,axis]+=.001;mat[:,:,axis]=(skin(params*t)-v)/.001;vh[:,axis]-=.001
        J=np.einsum('ij,jab->iajb',Lp,mat[patch]).reshape(n*3,n*3)
        rows.append(J*strength);rhs.append((-.72*(L@v)).ravel()*strength)
    delta=np.linalg.lstsq(np.vstack(rows),np.concatenate(rhs),rcond=None)[0].reshape(n,3)
    # Bound displacement to protect original volumes and maintain fixed patch boundaries.
    delta*=np.minimum(1,.004/np.maximum(np.linalg.norm(delta,axis=1),1e-12))[:,None]
    X=A.copy();X[patch]+=delta;c['vertices']=X.tolist()
    path=check(c,True);historical={}
    for k,fac,ang in poses:historical[k]=evaluate(np.array(pose(c,fac,ang)))
    record={'path':path,'historical':historical,'historicalPass':all(not a['contacts'] and not a['compressedTriangles'] for a in historical.values()),'restAreaMin':float(min(areas(X)/areas(A))),'maxDisplacementMM':float(max(np.linalg.norm(delta,axis=1))*1000),'weightChangeMax':float(max(abs(dw))),'patchSize':n}
    sub=out/name;sub.mkdir();(sub/'topology.json').write_text(json.dumps(c));(sub/'results.json').write_text(json.dumps(record,indent=2))
    def obj(name,v):
        with (sub/(name+'.obj')).open('x') as fp:
            for q in v:fp.write('v %.9f %.9f %.9f\n'%tuple(q))
            for face in F:fp.write('f '+' '.join(str(i+1) for i in face)+'\n')
    for k,t in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:obj(k,pose(c,allf(t)))
    obj('opposition',skin(params))
    record['hash']=hashlib.sha256((sub/'topology.json').read_bytes()).hexdigest()
    results[name]=record
    print(name,'history',record['historicalPass'],'final contacts',path['1.0']['contacts'],'compressed',path['1.0']['compressedTriangles'],'rest area',record['restAreaMin'],flush=True)
sheet=Image.new('RGB',(800,1290),(20,25,30));dr=ImageDraw.Draw(sheet)
for row,(name,c) in enumerate([('Thumb Rest',d),*((k,json.loads((out/k/'topology.json').read_text())) for k in results)]):
    setup(c)
    for col,(label,v) in enumerate([('REST',C),('FIXED OPPOSITION',skin(params))]):
        im=ns['render']([tuple(q) for q in v],F,(-.32,.19,.33),False);sheet.paste(im,(col*400,row*430+30));dr.text((col*400+5,row*430+7),name+' | '+label,fill='white')
sheet.save(out/'matched-cpu.png')
(out/'results.json').write_text(json.dumps({'plan':plan,'baselineSameParameters':matchedBaseline,'before':before,'variants':results},indent=2))
print('DONE',flush=True)
