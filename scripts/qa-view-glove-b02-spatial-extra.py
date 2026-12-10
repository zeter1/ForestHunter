"""QA-only extra diagnostics for the B02 spatial study. No historical writes."""
import json,sys,math,hashlib,time
from pathlib import Path
from collections import Counter
D=Path(sys.argv[1]).resolve(); assert D.name.startswith('view-glove-b02-spatial-study-')
root=Path(__file__).resolve().parents[1]
old=root/'qa-output/view-glove-candidate-v5d-20261209T131439944264Z'
assert not (D/'extra-results.json').exists()
s=(root/'scripts/validate-view-glove-v5.py').read_text(encoding='utf8')
sys.argv=[sys.argv[0],str(D)]
ns={};exec(compile(s.split("R={'controls':",1)[0],'<validator-prefix>','exec'),ns)
data=json.loads((D/'topology.json').read_text()); orig=json.loads((old/'topology.json').read_text())
V=data['vertices']; F=data['faces']; T=data['triangles']; B=data['bones']; tags=data['vertexTags']
assert V==orig['vertices'] and F==orig['faces'] and T==orig['triangles']
def pose(d,factors,abduction=0):
    M={'palm':ns['I']}
    for k,b in d['bones'].items():
        if k=='palm':continue
        digit,j=k.split('.');deg=factors.get(digit,0)*{'MCP':45,'PIP':60,'DIP':35,'CMC':20,'IP':35}[j]
        L=ns['transform'](b['axis'],b['pivot'],deg)
        if k=='thumb.CMC' and abduction:
            a=ns['unit'](ns['cross'](b['longitudinal'],b['axis']))
            L=ns['mult'](L,ns['transform'](a,b['pivot'],abduction))
        M[k]=ns['mult'](M[b['parent']],L)
    return [tuple(sum(w*ns['dot'](M[k][i],p+[1]) for k,w in weights.items()) for i in range(3)) for p,weights in zip(d['vertices'],d['weights'])]
digits=['little','ring','middle','index','thumb']
def allf(f):return dict.fromkeys(digits,f)
def metrics(v):
    a=ns['analyze'](v)
    a['compressedCount']=len(a['compressedTriangles'])
    return a
start=time.monotonic()
out={'neutralGeometryIdentical':True,'edgeDiagnostics':{},'dense':{},'mixed':{},'isolation':{},'boneAlignment':{},'limits':'Discrete SAT, ignores pairs sharing a vertex; exploratory mixed/abduction motions, not anatomical calibration or actual grips. Local area/edge strain not full tissue volume.'}
for name,d in [('v5d',orig),('combined',data)]:
    vv=pose(d,allf(1)); ed=[]
    for i,j in [(1010,1022),(1011,1023),(998,1010)]:
        rest=math.dist(V[i],V[j]);deform=math.dist(vv[i],vv[j])
        w1,w2=d['weights'][i],d['weights'][j]
        ed.append({'edge':[i,j],'restMM':rest*1000,'deformedMM':deform*1000,'ratio':deform/rest,'weightL1Difference':sum(abs(w1.get(k,0)-w2.get(k,0)) for k in set(w1)|set(w2)),'weights':[w1,w2]})
    out['edgeDiagnostics'][name]=ed
    for bone in ('little.MCP','thumb.CMC'):
        b=d['bones'][bone];axis=ns['unit'](ns['diff'](b['tip'],b['pivot']))
        out['boneAlignment'][name+' '+bone]={'lengthMM':math.dist(b['tip'],b['pivot'])*1000,'flexDot':ns['dot'](axis,b['axis']),'longitudinalAngleDeg':math.degrees(math.acos(max(-1,min(1,ns['dot'](axis,b['longitudinal'])))))}
for i in range(90,101):
    f=i/100;a=metrics(pose(data,allf(f)));out['dense'][str(i)]=a
for name,factors,abd in [('thumb-abduction-positive',{'thumb':.5},15),('thumb-abduction-negative',{'thumb':.5},-15),('index-thumb',{'index':.7,'thumb':.7},0),('little-ring',{'little':1,'ring':1},0),('asymmetric',{'little':1,'ring':.8,'middle':.6,'index':.35,'thumb':.5},0)]:
    out['mixed'][name]=metrics(pose(data,factors,abd))
for k in digits:
    vv=pose(data,{k:1})
    delta=[math.dist(a,b) for a,b in zip(V,vv)]
    out['isolation'][k]={'ownMaxMM':max(x for x,t in zip(delta,tags) if t==k)*1000,'otherDigitMaxMM':max(x for x,t in zip(delta,tags) if t not in ('palm',k))*1000,'palmMaxMM':max(x for x,t in zip(delta,tags) if t=='palm')*1000,'palmMovedVertices':sum(x>1e-8 for x,t in zip(delta,tags) if t=='palm')}
out['seconds']=time.monotonic()-start
(D/'extra-results.json').open('x',encoding='utf8').write(json.dumps(out,indent=2))
print(json.dumps({'edgeDiagnostics':out['edgeDiagnostics'],'dense':{k:(v['contacts'],v['compressedCount']) for k,v in out['dense'].items()},'mixed':{k:(v['contacts'],v['compressedCount']) for k,v in out['mixed'].items()},'isolation':out['isolation'],'boneAlignment':out['boneAlignment'],'seconds':out['seconds']},indent=2))
