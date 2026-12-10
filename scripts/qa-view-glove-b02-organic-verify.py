"""QA-only immutable candidate comparison and independent validator."""
from pathlib import Path
from collections import defaultdict
import subprocess
R=Path(__file__).resolve().parents[1]
src=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(src.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
folders={'selected':'view-glove-b02-web-selected-20261209T140916159933Z','hermite':'view-glove-b02-organic-web-20261209T142717529250Z','profile':'view-glove-b02-organic-profile-20261209T142843700204Z'}
files={k:Q/v/'topology.json' for k,v in folders.items()}
sha={k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in files.items()}
assert sha['selected']=='339fa799add2fc1de55b37c29ad13e09477c40b8cfeb3efe9a4bcedd25920427'
models={k:json.loads(p.read_text()) for k,p in files.items()}
d=models['profile'];V,F,T,tags=[d[k] for k in ('vertices','faces','triangles','vertexTags')]
assert all(d[k]==models['selected'][k] for k in ('faces','triangles','weights','bones','vertexTags'))
assert all(abs(sum(w.values())-1)<1e-9 and all(k in d['bones'] and 0<a<=1 for k,a in w.items()) for w in d['weights'])
edges=Counter(tuple(sorted((a,b))) for face in F for a,b in zip(face,face[1:]+face[:1]))
assert all(n==2 for n in edges.values()) and len(V)-len(edges)+len(F)==2
links=defaultdict(lambda:defaultdict(set))
for f in F:
    for j,i in enumerate(f):
        a,b=f[j-1],f[(j+1)%len(f)];links[i][a].add(b);links[i][b].add(a)
for i,l in links.items():
    assert all(len(s)==2 for s in l.values())
    seen=set();todo=[next(iter(l))]
    while todo:
        n=todo.pop()
        if n not in seen:seen.add(n);todo.extend(l[n]-seen)
    assert len(seen)==len(l)
assert len(links)==len(V)
out=Q/('view-glove-b02-organic-verified-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
(out/'topology.json').open('xb').write(files['profile'].read_bytes())
dig=['little','ring','middle','index','thumb']
for name,t in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:
    with (out/(name+'.obj')).open('x',encoding='utf8') as fp:
        for p in pose(d,dict.fromkeys(dig,t)):fp.write('v %.9f %.9f %.9f\n'%p)
        for f in F:fp.write('f '+' '.join(str(i+1) for i in f)+'\n')
def vol(v):return sum(ns['dot'](v[i],ns['cross'](v[j],v[k]))/6 for i,j,k in T)
def normal(v,t):return ns['unit'](ns['cross'](ns['diff'](v[t[1]],v[t[0]]),ns['diff'](v[t[2]],v[t[0]])))
triEdges=defaultdict(list)
for i,t in enumerate(T):
    for a,b in zip(t,t[1:]+t[:1]):triEdges[tuple(sorted((a,b)))].append(i)
changed={i for i,(a,b) in enumerate(zip(V,models['selected']['vertices'])) if a!=b}
def angle(a,b):return math.degrees(math.acos(max(-1,min(1,ns['dot'](a,b)))))
r={'inputs':sha,'vertexLinks':'PASS','vertices':len(V),'triangles':len(T),'edges':len(edges),'euler':len(V)-len(edges)+len(F),'cases':{}}
sheet=Image.new('RGB',(1260,1080),(20,25,30));dr=ImageDraw.Draw(sheet)
strips=[[61,60,988,1000,1012,1024],[67,66,999,1011,1023,1035],[71,70,998,1010,1022,1034],[63,62,997,1009,1021,1033]]
for row,(name,data) in enumerate(models.items()):
    v=data['vertices'];q=pose(data,{'thumb':.5},-15)
    records=[]
    for e,ts in triEdges.items():
        if len(ts)!=2 or not (set(e)&changed):continue
        a,b=ts;u=angle(normal(v,T[a]),normal(v,T[b]));w=angle(normal(q,T[a]),normal(q,T[b]))
        records.append({'edge':e,'triangles':ts,'restNormalAngleDeg':u,'stressNormalAngleDeg':w,'changeDeg':w-u})
    r['cases'][name]={'restVolumeVsSelected':vol(v)/vol(models['selected']['vertices']),'curlVolumeVsRest':vol(pose(data,dict.fromkeys(dig,1)))/vol(v),'localDihedrals':records,'worstStressDihedralDeg':max(x['stressNormalAngleDeg'] for x in records)}
    print(name,'volume ratios',r['cases'][name]['restVolumeVsSelected'],r['cases'][name]['curlVolumeVsRest'],'max local normal angle',r['cases'][name]['worstStressDihedralDeg'],flush=True)
    near=changed|{i for t in T if set(t)&changed for i in t}
    localtris=[i for i,t in enumerate(T) if all(j in near for j in t)]
    for col,(vs,u,w,label) in enumerate([(v,0,1,'REST XY'),(q,0,1,'STRESS XY'),(q,0,2,'STRESS XZ')]):
        x0=col*420;y0=row*360;ctr=(.015,.05,.002);scale=7000
        def xy(i):return (x0+210+(vs[i][u]-ctr[u])*scale,y0+185-(vs[i][w]-ctr[w])*scale)
        dep=3-u-w
        dr.text((x0+8,y0+8),name+' | '+label,fill='white')
        for t in sorted(localtris,key=lambda k:sum(vs[i][dep] for i in T[k])):
            dr.polygon([xy(i) for i in T[t]],fill=(66,85,91),outline=(111,127,132))
        for s,color in zip(strips,[(255,177,76),(100,220,210),(255,110,110),(188,155,255)]):
            dr.line([xy(i) for i in s],fill=color,width=3)
            for i in s:
                x,y=xy(i);dr.ellipse((x-2,y-2,x+2,y+2),fill=color)
sheet.save(out/'local-sections.png')
cmd=[sys.executable,'-B',str(R/'scripts/validate-view-glove-v5.py'),str(out)]
proc=subprocess.run(cmd,cwd=R,capture_output=True,text=True,encoding='utf8',errors='replace')
r['validator']={'exitCode':proc.returncode,'stdout':proc.stdout,'stderr':proc.stderr}
assert sha=={k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in files.items()}
(out/'verification.json').write_text(json.dumps(r,indent=2),encoding='utf8')
print('VALIDATOR',proc.returncode,proc.stdout[-2500:],proc.stderr[-800:],flush=True)
sys.exit(proc.returncode)
