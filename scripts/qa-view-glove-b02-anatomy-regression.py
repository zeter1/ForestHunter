"""Full pinned historical and phased regression for an existing anatomy candidate."""
import sys
from pathlib import Path
R=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]).resolve()
source=(R/'scripts/qa-view-glove-b02-opposition-frames.py').read_text(encoding='utf8')
exec(compile('\n'.join(l for l in source[:source.index('plan=')].splitlines() if not l.startswith('out=Q/')),'<frames-prefix>','exec'))
old=C.copy()
candidate=json.loads((out/'topology.json').read_text())
assert all(candidate[k]==d[k] for k in ('bones','faces','triangles','weights','vertexTags'))
C=np.array(candidate['vertices']);base=areas(C);restE=lengths(C);vh=np.column_stack([C,np.ones(len(C))])
ns.update(V=C.tolist(),F=F,T=T,tags=tags,base=base.tolist())
previous=Q/'view-glove-b02-opposition-frames-20261209T161248594162Z'
x=np.array(json.loads((previous/'results.json').read_text())['newParameters'])
times=sorted(set(np.round(np.r_[np.linspace(0,1,21),np.arange(.81,1.,.01)],8)));assert len(times)==37
def clean(a):return not a['contacts'] and not a['compressedTriangles'] and a['minAreaRatio']>=.25
result={}
for name,states in [('historical',[(k,np.array(pose(candidate,f,a))) for k,f,a in poses]),('legacy',[(str(t),legacy_skin(params*t)) for t in times]),('phased',[(str(t),newskin(stage(x,t))) for t in times])]:
    rec={k:(metrics(v) if name=='phased' else evaluate(v)) for k,v in states}
    result[name]={'pass':sum(clean(a) for a in rec.values()),'total':len(rec),'minAreaRatio':min(a['minAreaRatio'] for a in rec.values()),'maxStretch':max(a['maxStretch'] for a in rec.values()),'cases':rec}
    print(name,result[name]['pass'],len(rec),result[name]['minAreaRatio'],flush=True)
result['sourceUnchanged']=hashlib.sha256(P.read_bytes()).hexdigest()==h
result['candidateSHA256']=hashlib.sha256((out/'topology.json').read_bytes()).hexdigest()
(out/'full-regression.json').open('x').write(json.dumps(result,indent=2,default=lambda o:o.item() if isinstance(o,np.generic) else list(o)))
print('DONE',flush=True)
