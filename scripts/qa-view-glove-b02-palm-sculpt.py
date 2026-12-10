"""3F-B02: bounded anatomical palm sculpt, immutable profile baseline; QA only."""
import copy, hashlib, heapq, json, math, sys, time, subprocess
from pathlib import Path
from datetime import datetime, timezone
from collections import defaultdict
from PIL import Image, ImageDraw
R=Path(__file__).resolve().parents[1]; Q=R/'qa-output'
P=Q/'view-glove-b02-organic-verified-20261209T142957580951Z'/'topology.json'
h=hashlib.sha256(P.read_bytes()).hexdigest()
assert h=='e180892be3cc80f88be1eef84601ee3ce39db0fe28129741ee9db68e6f357246'
d=json.loads(P.read_text()); c=copy.deepcopy(d)
V,F,T,tags=[d[k] for k in ('vertices','faces','triangles','vertexTags')]
adj=defaultdict(set); edges=set()
for f in F:
    for a,b in zip(f,f[1:]+f[:1]):
        adj[a].add(b); adj[b].add(a); edges.add(tuple(sorted((a,b))))
# Geodesic protection of all digit interfaces and already reconstructed web.
frozen={i for i,t in enumerate(tags) if t!='palm'}|{60,61,62,63,66,67,70,71,102,103}
dist=[float('inf')]*len(V); heap=[]
for i in frozen:dist[i]=0;heap.append((0,i))
heapq.heapify(heap)
while heap:
    di,i=heapq.heappop(heap)
    if di!=dist[i]:continue
    for j in adj[i]:
        dj=di+math.dist(V[i],V[j])
        if dj<dist[j]:dist[j]=dj;heapq.heappush(heap,(dj,j))
def smooth(a,b,x):
    t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t)
def gauss(x,y,cx,cy,sx,sy):
    return math.exp(-.5*((x-cx)/sx)**2-.5*((y-cy)/sy)**2)
changed=[]
for i,p in enumerate(V):
    if i in frozen:continue
    x,y,z=[a*1000 for a in p]
    m=smooth(2,23,dist[i]*1000)*smooth(5,22,x)
    # Long thenar oval, smaller ulnar ridge, depressed central palm.
    then=gauss(x,y,42,24,21,13)
    hypo=gauss(x,y,41,-29,25,11)
    hollow=gauss(x,y,43,-3,25,16)
    volar=smooth(-3,12,z)
    dorsal=1-smooth(-15,-2,z)
    wrist=smooth(61,90,x)
    # Smooth asymmetrical outline; no changes to skeleton or existing weights.
    dy=-(y+3)*(0.065*wrist+0.035*gauss(x,y,35,-38,22,18))
    dz=volar*(5.2*then+3.8*hypo-6.0*hollow)*(1-wrist)-dorsal*2.0*hollow*(1-wrist)
    dz-=wrist*(z-1.0)*.24
    q=[p[0],p[1]+m*dy/1000,p[2]+m*dz/1000]
    if math.dist(p,q)>1e-8:c['vertices'][i]=q;changed.append(i)
