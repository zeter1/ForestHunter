"""QA-only bounded V5d physical-weight and little MCP experiment; never writes historical candidates."""
import copy,json,math,sys,hashlib,time
from pathlib import Path
from datetime import datetime,timezone
from collections import Counter
ROOT=Path(__file__).resolve().parents[1]
D=ROOT/'qa-output/view-glove-candidate-v5d-20261209T131439944264Z'
C=ROOT/'qa-output/view-glove-candidate-v5c-20261209T130106148595Z'
out=ROOT/'qa-output'/('view-glove-b02-spatial-study-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'))
out.mkdir(exist_ok=False)
source=(ROOT/'scripts/validate-view-glove-v5.py').read_text(encoding='utf8')
sys.argv=[sys.argv[0],str(D)]
ns={};exec(compile(source.split("R={'controls':",1)[0],'<validator-prefix>','exec'),ns)
d=json.loads((D/'topology.json').read_text()); c=json.loads((C/'topology.json').read_text())
assert d['faces']==c['faces'] and d['vertexTags']==c['vertexTags']
V=d['vertices']; F=d['faces']; T=d['triangles']; tags=d['vertexTags']
edges=sorted({tuple(sorted((a,b))) for face in F for a,b in zip(face,face[1:]+face[:1])})
root=sorted({a for a,b in edges for a,b in [(a,b),(b,a)] if tags[a]=='palm' and tags[b]=='thumb'})
assert len(root)==12
little=sorted({a for a,b in edges for a,b in [(a,b),(b,a)] if tags[a]=='palm' and tags[b]=='little'})
def smooth(t):
    t=max(0,min(1,t));return t*t*(3-2*t)
def projection(p,b):
    return sum((x-y)*z for x,y,z in zip(p,b['pivot'],b['longitudinal']))
def weights(data,spread):
    v=data['vertices']; b=data['bones']; w=data['weights']
    cmc=b['thumb.CMC']; m=projection(b['thumb.MCP']['pivot'],cmc); ip=projection(b['thumb.IP']['pivot'],cmc)
    for i,p in enumerate(v):
        s=projection(p,cmc)
        if tags[i]=='thumb':
            a=smooth(s/.030); q=smooth((s-m+.007)/.014); r=smooth((s-ip+.007)/.014)
            vals={'palm':1-a,'thumb.CMC':a*(1-q),'thumb.MCP':a*q*(1-r),'thumb.IP':a*q*r}
        elif tags[i]=='palm' and spread:
            dist=min(math.dist(p,v[j]) for j in root)
            # Continuous CMC field, fade across palm; keep other digit apertures fixed.
            others=[j for j in little+other_roots]
            fade=smooth(min(math.dist(p,v[j]) for j in others)/.012)
            vals={'thumb.CMC':smooth(s/.030)*(1-smooth(dist/.024))*fade}
            vals['palm']=1-vals['thumb.CMC']
        else:continue
        w[i]={k:x for k,x in vals.items() if x>1e-12}
    return data
other_roots=sorted({a for a,b in edges for a,b in [(a,b),(b,a)] if tags[a]=='palm' and tags[b] in ('ring','middle','index')})
def little_pivot(data):
    b=data['bones']['little.MCP']; b['pivot'][2]+=.003
    return data
def setup(data):
    ns.update(V=data['vertices'],W=data['weights'],B=data['bones'])
    ns['base']=[ns['area'](data['vertices'],t) for t in T]
    assert min(ns['base'])>1e-10
    assert all(abs(sum(w.values())-1)<1e-9 and all(0<x<=1 for x in w.values()) for w in data['weights'])
def pose(f,only=None,opposition=0):
    b=ns['B']; M={'palm':ns['I']}
    for k,j in b.items():
        if k=='palm':continue
        deg=f*{'MCP':45,'PIP':60,'DIP':35,'CMC':20,'IP':35}[k.split('.')[1]] if only is None or k.startswith(only+'.') else 0
        L=ns['transform'](j['axis'],j['pivot'],deg)
        if k=='thumb.CMC' and opposition:
            axis=j['longitudinal']; x=ns['unit'](ns['cross'](axis,j['axis']))
            L=ns['mult'](L,ns['mult'](ns['transform'](axis,j['pivot'],30*opposition),ns['transform'](x,j['pivot'],15*opposition)))
        M[k]=ns['mult'](M[j['parent']],L)
    return [tuple(sum(w*ns['dot'](M[k][i],p+[1]) for k,w in weights.items()) for i in range(3)) for p,weights in zip(ns['V'],ns['W'])]
