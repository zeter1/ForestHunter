"""3F-B02 V5 topology/skin study. Standard-library only, QA-only.
Run: python scripts/prototype-view-glove-v5d.py
Creates a NEW timestamped directory, never replaces V4 Packed.
Axes match V4: +X wrist, +Y thumb, +Z palmar. Units: metres.
Original procedural geometry; no third-party art.
"""
import json, math, hashlib
from pathlib import Path
from datetime import datetime, timezone
from collections import defaultdict, Counter, deque

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'qa-output'/('view-glove-candidate-v5d-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'))
OUT.mkdir(parents=True,exist_ok=False)
V=[]; F=[]; W=[]; TAG=[]; B={'palm':{'parent':None,'pivot':[.078,-.004,0],'axis':[0,1,0]}}
def add(a,b): return tuple(x+y for x,y in zip(a,b))
def sub(a,b): return tuple(x-y for x,y in zip(a,b))
def mul(a,s): return tuple(x*s for x in a)
def dot(a,b): return sum(x*y for x,y in zip(a,b))
def cross(a,b): return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def norm(a): return math.sqrt(dot(a,a))
def unit(a): return mul(a,1/norm(a))
def lerp(a,b,t): return add(mul(a,1-t),mul(b,t))
def mean(a): return tuple(sum(v[i] for v in a)/len(a) for i in range(3))
def smooth(t):
    t=max(0,min(1,t));return t*t*(3-2*t)
def vertex(p,w=None,tag='palm'):
    V.append(tuple(p)); W.append(w or {'palm':1.}); TAG.append(tag); return len(V)-1
def face(*a): F.append(tuple(a))
# Palm structured boundary grid: four 3x3 apertures separated by web strips.
# Widths differ per digit; distal knuckle line is staggered, palm thickens
# centrally and tapers toward wrist. Side aperture is a separate thumb web.
specs=[('little',-.035,.018,.060,-.005),('ring',-.013,.020,.078,-.001),
       ('middle',.011,.022,.085,.001),('index',.035,.021,.078,.003)]
ys=[]; holes=[]
for name,cy,w,L,splay in specs:
    j=len(ys);ys.extend(cy+w*(k/3-.5) for k in range(4)); holes.append(j)
ny=len(ys)-1
xs=[0,.012,.024,.036,.048,.062,.078,.092,.104]
nx=len(xs)-1; nz=3
grid={}
def G(i,j,k):
    key=(i,j,k)
    if key in grid:return grid[key]
    u=xs[i]/xs[-1]; y=ys[j]; q=(y+.001)/.045
    distal=-.011+.012*abs(q)**1.6
    x=xs[i]+distal*(1-u)**2
    yy=y*(1-.35*smooth((u-.35)/.48))-.004*smooth(u)
    t=k/nz*2-1
    thick=(.011+.010*math.sin(math.pi*min(1,u/.9))+.008*smooth((u-.58)/.30))
    # flattened cross-section with rounded transverse shoulders
    thick*=1-.24*abs(q)**2
    z=.0025*math.sin(math.pi*u)+t*thick
    if t>0:z+=.003*math.sin(math.pi*u)*math.exp(-((q-.55)/.4)**2)*t
    if 0<k<nz and j in (0,ny):yy+=math.copysign(.002*(1-t*t),q)
    grid[key]=vertex((x,yy,z));return grid[key]
for i in range(nx):
    for j in range(ny):
        for k in (0,nz):face(G(i,j,k),G(i+1,j,k),G(i+1,j+1,k),G(i,j+1,k))
    for k in range(nz):
        for j in (0,ny):
            if j==ny and 1<=i<4:continue
            face(G(i,j,k),G(i+1,j,k),G(i+1,j,k+1),G(i,j,k+1))
for j in range(ny):
    for k in range(nz):
        face(G(nx,j,k),G(nx,j+1,k),G(nx,j+1,k+1),G(nx,j,k+1))
        if not any(h<=j<h+3 for h in holes):
            face(G(0,j,k),G(0,j+1,k),G(0,j+1,k+1),G(0,j,k+1))
def boundary(get):
    return [get(j,0) for j in range(3)]+[get(3,k) for k in range(3)]+[get(j,3) for j in range(3,0,-1)]+[get(0,k) for k in range(3,0,-1)]
