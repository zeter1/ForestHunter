"""QA-only anatomical coordinate and distal-pad proxy measurements."""
from pathlib import Path
R=Path(__file__).resolve().parents[1]
src=(R/'scripts/qa-view-glove-b02-cmc-audit.py').read_text(encoding='utf8')
exec(compile(src.split("out=Q/('view-glove-b02-cmc-audit-",1)[0],'<audit-prefix>','exec'))
p=Q/'view-glove-b02-organic-verified-20261209T142957580951Z/topology.json'
h=hashlib.sha256(p.read_bytes()).hexdigest()
assert h=='e180892be3cc80f88be1eef84601ee3ce39db0fe28129741ee9db68e6f357246'
d=json.loads(p.read_text());V,F,T,tags=[d[k] for k in ('vertices','faces','triangles','vertexTags')]
sub,dot,cross,unit=[ns[k] for k in ('diff','dot','cross','unit')]
def mean(v):return tuple(sum(p[j] for p in v)/len(v) for j in range(3))
def centroid(v,t):return mean([v[i] for i in t])
def area_vec(v,t):return cross(sub(v[t[1]],v[t[0]]),sub(v[t[2]],v[t[0]]))
def scale(v,f):return tuple(x*f for x in v)
# Generator explicitly defines +X wrist, +Y radial, +Z palmar.
frame={'distal':[-1,0,0],'radial':[0,1,0],'volar':[0,0,1]}
pads={}
for digit,joint in [('thumb','IP'),('index','DIP')]:
    b=d['bones'][digit+'.'+joint];axis=unit(sub(b['tip'],b['pivot']))
    palmar=unit(sub(frame['volar'],scale(axis,dot(frame['volar'],axis))))
    proj=[dot(V[i],axis) for i,t in enumerate(tags) if t==digit];lo,hi=min(proj),max(proj)
    # Distal 20% and outward normal within ~69.5 degrees of neutral palmar direction.
    ids=[i for i,t in enumerate(T) if all(tags[j]==digit for j in t) and dot(centroid(V,t),axis)>lo+.8*(hi-lo) and dot(unit(area_vec(V,t)),palmar)>.35]
    assert ids
    pads[digit]={'triangles':ids,'axis':axis,'palmarProxy':palmar,'projectedLengthMM':1000*(hi-lo)}
def pad(v,k):
    ids=pads[k]['triangles'];a=[area_vec(v,T[i]) for i in ids];w=[math.sqrt(dot(x,x)) for x in a];tot=sum(w)
    return {'centroid':tuple(sum(z*centroid(v,T[i])[j] for i,z in zip(ids,w))/tot for j in range(3)),
            'normal':unit(tuple(sum(x[j] for x in a) for j in range(3))),
            'areaMM2':tot*.5e6}
b=d['bones']['thumb.CMC'];f=unit(b['axis']);l=unit(sub(b['tip'],b['pivot']));c=unit(cross(l,f))
r={'inputSHA256':h,'frame':frame,'CMC':{'pivot':b['pivot'],'longitudinal':l,'flex':f,'cross':c,
    'axisProjections':{k:{j:dot(a,g) for j,g in frame.items()} for k,a in [('longitudinal',l),('flex',f),('cross',c)]},
    'boneLengthMM':1000*math.dist(b['pivot'],b['tip'])},'padDefinitions':pads,'poses':{},
    'sources':{'Wang2018':'https://doi.org/10.1177/1753193418789828','Halilaj':'https://pmc.ncbi.nlm.nih.gov/articles/PMC3940759/','thenar':'https://www.ncbi.nlm.nih.gov/sites/books/NBK580533/','Kawanishi':'https://pubmed.ncbi.nlm.nih.gov/28888568/'},
    'limits':'Proxy pads on schematic mesh, not measured anatomical landmarks; no trapezium geometry, no clinical angle mapping. Current flex axis is fixed, cross applied first in rest space; no axial opposition twist. Centroid distance not surface clearance. No changed rig or clinical range. Future game opposition target: pad convergence and opposed normal alignment, controlled clearance, independent primary rotations with coupled longitudinal twist; fit in palm/MC1 frames before acceptance.'}
for name,factors,angle in [('rest',{},0),('ordinary-half',dict.fromkeys(['little','ring','middle','index','thumb'],.5),0),('index-thumb',{'index':.7,'thumb':.7},0),('negative-stress',{'index':.7,'thumb':.5},-15),('positive-stress',{'index':.7,'thumb':.5},15)]:
    v=pose(d,factors,angle);a,z=pad(v,'thumb'),pad(v,'index');dir=unit(sub(z['centroid'],a['centroid']))
    r['poses'][name]={'thumb':a,'index':z,'centroidDistanceMM':math.dist(a['centroid'],z['centroid'])*1000,
      'normalDot':dot(a['normal'],z['normal']),'thumbFacesIndex':dot(a['normal'],dir),'indexFacesThumb':-dot(z['normal'],dir)}
    print(name,'distance',r['poses'][name]['centroidDistanceMM'],'normal dot',r['poses'][name]['normalDot'],'facing',r['poses'][name]['thumbFacesIndex'],r['poses'][name]['indexFacesThumb'],flush=True)
out=Q/('view-glove-b02-cmc-landmarks-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
assert h==hashlib.sha256(p.read_bytes()).hexdigest()
(out/'landmarks.json').write_text(json.dumps(r,indent=2),encoding='utf8')
print('OUTPUT',out,'pad triangles',[(k,len(a['triangles'])) for k,a in pads.items()],flush=True)