out=Q/('view-glove-b02-palm-sculpt-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
plan={'baseSHA256':h,'method':'Anatomical asymmetric volume redistribution on existing mesh; geodesic interface protection; wrist narrowing','fixed':'digit vertices, repaired web landmarks, topology, bones, weights; historical poses','criteria':'no detected contact regressions in historical matrix; compare strain, real section thickness and silhouettes; not anatomical or production certification','parametersMM':{'thenar':5.2,'hypothenar':3.8,'centralHollow':-6,'wristZScale':.76,'wristYScale':.935,'interfaceFade':[2,23]},'sources':['https://www.ncbi.nlm.nih.gov/books/NBK580533/','https://www.ncbi.nlm.nih.gov/books/NBK537229/','https://www.handsurgeryresource.net/surface-anatomy','https://pubmed.ncbi.nlm.nih.gov/28888568/','https://pubmed.ncbi.nlm.nih.gov/30068246/'],'note':'Amplitudes are artistic trial, not medical measurements; CMC axes not changed.'}
(out/'plan.json').write_text(json.dumps(plan,indent=2))
assert all(c[k]==d[k] for k in ('faces','triangles','weights','bones','vertexTags'))
(out/'topology.json').write_text(json.dumps(c))
# Reuse existing independently controlled SAT and pose definitions without running historical studies.
src=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(src.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
digits=['little','ring','middle','index','thumb']
def allf(f):return dict.fromkeys(digits,f)
poses=[(f'curl-{i}',allf(i/10),0) for i in range(11)]+[('relaxed',allf(.25),0)]+[(k,{k:1},0) for k in digits]+[(f'dense-{i}',allf(i/100),0) for i in range(91,100)]+[(f'stress-{i}',{'thumb':.5},i) for i in [-10,-11,-12,-13,-13.25,-13.5,-13.75,-14,-14.25,-14.5,-14.75,-15,15]]+[('index-thumb',{'index':.7,'thumb':.7},0),('little-ring',{'little':1,'ring':1},0),('asymmetric',{'little':1,'ring':.8,'middle':.6,'index':.35,'thumb':.5},0),('mixed-positive',{'index':.7,'thumb':.5},15)]
# Full historical baseline comparison, not a weaker matrix.
base0=[ns['area'](V,t) for t in T]
report={'plan':plan,'changedIDs':changed,'maxDisplacementMM':max(math.dist(a,b) for a,b in zip(V,c['vertices']))*1000,'cases':{}}
for name,data in [('profile',d),('palm-sculpt',c)]:
    v0=data['vertices'];base=[ns['area'](v0,t) for t in T]
    assert min(base)>1e-10
    ns.update(V=v0,F=F,T=T,tags=tags,base=base)
    rec={}
    for key,f,ang in poses:
        v=pose(data,f,ang);a=ns['analyze'](v)
        a['maxStretch']=max(math.dist(v[i],v[j])/math.dist(v0[i],v0[j]) for i,j in edges)
        a['minAreaRatio']=min(ns['area'](v,t)/r for t,r in zip(T,base))
        if key in digits:a['otherDigitMaxMM']=max(math.dist(v[i],v0[i]) for i,t in enumerate(tags) if t not in ('palm',key))*1000
        rec[key]=a
    report['cases'][name]={'poses':rec,'minRestAreaRatioVsProfile':min(a/b for a,b in zip(base,base0))}
    print(name,'states',len(rec),'contacts',sum(a['contacts'] for a in rec.values()),'curl',rec['curl-10']['maxStretch'],'compressed',len(rec['curl-10']['compressedTriangles']),flush=True)
    (out/'results.json').write_text(json.dumps(report,indent=2))
# Matched CPU views, not Blender. Same geometry projection and light per column.
sheet=Image.new('RGB',(1600,860),(20,25,30));dr=ImageDraw.Draw(sheet)
for row,(name,data) in enumerate([('Profile Preserving',d),('Palm sculpt',c)]):
    for col,(label,f,ang,view) in enumerate([('PALM',{},0,(0,0,1)),('OBLIQUE',{},0,(-.32,.19,.33)),('SIDE',{},0,(0,1,.05)),('CURL',allf(1),0,(-.32,.19,.33))]):
        im=ns['render'](pose(data,f,ang),F,view,False);x=col*400;y=row*430
        sheet.paste(im,(x,y+30));dr.text((x+8,y+7),name+' | '+label,fill='white')
sheet.save(out/'matched-cpu.png')
for name,t in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:
    with (out/(name+'.obj')).open('x') as fp:
        for p in pose(c,allf(t)):fp.write('v %.9f %.9f %.9f\n'%p)
        for f in F:fp.write('f '+' '.join(str(i+1) for i in f)+'\n')
assert hashlib.sha256(P.read_bytes()).hexdigest()==h
report['outputSHA256']=hashlib.sha256((out/'topology.json').read_bytes()).hexdigest()
report['statesPerCandidate']=len(poses)
(out/'results.json').write_text(json.dumps(report,indent=2))
print('DONE',report['outputSHA256'],len(changed),report['maxDisplacementMM'],flush=True)