def digit(name,root,length,axis,width,depth,breaks,labels,lat):
    c=mean([V[i] for i in root]); axis=unit(axis)
    lateral=unit(sub(lat,mul(axis,dot(lat,axis))))
    palmar=unit(cross(lateral,axis))
    if palmar[2]<0:palmar=mul(palmar,-1)
    bend=unit(cross(axis,palmar))
    # Joint bones: thumb CMC/MCP/IP; fingers MCP/PIP/DIP.
    parent='palm'; names=[]
    for t,label in zip(breaks,labels):
        bone=name+'.'+label; names.append(bone)
        B[bone]={'parent':parent,'pivot':add(c,mul(axis,length*t)),
                 'tip':add(c,mul(axis,length*(breaks[len(names)] if len(names)<3 else 1))),
                 'axis':bend,'longitudinal':axis}
        parent=bone
    # True quad rings bracketing each joint, not voxel remesh.
    levels=sorted(set([.045,.105,.19,.27,.85,.93,.975]+[round(t+d,4) for t in breaks[1:] for d in (-.105,0,.105)]))
    # Preserve the axial offset of the oblique thumb aperture until the
    # web can transition gradually to cross sections normal to the ray.
    if name=='thumb':
        B[names[0]]['pivot']=sub(c,mul(axis,.016))
    prev=root
    for t in levels:
        # Ring is wider near MCP/PIP and narrows toward tip, with slight flattened pads.
        knuckle=sum(.085*math.exp(-((t-j)/.065)**2) for j in breaks[1:])
        taper=(1-.31*t+knuckle)*math.sqrt(max(.05,1-((max(0,t-.86))/.14)**2))
        center=add(c,mul(axis,length*t))
        # perimeter ordering matches the rectangular aperture; equal angular spacing.
        current=[]
        for k,r in enumerate(root):
            a=-math.pi*.75+k*math.tau/12
            ellipse=add(center,add(mul(lateral,math.cos(a)*width*taper),mul(palmar,math.sin(a)*depth*taper)))
            # preserve root ordering even where basis orientation flips
            d=sub(V[r],c)
            # root coordinates determine angle independently of traversal direction.
            # use normalized side/depth to give square-to-round transition.
            a=math.atan2(dot(d,palmar)/depth,dot(d,lateral)/width)
            ellipse=add(center,add(mul(lateral,math.cos(a)*width*taper),mul(palmar,math.sin(a)*depth*taper)))
            if name=='thumb':
                # Sweep each root point monotonically along the ray while
                # blending transverse radius and axial skew separately.
                radial=smooth(t/.27); axial=smooth(t/.42)
                axialOffset=dot(d,axis)
                rootRadial=sub(d,mul(axis,axialOffset))
                targetRadial=sub(ellipse,center)
                ellipse=add(center,add(lerp(rootRadial,targetRadial,radial),mul(axis,axialOffset*(1-axial))))
            elif t<.105:
                ellipse=lerp(add(V[r],mul(axis,length*t)),ellipse,smooth(t/.105))
            if t<.19:
                a=smooth(t/.19);weights={'palm':1-a,names[0]:a}
            else:
                weights={names[0]:1.}
                for j,br in enumerate(breaks[1:]):
                    a=smooth((t-br+.105)/.21)
                    if a>0:weights={names[j]:1-a,names[j+1]:a}
            current.append(vertex(ellipse,{k:w for k,w in weights.items() if w>1e-10},name))
        for i in range(12):face(prev[i],prev[(i+1)%12],current[(i+1)%12],current[i])
        prev=current
    tip=vertex(add(c,mul(axis,length)),{names[-1]:1.},name)
    for i in range(12):face(prev[i],prev[(i+1)%12],tip)
for (name,cy,w,L,splay),j in zip(specs,holes):
    digit(name,boundary(lambda a,b:G(0,j+a,b)),L,(-1,splay*10,.025),w*.48,.0095 if name!='little' else .008, [0,.5,.5+.5*(.5 if name=='little' else 1.3/2.3)],['MCP','PIP','DIP'],(0,1,0))
digit('thumb',boundary(lambda a,b:G(1+a,ny,b)),.064,(-.63,.74,.24),.012,.011,[0,.48,.76],['CMC','MCP','IP'],(1,0,0))
# Orient a closed connected mesh by shared directed edges.
edges=defaultdict(list)
for i,f in enumerate(F):
    for a,b in zip(f,f[1:]+f[:1]):edges[tuple(sorted((a,b)))].append((i,a,b))
assert all(len(e)==2 for e in edges.values()),'nonmanifold edges'
adj=defaultdict(list)
for (a,b),es in edges.items():
    (i,x,y),(j,z,w)=es
    adj[i].append((j,x==z));adj[j].append((i,x==z))
flip={0:False};queue=deque([0])
while queue:
    i=queue.popleft()
    for j,same in adj[i]:
        val=flip[i]^same
        if j in flip:assert flip[j]==val,'nonorientable'
        else:flip[j]=val;queue.append(j)
