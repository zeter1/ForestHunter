"""QA-only first web meridian reconstruction; immutable baseline."""
from pathlib import Path
from collections import defaultdict
R=Path(__file__).resolve().parents[1]
src=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(src.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
p=Q/'view-glove-b02-web-selected-20261209T140916159933Z'
h=hashlib.sha256((p/'topology.json').read_bytes()).hexdigest()
assert h=='339fa799add2fc1de55b37c29ad13e09477c40b8cfeb3efe9a4bcedd25920427'
d=json.loads((p/'topology.json').read_text()); audit=json.loads((p/'selected-audit.json').read_text())
V,F,T,tags=[d[k] for k in ('vertices','faces','triangles','vertexTags')]
adj=defaultdict(set); edges=set()
for f in F:
    for a,b in zip(f,f[1:]+f[:1]):
        adj[a].add(b);adj[b].add(a);edges.add(tuple(sorted((a,b))))
pairs=audit['stress']['contactPairs']
hot={i for pair in pairs for t in pair for i in T[t]}
# Actual connected meridians, fixed index border -> thumb aperture -> rings 1..4.
strips=[[61,60,988,1000,1012,1024],[67,66,999,1011,1023,1035],
        [71,70,998,1010,1022,1034],[63,62,997,1009,1021,1033]]
assert all(b in adj[a] for s in strips for a,b in zip(s,s[1:]))
out=Q/('view-glove-b02-organic-profile-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
plan={'hypothesis':'Aperture protrudes beyond early thumb rings along wrist axis, producing a reentrant web bend; reconstruct connected meridians as cubic curves with pinned index border and third ring, blend shoulders around circumference; weights and bones unchanged.',
      'strips':strips,'criteria':'zero ordinary/isolated/mixed contacts and no other-digit movement, fewer stress crossings without new regional defects, no unexplained full curl strain/compression regression, finite rest triangles and visual review; reject if not met.',
      'parameters':{'curve':'Hermite fixed endpoints, start tangent along wrist axis, end tangent from next ring; sample at 0.55,0.72,0.87; preserve original Z profile; shoulder blend half adjacent displacement'},'limits':'local geometry only, not full retopology or anatomical certification; historical fixed-axis stress unchanged; discrete nonincident SAT.'}
(out/'plan.json').write_text(json.dumps(plan,indent=2),encoding='utf8')
print('OUTPUT',out,flush=True)
sub=ns['diff'];dot=ns['dot'];cross=ns['cross'];unit=ns['unit']
def normal(v,t):return unit(cross(sub(v[t[1]],v[t[0]]),sub(v[t[2]],v[t[0]])))
def section(v,s):
    return {'pointsMM':[[1000*x for x in v[i]] for i in s],
            'lengthMM':[1000*math.dist(v[a],v[b]) for a,b in zip(s,s[1:])],
            'turnDeg':[math.degrees(math.acos(max(-1,min(1,dot(unit(sub(v[b],v[a])),unit(sub(v[c],v[b]))))))) for a,b,c in zip(s,s[1:],s[2:])]}
def local(data):
    v=data['vertices'];q=pose(data,{'thumb':.5},-15)
    return {'pairs':[{'ids':[a,b],'vertices':[T[a],T[b]],'tags':[[tags[i] for i in T[t]] for t in (a,b)],'sharedVertices':sorted(set(T[a])&set(T[b]))} for a,b in pairs],
    'vertices':[{'id':i,'tag':tags[i],'neighbors':sorted(adj[i]),'restMM':[1000*x for x in v[i]],'stressMM':[1000*x for x in q[i]],'weights':data['weights'][i]} for i in sorted(hot)],
    'edges':[{'ids':[i,j],'restMM':math.dist(v[i],v[j])*1000,'ratio':math.dist(q[i],q[j])/math.dist(v[i],v[j]),'cmcGradient':abs(data['weights'][i].get('thumb.CMC',0)-data['weights'][j].get('thumb.CMC',0))} for i,j in sorted(edges) if i in hot and j in hot],
    'sections':[{'ids':s,'rest':section(v,s),'stress':section(q,s)} for s in strips],
    'thicknessProxyMM':{key:[1000*math.dist(v[a],v[b]),1000*math.dist(q[a],q[b])] for key,a,b in [('index-border',61,63),('thumb-aperture',60,62),('ring1',988,997),('ring2',1000,1009),('ring3',1012,1021)]},
    'triangles':[{'id':t,'areaRatio':ns['area'](q,T[t])/ns['area'](v,T[t])} for t in sorted({i for pair in pairs for i in pair})]}
# Cubic meridian reconstruction with three interior points; neighboring meridians
# receive half displacement to avoid abrupt circumferential discontinuity.
c=copy.deepcopy(d);delta={}
for s in strips:
    a=V[s[0]];b=V[s[4]];l=math.dist(a,b)
    t0=(l,0,0);t1=tuple(x*l*.7 for x in unit(sub(V[s[5]],b)))
    for i,t in zip(s[1:4],(.55,.72,.87)):
        p1=[(2*t**3-3*t*t+1)*a[j]+(t**3-2*t*t+t)*t0[j]+(-2*t**3+3*t*t)*b[j]+(t**3-t*t)*t1[j] for j in range(3)]
        p1[2]=V[i][2] # preserve cross-section heights
        delta[i]=sub(p1,V[i])
for a,b in [(102,60),(103,62),(989,988),(996,997),(1001,1000),(1008,1009)]:
    assert a in adj[b];delta[a]=tuple(.5*x for x in delta[b])
for i,u in delta.items():c['vertices'][i]=[x+y for x,y in zip(V[i],u)]
assert c['weights']==d['weights'] and c['bones']==d['bones'] and c['faces']==F
(out/'topology.json').write_text(json.dumps(c),encoding='utf8')
digits=['little','ring','middle','index','thumb']
def allf(f):return dict.fromkeys(digits,f)
poses=[(f'curl-{i}',allf(i/10),0) for i in range(11)]+[('relaxed',allf(.25),0)]+[(k,{k:1},0) for k in digits]+[(f'dense-{i}',allf(i/100),0) for i in range(91,100)]+[(f'stress-{i}',{'thumb':.5},i) for i in [-10,-11,-12,-13,-13.25,-13.5,-13.75,-14,-14.25,-14.5,-14.75,-15,15]]+[('index-thumb',{'index':.7,'thumb':.7},0),('little-ring',{'little':1,'ring':1},0),('asymmetric',{'little':1,'ring':.8,'middle':.6,'index':.35,'thumb':.5},0),('mixed-positive',{'index':.7,'thumb':.5},15)]
start=time.monotonic();report={'inputSHA256':h,'plan':plan,'changedIDs':sorted(delta),'cases':{}}
for name,data in [('selected',d),('profile-preserving',c)]:
    v0=data['vertices'];base=[ns['area'](v0,t) for t in T]
    assert min(base)>1e-12
    ns.update(V=v0,F=F,T=T,tags=tags,base=base)
    rec={}
    for key,f,ang in poses:
        v=pose(data,f,ang);a=ns['analyze'](v)
        a['maxStretch']=max(math.dist(v[i],v[j])/math.dist(v0[i],v0[j]) for i,j in edges)
        a['minAreaRatio']=min(ns['area'](v,t)/r for t,r in zip(T,base))
        if key in digits:a['otherDigitMaxMM']=max(math.dist(v[i],v0[i]) for i,t in enumerate(tags) if t not in ('palm',key))*1000
        rec[key]=a
    report['cases'][name]={'poses':rec,'local':local(data),'minRestAreaRatioVsSelected':min(a/ns['area'](V,t) for a,t in zip(base,T))}
    print(name,'ordinary',max(a['contacts'] for k,a in rec.items() if not k.startswith('stress')),'stress',[(k,a['contacts']) for k,a in rec.items() if k.startswith('stress')],'curl strain',rec['curl-10']['maxStretch'],'compressed',len(rec['curl-10']['compressedTriangles']),flush=True)
# Matched actual geometry, same diagnostic camera.
sheet=Image.new('RGB',(1200,860),(20,25,30));dr=ImageDraw.Draw(sheet)
for row,(name,data) in enumerate([('Selected',d),('Profile preserving',c)]):
    for col,(label,f,ang) in enumerate([('REST',{},0),('CURL',allf(1),0),('STRESS -15',{'thumb':.5},-15)]):
        v=pose(data,f,ang);im=ns['render'](v,F,(-.32,.19,.33),False);x=col*400;y=row*430
        sheet.paste(im,(x,y+30));dr.text((x+8,y+7),name+' | '+label,fill='white')
sheet.save(out/'matched-cpu.png')
old=set(map(tuple,report['cases']['selected']['poses']['stress--15']['contactPairs']))
new=set(map(tuple,report['cases']['profile-preserving']['poses']['stress--15']['contactPairs']))
report['stressPairDelta']={'persisting':sorted(old&new),'new':sorted(new-old),'removed':sorted(old-new)}
report['seconds']=time.monotonic()-start
assert h==hashlib.sha256((p/'topology.json').read_bytes()).hexdigest()
(out/'results.json').write_text(json.dumps(report,indent=2),encoding='utf8')
print('PAIR DELTA',report['stressPairDelta'],'seconds',report['seconds'],flush=True)
