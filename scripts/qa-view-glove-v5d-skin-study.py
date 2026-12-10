"""QA-only: compare independent LBS and dual-quaternion skinning on V5d.
No Blender or runtime writes. Original 12 sample factors and exploratory isolated/opposition poses.
"""
import json,sys,math
from pathlib import Path
from datetime import datetime,timezone
from collections import Counter
D=Path(sys.argv[1]).resolve(); assert D.name.startswith('view-glove-candidate-v5d-')
validator=Path(__file__).with_name('validate-view-glove-v5.py'); source=validator.read_text(encoding='utf8'); assert source.count("R={'controls':")==1
ns={};exec(compile(source.split("R={'controls':",1)[0],str(validator),'exec'),ns)
V,F,T,W,B,tags=map(ns.get,['V','F','T','W','B','tags'])
length,diff,area,analyze=map(ns.get,['length','diff','area','analyze'])
def add(a,b):return tuple(x+y for x,y in zip(a,b))
def mul(a,s):return tuple(x*s for x in a)
def qmul(a,b):
    w,x,y,z=a;v,i,j,k=b
    return (w*v-x*i-y*j-z*k,w*i+x*v+y*k-z*j,w*j-x*k+y*v+z*i,w*k+x*j-y*i+z*v)
def conj(q):return (q[0],-q[1],-q[2],-q[3])
def rotate(q,p):return qmul(qmul(q,(0,*p)),conj(q))[1:]
def qaxis(axis,deg):
    a=math.radians(deg)/2;return (math.cos(a),*mul(axis,math.sin(a)))
def rigid(q,pivot):return q,diff(pivot,rotate(q,pivot))
def compose(a,b):return qmul(a[0],b[0]),add(rotate(a[0],b[1]),a[1])
I=((1.,0.,0.,0.),(0.,0.,0.));A={'MCP':45,'PIP':60,'DIP':35,'CMC':20,'IP':35}
def transforms(f,only=None,opposition=0,wrist=0):
    M={'palm':rigid(qaxis(B['palm']['axis'],wrist),B['palm']['pivot'])}
    for k,b in B.items():
        if k=='palm':continue
        q=qaxis(b['axis'],f*A[k.split('.')[1]] if only is None or k.startswith(only+'.') else 0)
        if k=='thumb.CMC' and opposition:
            y=b['longitudinal']; x=ns['unit'](ns['cross'](y,b['axis']))
            q=qmul(q,qmul(qaxis(y,30*opposition),qaxis(x,15*opposition)))
        M[k]=compose(M[b['parent']],rigid(q,b['pivot']))
    return M
def skin(M,dqs):
    result=[]
    dual={k:(q,mul(qmul((0,*t),q),.5)) for k,(q,t) in M.items()}
    for p,w in zip(V,W):
        if not dqs:
            o=(0.,0.,0.)
            for k,s in w.items():o=add(o,mul(add(rotate(M[k][0],p),M[k][1]),s))
        else:
            real=(0.,)*4;d=(0.,)*4;ref=dual[max(w,key=w.get)][0]
            for k,s in w.items():
                q,b=dual[k];s*=1 if ns['dot'](ref,q)>=0 else -1;real=add(real,mul(q,s));d=add(d,mul(b,s))
            norm=length(real);real=mul(real,1/norm);d=mul(d,1/norm);d=diff(d,mul(real,ns['dot'](real,d)))
            o=add(rotate(real,p),mul(qmul(d,conj(real))[1:],2))
        result.append(o)
    return result
# Independent baseline parity, rigid DQS/LBS agreement and neutral identity.
for f in [0,.25,.5,1]:assert max(length(diff(a,b)) for a,b in zip(skin(transforms(f),False),ns['pose'](f)))<1e-12
assert max(length(diff(a,b)) for a,b in zip(skin(transforms(0,wrist=20),False),skin(transforms(0,wrist=20),True)))<1e-12
edges={tuple(sorted((a,b))) for face in F for a,b in zip(face,face[1:]+face[:1])}; rest=[length(diff(V[a],V[b])) for a,b in edges]
results={}; poses=[(str(f),transforms(f)) for f in [0,.1,.2,.25,.3,.4,.5,.6,.7,.8,.9,1]]
poses += [('isolated-'+k,transforms(1,only=k)) for k in ['little','ring','middle','index','thumb']]
poses += [('opposition-'+str(f),transforms(.5,opposition=f)) for f in [.25,.5,1.]]
poses += [('wrist-20',transforms(.5,wrist=20))]
for mode in ['LBS','DQS']:
    results[mode]={}
    for name,M in poses:
        v=skin(M,mode=='DQS');r=analyze(v); stretches=sorted(length(diff(v[a],v[b]))/old for (a,b),old in zip(edges,rest)); ratios=[area(v,t)/x for t,x in zip(T,ns['base'])]
        results[mode][name]={**r,'minAreaRatio':min(ratios),'maxStretch':max(stretches),'p95Stretch':stretches[round((len(stretches)-1)*.95)]}
        if name.startswith('isolated-'):
            digit=name[9:];m=[length(diff(a,b)) for a,b in zip(v,V)];results[mode][name]['otherDigitMotionM']=max(x for x,t in zip(m,tags) if t!=digit)
        print(mode,name,'contacts',r['contacts'],'compressed',len(r['compressedTriangles']),'maxStretch',round(max(stretches),3))
out=D/('cpu-skin-study-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ'));out.mkdir(exist_ok=False)
(out/'skin-study.json').open('x',encoding='utf8').write(json.dumps({'controls':'LBS matrix parity 4/4; rigid DQS/LBS 1/1','limitations':'Exploratory CMC rotation/abduction, no grip or anatomical calibration; wrist rigid only; discrete SAT shared-vertex exclusions; CPU DQS not Blender/runtime parity.','results':results},indent=2))
print(out)
