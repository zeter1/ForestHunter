"""Selected web geometry QA snapshot and independent validator input."""
from pathlib import Path
from collections import defaultdict
import subprocess
R=Path(__file__).resolve().parents[1]
src=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(src.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
prior=Q/'view-glove-b02-web-architecture-20261209T140435436952Z'
f=prior/'distal-web-shift.json';h=hashlib.sha256(f.read_bytes()).hexdigest()
d=json.loads(f.read_text());V,F,T,tags=[d[k] for k in ('vertices','faces','triangles','vertexTags')]
assert F==D['spatial']['faces'] and T==D['spatial']['triangles'] and d['weights']==D['spatial']['weights'] and d['bones']==D['spatial']['bones']
out=Q/('view-glove-b02-web-selected-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
(out/'topology.json').open('xb').write(f.read_bytes())
edges=Counter(tuple(sorted((a,b))) for face in F for a,b in zip(face,face[1:]+face[:1]))
assert all(n==2 for n in edges.values()) and len(V)-len(edges)+len(F)==2
links=defaultdict(lambda:defaultdict(set))
for face in F:
    for j,i in enumerate(face):
        a,b=face[j-1],face[(j+1)%len(face)];links[i][a].add(b);links[i][b].add(a)
for i,l in links.items():
    assert all(len(s)==2 for s in l.values())
    seen=set();todo=[next(iter(l))]
    while todo:
        n=todo.pop()
        if n not in seen:seen.add(n);todo.extend(l[n]-seen)
    assert len(seen)==len(l)
assert len(links)==len(V)
dig=['little','ring','middle','index','thumb']
for name,t in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:
    with (out/(name+'.obj')).open('x',encoding='utf8') as fp:
        for p in pose(d,dict.fromkeys(dig,t)):fp.write('v %.9f %.9f %.9f\n'%p)
        for face in F:fp.write('f '+' '.join(str(i+1) for i in face)+'\n')
v=pose(d,{'thumb':.5},-15)
ns.update(V=V,F=F,T=T,tags=tags,base=[ns['area'](V,t) for t in T])
a=ns['analyze'](v)
a['classification']=dict(Counter(cross_kind([v[k] for k in T[i]],[v[k] for k in T[j]]) for i,j in a['contactPairs']))
original=json.loads((prior/'results.json').read_text())['cases']['spatial']['poses']['stress--15']['contactPairs']
old=set(map(tuple,original));new=set(map(tuple,a['contactPairs']))
def vol(v):return sum(ns['dot'](v[i],ns['cross'](v[j],v[k]))/6 for i,j,k in T)
r={'sourceSHA256':h,'vertices':len(V),'triangles':len(T),'edges':len(edges),'euler':len(V)-len(edges)+len(F),'vertexLinks':'PASS','restVolumeRatioVsSpatial':vol(V)/vol(D['spatial']['vertices']),'curlVolumeRatio':vol(pose(d,dict.fromkeys(dig,1)))/vol(V),'stress':a,'persistingPairs':sorted(old&new),'newPairs':sorted(new-old),'removedPairs':sorted(old-new)}
print('LOCAL',a['classification'],'persist',len(old&new),'new',len(new-old),'removed',len(old-new),'rest volume',r['restVolumeRatioVsSpatial'],flush=True)
cmd=[sys.executable,'-B',str(R/'scripts/validate-view-glove-v5.py'),str(out)]
proc=subprocess.run(cmd,cwd=R,capture_output=True,text=True,encoding='utf8',errors='replace')
r['validator']={'command':cmd,'exitCode':proc.returncode,'stdout':proc.stdout,'stderr':proc.stderr}
assert h==hashlib.sha256(f.read_bytes()).hexdigest() and hashes=={k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in paths.items()}
(out/'selected-audit.json').open('x',encoding='utf8').write(json.dumps(r,indent=2))
print('VALIDATOR',proc.returncode,proc.stdout[-1200:],proc.stderr[-800:],flush=True)
sys.exit(proc.returncode)
