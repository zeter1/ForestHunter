"""QA-only 2x2 interaction and holdout: old CMC/weights x web geometry."""
from pathlib import Path
R=Path(__file__).resolve().parents[1]
src=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(src.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
prior=Q/'view-glove-b02-web-architecture-20261209T140435436952Z'
inputs={f:hashlib.sha256((prior/f).read_bytes()).hexdigest() for f in ('results.json','distal-web-shift.json','old-cmc-little-control.json')}
prev=json.loads((prior/'results.json').read_text())
assert hashes==prev['inputs']
spatial=D['spatial']
web=json.loads((prior/'distal-web-shift.json').read_text())
old=json.loads((prior/'old-cmc-little-control.json').read_text())
combo=copy.deepcopy(old);combo['vertices']=copy.deepcopy(web['vertices'])
F,T,tags=[spatial[k] for k in ('faces','triangles','vertexTags')]
edges={tuple(sorted((a,b))) for f in F for a,b in zip(f,f[1:]+f[:1])}
digits=['little','ring','middle','index','thumb']
def allf(f):return dict.fromkeys(digits,f)
out=Q/('view-glove-b02-web-interaction-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
plan={'goal':'Complete 2x2 factorial: Spatial, old CMC plus original weights with little MCP correction, spatial web shift, interaction (only geometry changes relative to old control).',
'criteria':'Zero neutral, sampled curl, isolated and mixed contacts; independent digit motion; stress improvement; no unexplained deformation regression. Keep historical stress.',
'limits':'Old CMC branch also differs in weights, not a pure pivot control. No clinical calibration, no continuous proof or Blender.'}
(out/'plan.json').open('x',encoding='utf8').write(json.dumps(plan,indent=2))
def measure(data,poses):
    V=data['vertices'];base=[ns['area'](V,t) for t in T]
    assert data['faces']==F and data['triangles']==T
    assert min(base)>1e-10
    assert all(abs(sum(w.values())-1)<1e-9 and all(k in data['bones'] and 0<a<=1 for k,a in w.items()) for w in data['weights'])
    ns.update(V=V,F=F,T=T,tags=tags,base=base)
    rec={}
    for key,f,ang in poses:
        v=pose(data,f,ang);a=ns['analyze'](v)
        a['maxStretch']=max(math.dist(v[i],v[j])/math.dist(V[i],V[j]) for i,j in edges)
        a['minAreaRatio']=min(ns['area'](v,t)/r for t,r in zip(T,base))
        if key in digits:a['otherDigitMaxMM']=max(math.dist(v[i],V[i]) for i,t in enumerate(tags) if t not in ('palm',key))*1000
        if key=='stress--15':a['classification']=dict(Counter(cross_kind([v[k] for k in T[i]],[v[k] for k in T[j]]) for i,j in a['contactPairs']))
        rec[key]=a
    return rec
full=[(f'curl-{i}',allf(i/10),0) for i in range(11)]+[('relaxed',allf(.25),0)]+[(k,{k:1},0) for k in digits]+[(f'stress-{i}',{'thumb':.5},i) for i in [-10,-11,-12,-13,-14,-15,15]]
hold=[(f'dense-{i}',allf(i/100),0) for i in range(91,100)]+[(f'near-{i}',{'thumb':.5},-i/4) for i in range(53,60)]+[('index-thumb',{'index':.7,'thumb':.7},0),('little-ring',{'little':1,'ring':1},0),('asymmetric',{'little':1,'ring':.8,'middle':.6,'index':.35,'thumb':.5},0),('mixed-positive',{'index':.7,'thumb':.5},15)]
start=time.monotonic()
r={'inputs':hashes,'previousInputs':inputs,'plan':plan,'fullInteraction':measure(combo,full),'holdout':{}}
for name,d in [('spatial',spatial),('web',web),('interaction',combo)]:
    r['holdout'][name]=measure(d,hold)
    print(name,'holdout',[(k,v['contacts']) for k,v in r['holdout'][name].items()],flush=True)
p=r['fullInteraction'];print('INTERACTION',[(k,a['contacts']) for k,a in p.items()],p['curl-10']['maxStretch'],len(p['curl-10']['compressedTriangles']),p['stress--15']['classification'],flush=True)
(out/'interaction-topology.json').open('x',encoding='utf8').write(json.dumps(combo))
sheet=Image.new('RGB',(1200,1290),(20,25,30));draw=ImageDraw.Draw(sheet)
for row,(name,data) in enumerate([('Spatial',spatial),('Web geometry',web),('Interaction',combo)]):
    for col,(label,f,ang) in enumerate([('REST',{},0),('CURL',allf(1),0),('STRESS -15',{'thumb':.5},-15)]):
        v=pose(data,f,ang);im=ns['render'](v,F,(-.32,.19,.33),False);x=col*400;y=row*430
        sheet.paste(im,(x,y+30));draw.text((x+8,y+7),name+' | '+label,fill='white')
sheet.save(out/'matched-cpu.png')
r['seconds']=time.monotonic()-start
assert hashes=={k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in paths.items()}
assert inputs=={f:hashlib.sha256((prior/f).read_bytes()).hexdigest() for f in inputs}
(out/'results.json').open('x',encoding='utf8').write(json.dumps(r,indent=2))
print('DONE',r['seconds'],flush=True)
