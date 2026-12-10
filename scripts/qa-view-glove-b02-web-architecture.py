"""QA-only distal first-web geometry and isolated old-CMC control.
Historical data are read-only; outputs use unique directories."""
from pathlib import Path
import heapq
from collections import defaultdict
R=Path(__file__).resolve().parents[1]
src=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(src.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
d=D['spatial']; V=d['vertices']; F=d['faces']; T=d['triangles']; tags=d['vertexTags']
edges={tuple(sorted((a,b))) for f in F for a,b in zip(f,f[1:]+f[:1])}
adj=defaultdict(set)
for i,j in edges:adj[i].add(j);adj[j].add(i)
root={i for i in adj if tags[i]=='palm' and any(tags[j]=='thumb' for j in adj[i])}
fixed={i for i in adj if tags[i]=='palm' and any(tags[j] not in ('palm','thumb') for j in adj[i])}
audit=json.loads((Q/'view-glove-b02-cmc-audit-20261209T1349880441Z/results.json').read_text())
assert hashes==audit['inputs']
pairs=audit['cases']['spatial']['angles']['-15']['contactPairs']
hottris={i for pair in pairs for i in pair}
hotverts={i for t in hottris for i in T[t]}
seeds=hotverts & root
assert seeds and hotverts & fixed
out=Q/('view-glove-b02-web-architecture-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
plan={'hypothesis':'Distal thumb aperture and first ring approach fixed index aperture. Move actual conflicting thumb-root surface wristward with geodesic falloff, preserve index aperture, bones, weights; separately test old CMC geometry-only plus isolated little-MCP pivot. No clinical calibration.',
      'criteria':'Zero neutral/ordinary/isolated contacts; reduce -15 contacts; no increased full-curl max strain or compressed count vs Spatial; finite nondegenerate rest triangles, unchanged topology, normalized weights, independent nonmoving digits. Reject variants not meeting all gates.',
      'parameters':{'wristwardShiftMM':3,'geodesicFalloffMM':28,'seedIDs':sorted(seeds)},
      'limits':'Geometric perturbation not retopology or anatomical certification. Discrete nonincident SAT; unchanged vertex IDs.'}
(out/'plan.json').open('x',encoding='utf8').write(json.dumps(plan,indent=2))
# Distances on actual surface edges, not Euclidean proximity across thin web.
dist={i:0. for i in seeds}; heap=[(0.,i) for i in seeds];heapq.heapify(heap)
while heap:
    di,i=heapq.heappop(heap)
    if di!=dist[i]:continue
    for j in adj[i]:
        if j in fixed or tags[j] not in ('palm','thumb'):continue
        nd=di+math.dist(V[i],V[j])
        if nd<dist.get(j,.028) and nd<.028:
            dist[j]=nd;heapq.heappush(heap,(nd,j))
def smooth(x):return x*x*(3-2*x)
local=copy.deepcopy(d)
for i,di in dist.items():
    p=local['vertices'][i];p[0]+=.003*(1-smooth(di/.028))
assert all(local['vertices'][i]==V[i] for i in fixed)
old=copy.deepcopy(D['geometry_only']);old['bones']['little.MCP']=copy.deepcopy(d['bones']['little.MCP'])
cases={'spatial':d,'old-cmc-little-control':old,'distal-web-shift':local}
digits=['little','ring','middle','index','thumb']
def allf(f):return dict.fromkeys(digits,f)
poses=[(f'curl-{i}',allf(i/10),0) for i in range(11)]+[('relaxed',allf(.25),0)]+[(k,{k:1},0) for k in digits]+[(f'stress-{i}',{'thumb':.5},i) for i in [-10,-11,-12,-13,-14,-15,15]]
report={'inputs':hashes,'plan':plan,'cases':{},'local':{}}
start=time.monotonic()
for name,data in cases.items():
    v0=data['vertices']; base=[ns['area'](v0,t) for t in T]
    assert data['faces']==F and data['triangles']==T
    assert min(base)>1e-12
    assert all(abs(sum(w.values())-1)<1e-9 and all(k in data['bones'] and 0<a<=1 for k,a in w.items()) for w in data['weights'])
    ns.update(V=v0,F=F,T=T,tags=tags,base=base)
    rec={}
    for key,f,ang in poses:
        v=pose(data,f,ang);a=ns['analyze'](v)
        a['maxStretch']=max(math.dist(v[i],v[j])/math.dist(v0[i],v0[j]) for i,j in edges)
        a['minAreaRatio']=min(ns['area'](v,t)/r for t,r in zip(T,base))
        if key in digits:
            a['otherDigitMaxMM']=max(math.dist(v[i],v0[i]) for i,t in enumerate(tags) if t not in ('palm',key))*1000
        rec[key]=a
    restRatio=min(a/ns['area'](V,t) for a,t in zip(base,T))
    report['cases'][name]={'poses':rec,'minRestAreaRatioVsSpatial':restRatio,'changedGeometry':sum(a!=b for a,b in zip(V,v0))}
    print(name,'ordinary',max(a['contacts'] for k,a in rec.items() if k.startswith('curl') or k=='relaxed'),'isolate',max(rec[k]['contacts'] for k in digits),'stress',[(k,a['contacts']) for k,a in rec.items() if k.startswith('stress')],'curl strain',rec['curl-10']['maxStretch'],'compressed',len(rec['curl-10']['compressedTriangles']),flush=True)
    if name!='spatial':(out/(name+'.json')).open('x',encoding='utf8').write(json.dumps(data))
# Local edge gradients and rest/deformed triangle ratios with orientation change.
v=pose(d,{'thumb':.5},-15)
localedges=sorted(e for e in edges if e[0] in hotverts or e[1] in hotverts)
def normal(v,t):return ns['unit'](ns['cross'](ns['diff'](v[t[1]],v[t[0]]),ns['diff'](v[t[2]],v[t[0]])))
report['local']={'vertices':[{'id':i,'tag':tags[i],'root':i in root,'fixed':i in fixed,'neighbors':sorted(adj[i]),'rest':V[i],'posed':v[i],'weights':d['weights'][i],'displacementMM':math.dist(V[i],v[i])*1000} for i in sorted(hotverts)],
'edges':[{'ids':[i,j],'restMM':math.dist(V[i],V[j])*1000,'ratio':math.dist(v[i],v[j])/math.dist(V[i],V[j]),'cmcGradient':abs(d['weights'][i].get('thumb.CMC',0)-d['weights'][j].get('thumb.CMC',0))} for i,j in localedges],
'triangles':[{'id':t,'areaRatio':ns['area'](v,T[t])/ns['area'](V,T[t]),'normalDot':ns['dot'](normal(V,T[t]),normal(v,T[t]))} for t in sorted(hottris)],
'changedIDs':sorted(dist)}
# Same local camera, scale and triangle IDs in both views; filled triangles
# are actual contact triangles from historical audit, not generated imagery.
near=hotverts|{j for i in hotverts for j in adj[i]}
localtris=[i for i,t in enumerate(T) if all(j in near for j in t)]
sheet=Image.new('RGB',(1400,1050),(22,28,33));dr=ImageDraw.Draw(sheet)
panels=[('Spatial REST',V),('Spatial -15 deg',v),('Web shift -15 deg',pose(local,{'thumb':.5},-15))]
center=[sum(V[i][j] for i in hotverts)/len(hotverts) for j in range(3)]
for row,(label,vs) in enumerate(panels):
    for col,(u,w) in enumerate([(0,1),(0,2)]):
        ox=col*700;oy=row*350
        scale=6500
        def xy(i):return (ox+350+(vs[i][u]-center[u])*scale,oy+175-(vs[i][w]-center[w])*scale)
        depth=3-u-w
        dr.text((ox+12,oy+8),label+(' | XY' if col==0 else ' | XZ'),fill='white')
        for t in sorted(localtris,key=lambda k:sum(vs[i][depth] for i in T[k])):
            pts=[xy(i) for i in T[t]]
            color=(115,61,64) if t in hottris else (50,65,77)
            dr.polygon(pts,fill=color,outline=(180,182,185) if t in hottris else (85,99,110))
        for i in sorted(hotverts):
            if tags[i]!='palm':continue
            x,y=xy(i);c=(255,175,65) if i in root else (90,210,255)
            dr.ellipse((x-3,y-3,x+3,y+3),fill=c)
            dr.text((x+4,y-8),f"{i}:{d['weights'][i].get('thumb.CMC',0):.2f}",fill=c)
        for i in hotverts:
            if tags[i]=='thumb':
                x,y=xy(i);dr.ellipse((x-2,y-2,x+2,y+2),fill=(255,115,105))
sheet.save(out/'local-web-map.png')
base=report['cases']['spatial']['poses']
for name,c in report['cases'].items():
    p=c['poses'];c['gates']={'ordinary':all(a['contacts']==0 for k,a in p.items() if k.startswith('curl') or k=='relaxed'),'isolated':all(p[k]['contacts']==0 and p[k]['otherDigitMaxMM']<1e-6 for k in digits),'stressImproves':p['stress--15']['contacts']<base['stress--15']['contacts'],'curlStrainNoRegression':p['curl-10']['maxStretch']<=base['curl-10']['maxStretch']+1e-8,'curlCompressionNoRegression':len(p['curl-10']['compressedTriangles'])<=len(base['curl-10']['compressedTriangles'])}
report['seconds']=time.monotonic()-start
assert hashes=={k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in paths.items()}
(out/'results.json').open('x',encoding='utf8').write(json.dumps(report,indent=2))
print('GATES',[(k,c['gates']) for k,c in report['cases'].items()],'seconds',report['seconds'],flush=True)
