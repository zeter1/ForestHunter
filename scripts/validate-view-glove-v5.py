"""Independent 3F-B02 mesh/pose diagnostic (stdlib + Pillow, no Blender).
python scripts/validate-view-glove-v5.py <candidate directory>
SAT contacts include touches, ignore shared vertex triangles; not a CCD certificate.
"""
import json, math, sys
from pathlib import Path
from collections import Counter, defaultdict
from PIL import Image,ImageDraw
D=Path(sys.argv[1]); data=json.loads((D/'topology.json').read_text(encoding='utf8'))
V=data['vertices']; F=data['faces']; T=data['triangles']; W=data['weights']; B=data['bones']; tags=data['vertexTags']
def diff(a,b):return tuple(x-y for x,y in zip(a,b))
def dot(a,b):return sum(x*y for x,y in zip(a,b))
def cross(a,b):return(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def length(a):return math.sqrt(dot(a,a))
def unit(a):return tuple(x/length(a) for x in a)
def mult(a,b):return [[sum(a[i][k]*b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]
I=[[float(i==j) for j in range(4)] for i in range(4)]
def transform(axis,pivot,deg):
    x,y,z=axis;a=math.radians(deg);c=math.cos(a);s=math.sin(a);t=1-c
    R=[[t*x*x+c,t*x*y-s*z,t*x*z+s*y],[t*x*y+s*z,t*y*y+c,t*y*z-s*x],[t*x*z-s*y,t*y*z+s*x,t*z*z+c]]
    return [r+[pivot[i]-dot(r,pivot)] for i,r in enumerate(R)]+[[0,0,0,1]]
def pose(t):
    M={'palm':I}
    for k,b in B.items():
        if k=='palm':continue
        M[k]=mult(M[b['parent']],transform(b['axis'],b['pivot'],t*{'MCP':45,'PIP':60,'DIP':35,'CMC':20,'IP':35}[k.split('.')[1]]))
    return [tuple(sum(w*dot(M[b][i],p+[1]) for b,w in weights.items()) for i in range(3)) for p,weights in zip(V,W)]
def read_obj(file):
    v=[];f=[]
    for l in file.read_text().splitlines():
        p=l.split()
        if p[0]=='v':v.append(tuple(map(float,p[1:])))
        elif p[0]=='f':f.append([int(i)-1 for i in p[1:]])
    assert f==F
    return v
def make(p):
    e=[diff(p[(i+1)%3],p[i]) for i in range(3)]
    return p,e,cross(e[0],e[1]),[(min(v[i] for v in p),max(v[i] for v in p)) for i in range(3)]
def hit(a,b,eps=1e-8):
    p,e,n,_=a;q,f,m,_=b
    axes=[n,m]+[cross(x,y) for x in e for y in f]+[cross(n,x) for x in e]+[cross(m,y) for y in f]
    for v in axes:
        l=length(v)
        if l<1e-14:continue
        p0=[dot(x,v) for x in p];q0=[dot(x,v) for x in q]
        if max(p0)<min(q0)-eps*l or max(q0)<min(p0)-eps*l:return False
    return True
# controls: crossing, coplanar disjoint, touching, separated parallel.
a=make([(0,0,0),(2,0,0),(0,2,0)])
assert hit(a,make([(0.5,.5,-1),(.5,.5,1),(.8,.5,0)]))
assert not hit(a,make([(2,2,0),(3,2,0),(2,3,0)]))
assert hit(a,make([(2,0,0),(3,0,0),(2,1,0)]))
assert not hit(a,make([(0,0,.1),(2,0,.1),(0,2,.1)]))
edge=Counter()
for f in F:
    for a,b in zip(f,f[1:]+f[:1]):edge[a,b]+=1
assert all(v==1 and edge[b,a]==1 for (a,b),v in edge.items())
assert len(V)-len(edge)//2+len(F)==2
assert all(abs(sum(w.values())-1)<1e-9 and all(k in B and 0<v<=1 for k,v in w.items()) for w in W)
def area(v,t):
    a,b,c=[v[i] for i in t];return length(cross(diff(b,a),diff(c,a)))/2
base=[area(V,t) for t in T]
assert min(base)>1e-10
sets=[set(t) for t in T]
def label(t):return Counter(tags[i] for i in t).most_common(1)[0][0]
def analyze(v):
    tris=[make([v[i] for i in t]) for t in T]
    ids=sorted(range(len(T)),key=lambda i:tris[i][3][0][0])
    contacts=[];candidates=skipped=0
    for ai,i in enumerate(ids):
        a=tris[i];box=a[3]
        for j in ids[ai+1:]:
            b=tris[j];bb=b[3]
            if bb[0][0]>box[0][1]+1e-8:break
            if any(box[k][0]>bb[k][1]+1e-8 or bb[k][0]>box[k][1]+1e-8 for k in (1,2)):continue
            if sets[i]&sets[j]:skipped+=1;continue
            candidates+=1
            if hit(a,b):contacts.append([i,j])
    compressed=[i for i,t in enumerate(T) if area(v,t)/base[i]<.25]
    return {'candidates':candidates,'skippedSharedVertex':skipped,'contacts':len(contacts),'contactPairs':contacts,
            'contactRegionCounts':dict(Counter('/'.join(sorted((label(T[i]),label(T[j])))) for i,j in contacts)),
            'compressedTriangles':compressed,'compressionRegions':dict(Counter(label(T[i]) for i in compressed))}
R={'controls':'4/4 PASS','poses':{},'objParity':{},'limitations':'SAT contacts may be surface touches; ignores shared-vertex pairs and does not prove continuous-time clearance. No UV, normals or runtime validation.'}
for name,t in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]+[(f'sweep{i}',i/10) for i in range(1,10)]:
    v=pose(t);R['poses'][name]=analyze(v)
    if name in ('neutral','relaxed','half','curl'):
        o=read_obj(D/(name+'.obj'));delta=max(length(diff(a,b)) for a,b in zip(v,o));assert delta<1e-8;R['objParity'][name]=delta
# Real geometry rasterized into diagnostic contact sheet. Fixed orthographic
# cameras, scale and directional light for both candidates; painter sorting,
# flat face shading (not a Blender or game render).
baseDir=D.parent/'view-glove-candidate-v4-packed-20261209'
old=json.loads((baseDir/'glove-right-candidate.json').read_text(encoding='utf8'))
ov=[old['position'][i:i+3] for i in range(0,len(old['position']),3)]
of=[(i,i+1,i+2) for i in range(0,len(ov),3)]
def render(v,f,view,wire=False):
    im=Image.new('RGB',(400,400),(32,38,43));dr=ImageDraw.Draw(im)
    cam=unit(view);right=unit(cross((0,0,1),cam)) if abs(cam[2])<.95 else (1,0,0)
    up=unit(cross(cam,right));light=unit((-.35,.4,.85))
    center=(.015,0,0);scale=400/.24
    pv=[(200+dot(diff(p,center),right)*scale,200-dot(diff(p,center),up)*scale,dot(p,cam)) for p in v]
    for a in sorted(f,key=lambda a:sum(pv[i][2] for i in a)/len(a)):
        n=cross(diff(v[a[1]],v[a[0]]),diff(v[a[2]],v[a[0]]))
        if length(n)<1e-12:continue
        n=unit(n)
        if dot(n,cam)<=0:continue
        lum=.40+.57*max(0,dot(n,light))
        color=tuple(int(x*lum) for x in (157,172,129))
        dr.polygon([(pv[i][0],pv[i][1]) for i in a],fill=color,outline=(31,45,35) if wire else None)
    return im
sheet=Image.new('RGB',(1200,4*430),(20,25,30));d=ImageDraw.Draw(sheet)
for row,(name,v,f,wire) in enumerate([('V4 Packed / static',ov,of,False),('V5 / neutral',V,F,False),('V5 / curl',pose(1),F,False),('V5 / neutral topology',V,F,True)]):
    for col,(label,view) in enumerate([('Palm',(0,0,1)),('Back',(0,0,-1)),('Oblique',(-.32,.19,.33))]):
        x=col*400;y=row*430
        d.text((x+10,y+8),name+' | '+label,fill='white')
        sheet.paste(render(v,f,view,wire),(x,y+30))
sheet.save(D/'diagnostic-comparison.png')
(D/'independent-audit.json').write_text(json.dumps(R,indent=2),encoding='utf8')
print(json.dumps({'controls':R['controls'],'objParity':R['objParity'],'poses':{k:{'contacts':v['contacts'],'regions':v['contactRegionCounts'],'compressed':v['compressionRegions']} for k,v in R['poses'].items()}},indent=2))