assert len(flip)==len(F)
F=[tuple(reversed(f)) if flip[i] else f for i,f in enumerate(F)]
def triangles():return [(f[0],f[j],f[j+1]) for f in F for j in range(1,len(f)-1)]
def volume(v,ts):return sum(dot(v[a],cross(v[b],v[c]))/6 for a,b,c in ts)
T=triangles()
if volume(V,T)<0:F=[tuple(reversed(f)) for f in F];T=triangles()
assert len(V)-len(edges)+len(F)==2
# Vertex link must be a single cycle (edge counts alone miss pinched vertices).
links=defaultdict(lambda:defaultdict(set))
for f in F:
    for j,v in enumerate(f):
        a,b=f[j-1],f[(j+1)%len(f)];links[v][a].add(b);links[v][b].add(a)
for v,link in links.items():
    assert all(len(n)==2 for n in link.values())
    seen=set();todo=[next(iter(link))]
    while todo:
        n=todo.pop()
        if n not in seen:seen.add(n);todo.extend(link[n]-seen)
    assert len(seen)==len(link)
assert len(links)==len(V)
assert all(abs(sum(w.values())-1)<1e-9 and all(k in B and 0<w<=1 for k,w in w.items()) for w in W)
def rotate(p,base,axis,a):
    d=sub(p,base);a=math.radians(a);s,c=math.sin(a),math.cos(a)
    return add(base,add(add(mul(d,c),mul(cross(axis,d),s)),mul(axis,dot(axis,d)*(1-c))))
def skin(angles):
    out=[]
    for p,w in zip(V,W):
        q=(0.,0.,0.)
        for bone,weight in w.items():
            r=p
            while bone!='palm':
                b=B[bone];r=rotate(r,b['pivot'],b['axis'],angles.get(bone,0));bone=b['parent']
            q=add(q,mul(r,weight))
        out.append(q)
    return out
def obj(name,verts):
    with (OUT/(name+'.obj')).open('x',encoding='utf8') as f:
        f.write('# Forest Hunter original QA topology, metres\n')
        for p in verts:f.write('v %.9f %.9f %.9f\n'%p)
        for q in F:f.write('f '+' '.join(str(i+1) for i in q)+'\n')
def area(v,t):
    a,b,c=[v[i] for i in t];return norm(cross(sub(b,a),sub(c,a)))/2
baseArea=[area(V,t) for t in T]
assert min(baseArea)>1e-10
def percent(a,p):return sorted(a)[round((len(a)-1)*p)]
def metrics(v):
    ratios=[area(v,t)/a for t,a in zip(T,baseArea)]
    stretch=[norm(sub(v[a],v[b]))/norm(sub(V[a],V[b])) for a,b in edges]
    return {'minAreaRatio':min(ratios),'maxAreaRatio':max(ratios),'areaBelowQuarter':sum(x<.25 for x in ratios),'edgeStretchP95':percent(stretch,.95),'edgeStretchMax':max(stretch),'edgeCompressionMin':min(stretch),'volumeRatio':volume(v,T)/volume(V,T)}
report={'vertices':len(V),'faces':len(F),'faceTypes':dict(Counter(len(f) for f in F)),'triangles':len(T),'euler':len(V)-len(edges)+len(F),'nonmanifoldEdges':0,'pinchedVertices':0,'components':1,'bones':len(B),'normalizedWeights':True,'restMinTriangleArea':min(baseArea),'poseMetrics':{},'independentDigits':{},'limitations':['No UV/texture/normal export','No collision audit or Blender rig comparison','CPU mathematical linear blend skinning, no browser/GPU or artistic acceptance']}
for name in ['little','ring','middle','index','thumb']:
    angles={k:25 for k in B if k.startswith(name+'.')}
    v=skin(angles)
    movement=[norm(sub(a,b)) for a,b in zip(v,V)]
    own=max(m for m,t in zip(movement,TAG) if t==name)
    other=max(m for m,t in zip(movement,TAG) if t!=name)
    assert own>.005 and other<1e-12
    report['independentDigits'][name]={'ownMaxM':own,'otherMaxM':other}
for pose,factor in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:
    angles={k:factor*({'MCP':45,'PIP':60,'DIP':35,'CMC':20,'IP':35}[k.split('.')[1]]) for k in B if k!='palm'}
    v=skin(angles);report['poseMetrics'][pose]=metrics(v);obj(pose,v)
for i in range(1,10):
    factor=i/10
    v=skin({k:factor*({'MCP':45,'PIP':60,'DIP':35,'CMC':20,'IP':35}[k.split('.')[1]]) for k in B if k!='palm'})
    report['poseMetrics']['sweep'+str(i)]=metrics(v)
data={'vertices':V,'faces':F,'triangles':T,'weights':W,'bones':B,'vertexTags':TAG}
(OUT/'topology.json').write_text(json.dumps(data,separators=(',',':')),encoding='utf8')
(OUT/'audit.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print(OUT);print(json.dumps(report,indent=2))