def metrics(data,f,only=None,opposition=0):
    v=pose(f,only,opposition); rest=data['vertices']; a=ns['analyze'](v)
    es=sorted((math.dist(v[i],v[j])/math.dist(rest[i],rest[j]),i,j) for i,j in edges)
    a.update(maxStretch=es[-1][0],p95Stretch=es[round((len(es)-1)*.95)][0],worstEdges=es[-5:],minAreaRatio=min(ns['area'](v,t)/r for t,r in zip(T,ns['base'])))
    if only:a['otherFingerMotionM']=max(math.dist(p,q) for p,q,tag in zip(v,rest,tags) if tag not in (only,'palm'))
    return a
variants={'v5c':c,'v5d':d,'geometry_only':{**copy.deepcopy(d),'bones':copy.deepcopy(c['bones'])},'cmc_only':{**copy.deepcopy(c),'bones':copy.deepcopy(d['bones'])},'axial_weights':weights(copy.deepcopy(d),False),'axial_thenar':weights(copy.deepcopy(d),True),'little_pivot':little_pivot(copy.deepcopy(d))}
# geometry_only = V5d mesh with old CMC; cmc_only = V5c mesh with new CMC.
results={}
def run(name,data,poses):
    setup(data); z={}
    for key,f,only,opp in poses:
        a=metrics(data,f,only,opp);z[key]=a
        print(name,key,a['contacts'],len(a['compressedTriangles']),round(a['maxStretch'],3),flush=True)
    results[name]=z
    (out/'results.json').write_text(json.dumps(results,indent=2),encoding='utf8')
start=time.monotonic()
poses=[('neutral',0,None,0),('half',.5,None,0),('curl',1,None,0),('thumb',1,'thumb',0),('little',1,'little',0)]
for name,data in variants.items():run(name,data,poses)
# select only a strict improvement without new neutral/thumb contacts, otherwise retain baseline.
eligible=[n for n in ('axial_weights','axial_thenar') if all(results[n][k]['contacts']<=results['v5d'][k]['contacts'] for k in ('neutral','half','curl','thumb')) and results[n]['curl']['maxStretch']<results['v5d']['curl']['maxStretch'] and len(results[n]['curl']['compressedTriangles'])<=len(results['v5d']['curl']['compressedTriangles'])]
best=min(eligible,key=lambda n:results[n]['curl']['maxStretch']) if eligible else 'v5d'
combined=copy.deepcopy(variants[best])
if results['little_pivot']['little']['contacts']<results['v5d']['little']['contacts'] and results['little_pivot']['neutral']['contacts']==0:little_pivot(combined)
full=[(str(f),f,None,0) for f in [0,.1,.2,.25,.3,.4,.5,.6,.7,.8,.9,1]]+[(k,1,k,0) for k in ('little','ring','middle','index','thumb')]+[('opposition',.5,None,1)]
run('combined',combined,full)
setup(combined)
(out/'candidate-topology.json').open('x',encoding='utf8').write(json.dumps(combined))
for name,f in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]:
    with (out/(name+'.obj')).open('x',encoding='utf8') as fp:
        for p in pose(f):fp.write('v %.9f %.9f %.9f\n'%p)
        for t in F:fp.write('f '+' '.join(str(i+1) for i in t)+'\n')
# matched CPU painter sheet using the existing renderer without modifying any historical image.
from PIL import Image,ImageDraw
render_src=source.split('def render(',1)[1].split('sheet=Image.new',1)[0]
exec('def render('+render_src,ns)
sheet=Image.new('RGB',(800,860),(20,25,30)); draw=ImageDraw.Draw(sheet)
for row,(name,data) in enumerate([('V5d',d),('Combined',combined)]):
    setup(data)
    for col,f in enumerate([0,1]):
        x=400*col;y=430*row;draw.text((x+10,y+8),name+' / '+str(f),fill='white')
        sheet.paste(ns['render'](pose(f),F,(0,0,1)),(x,y+30))
sheet.save(out/'matched-cpu.png')
(out/'manifest.json').open('x',encoding='utf8').write(json.dumps({'bestThumb':best,'seconds':time.monotonic()-start,'root':root,'inputs':{str(p):hashlib.sha256(p.read_bytes()).hexdigest() for p in (D/'topology.json',C/'topology.json')},'limitations':'Discrete shared-vertex-excluding SAT; physical weight parameters experimental; no Blender, anatomical calibration, production or acceptance.'},indent=2))
print('OUTPUT',out,'BEST',best,flush=True)
