"""Bounded local CMC web support experiment. QA only."""
from pathlib import Path
R=Path(__file__).resolve().parents[1]
src=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(src.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
d=D['spatial']; V=d['vertices'];F=d['faces'];T=d['triangles'];tags=d['vertexTags']
edges={tuple(sorted((a,b))) for face in F for a,b in zip(face,face[1:]+face[:1])}
root={a for e in edges for a,b in (e,e[::-1]) if tags[a]=='palm' and tags[b]=='thumb'}
fixed={a for e in edges for a,b in (e,e[::-1]) if tags[a]=='palm' and tags[b] not in ('palm','thumb')}
def smooth(t):
    t=max(0,min(1,t));return t*t*(3-2*t)
# Local distal-web support, with fixed digit apertures and unchanged skeleton and rest mesh.
def variant(radius,fade):
    x=copy.deepcopy(d);b=x['bones']['thumb.CMC'];changed=[]
    for i,p in enumerate(V):
        if tags[i]!='palm' or i in fixed or i in root:continue
        dr=min(math.dist(p,V[j]) for j in root)
        df=min(math.dist(p,V[j]) for j in fixed)
        s=ns['dot'](ns['diff'](p,b['pivot']),b['longitudinal'])
        w=smooth(s/.030)*(1-smooth(dr/radius))*smooth(df/fade)
        old=x['weights'][i].get('thumb.CMC',0)
        if w>old+1e-10:
            x['weights'][i]={'thumb.CMC':w,'palm':1-w} if w<1 else {'thumb.CMC':1.}
            changed.append(i)
    return x,changed
out=Q/('view-glove-b02-cmc-web-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
cases={'spatial':(d,[]),'local-support-A':variant(.030,.008),'local-support-B':variant(.036,.006)}
report={'criteria':'No new ordinary curl or independent contacts; reduce negative stress contacts, no worsening max strain/compression at full curl; preserve remote digit aperture weights. Two candidates only, not anatomical calibration.','cases':{},'inputs':hashes}
start=time.monotonic()
digits=['little','ring','middle','index','thumb']
def allf(f):return dict.fromkeys(digits,f)
poses=[(f'curl-{i}',allf(i/10),0) for i in range(11)]+[(k,{k:1},0) for k in digits]+[(f'stress-{i}',{'thumb':.5},i) for i in [-10,-11,-12,-13,-14,-15,15]]
for name,(data,changed) in cases.items():
    ns.update(V=V,F=F,T=T,tags=tags,base=[ns['area'](V,t) for t in T])
    assert all(abs(sum(w.values())-1)<1e-9 and all(0<a<=1 for a in w.values()) for w in data['weights'])
    rec={};report['cases'][name]={'changed':changed,'poses':rec}
    for key,f,ang in poses:
        v=pose(data,f,ang);a=ns['analyze'](v)
        a['maxStretch']=max(math.dist(v[i],v[j])/math.dist(V[i],V[j]) for i,j in edges)
        a['minAreaRatio']=min(ns['area'](v,t)/r for t,r in zip(T,ns['base']))
        if key=='thumb':
            a['palmMaxMM']=max(math.dist(v[i],V[i]) for i,t in enumerate(tags) if t=='palm')*1000
            a['otherDigitMaxMM']=max(math.dist(v[i],V[i]) for i,t in enumerate(tags) if t not in ('palm','thumb'))*1000
        rec[key]=a
    print(name,'changed',len(changed),'curl',[(k,v['contacts']) for k,v in rec.items() if k.startswith('curl')],'stress',[(k,v['contacts']) for k,v in rec.items() if k.startswith('stress')],'max',rec['curl-10']['maxStretch'],'compressed',len(rec['curl-10']['compressedTriangles']),'palmMM',rec['thumb']['palmMaxMM'],flush=True)
    if changed:(out/(name+'.json')).open('x',encoding='utf8').write(json.dumps(data))
report['seconds']=time.monotonic()-start
assert hashes=={k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in paths.items()}
(out/'results.json').open('x',encoding='utf8').write(json.dumps(report,indent=2))
print('DONE',report['seconds'],flush=True)
