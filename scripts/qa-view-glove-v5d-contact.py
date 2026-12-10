"""Read-only baseline classification and local strain diagnostic. QA-only.
Reuses reviewed V5 SAT helpers without executing its report/render writers.
Proper crossings are noncoplanar transverse intersections, not a volume/CCD proof.
"""
import ast, json, sys, math
from pathlib import Path
from datetime import datetime, timezone
from collections import Counter
from PIL import Image, ImageDraw
root=Path(__file__).resolve().parents[1]
validator=root/'scripts/validate-view-glove-v5.py'
source=validator.read_text(encoding='utf8')
assert source.count("R={'controls':")==1
prefix=source.split("R={'controls':",1)[0]
render_node=next(n for n in ast.parse(source).body if isinstance(n,ast.FunctionDef) and n.name=='render')
paths=[Path(x).resolve() for x in sys.argv[1:3]]
assert all(p.is_dir() for p in paths)
assert paths[1].name.startswith('view-glove-candidate-v5d-')
out=paths[1]/('contact-classification-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ'))
out.mkdir(exist_ok=False)
def cross_kind(p,q,eps=1e-7):
    def sub(a,b):return tuple(x-y for x,y in zip(a,b))
    def dot(a,b):return sum(x*y for x,y in zip(a,b))
    def cross(a,b):return(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
    def unit(v):
        n=math.sqrt(dot(v,v));return tuple(x/n for x in v) if n>1e-15 else None
    n=unit(cross(sub(p[1],p[0]),sub(p[2],p[0])));m=unit(cross(sub(q[1],q[0]),sub(q[2],q[0])))
    if n is None or m is None:return 'degenerate'
    dp=[dot(sub(v,q[0]),m) for v in p];dq=[dot(sub(v,p[0]),n) for v in q]
    axis=unit(cross(n,m))
    if axis is None:return 'coplanar-or-parallel'
    if not (min(dp)<-eps<eps<max(dp) and min(dq)<-eps<eps<max(dq)):return 'touch-or-near-plane'
    def interval(t,d):
        points=[]
        for i,j in [(0,1),(1,2),(2,0)]:
            if abs(d[i])<=eps:points.append(dot(t[i],axis))
            if d[i]*d[j]<0:
                s=d[i]/(d[i]-d[j]);points.append(dot(tuple(a+s*(b-a) for a,b in zip(t[i],t[j])),axis))
        return min(points),max(points)
    a,b=interval(p,dp);c,d=interval(q,dq)
    return 'proper-crossing' if min(b,d)-max(a,c)>eps else 'touch-or-near-plane'
a=[(0,0,0),(2,0,0),(0,2,0)]
assert cross_kind(a,[(.5,.5,-1),(.5,.5,1),(.8,.5,0)])=='proper-crossing'
assert cross_kind(a,[(2,0,0),(3,0,0),(2,1,1)])!='proper-crossing'
assert cross_kind(a,[(2,0,0),(3,0,0),(2,1,0)])=='coplanar-or-parallel'
report={}; panels=[]
for D in paths:
    oldargv=sys.argv;sys.argv=[str(validator),str(D)]; ns={};exec(compile(prefix,str(validator),'exec'),ns);sys.argv=oldargv
    exec(compile(ast.Module(body=[render_node],type_ignores=[]),str(validator),'exec'),ns)
    V,T,F,tags=map(ns.get,['V','T','F','tags']); R=json.loads((D/'independent-audit.json').read_text()); metrics={}
    edges={tuple(sorted((a,b))) for f in F for a,b in zip(f,f[1:]+f[:1])}
    for name,f in [('neutral',0),('relaxed',.25),('half',.5),('curl',1)]+[(f'sweep{i}',i/10) for i in range(1,10)]:
        v=ns['pose'](f); rec=R['poses'][name]; pairs=rec['contactPairs']; classified=[]
        for i,j in pairs:
            kind=cross_kind([v[k] for k in T[i]],[v[k] for k in T[j]])
            classified.append({'pair':[i,j],'kind':kind,'region':[ns['label'](T[i]),ns['label'](T[j])]})
        edge_stretch=sorted(((ns['length'](ns['diff'](v[a],v[b]))/ns['length'](ns['diff'](V[a],V[b])),a,b) for a,b in edges),reverse=True)
        top=[{'ratio':r,'edge':[a,b],'tags':[tags[a],tags[b]],'restMidpointM':[(V[a][k]+V[b][k])/2 for k in range(3)]} for r,a,b in edge_stretch[:10]]
        metrics[name]={'contacts':len(pairs),'classification':dict(Counter(p['kind'] for p in classified)),'pairs':classified,'compressed':rec['compressionRegions'],'worstEdges':top}
        if name in ('relaxed','curl'):
            view=(-.32,.19,.33);im=ns['render'](v,F,view,False);dr=ImageDraw.Draw(im);cam=ns['unit'](view);right=ns['unit'](ns['cross']((0,0,1),cam));up=ns['unit'](ns['cross'](cam,right));center=(.015,0,0);scale=400/.24
            def point(p):return(200+ns['dot'](ns['diff'](p,center),right)*scale,200-ns['dot'](ns['diff'](p,center),up)*scale)
            for i in rec['compressedTriangles']:
                pts=[point(v[k]) for k in T[i]];dr.line(pts+[pts[0]],fill=(255,200,30),width=2)
            for i,j in pairs:
                for t in (i,j):
                    pts=[point(v[k]) for k in T[t]];dr.line(pts+[pts[0]],fill=(255,75,60),width=2)
            panels.append((D.name.split('-')[3]+' '+name,im))
    report[D.name]=metrics
sheet=Image.new('RGB',(800,860),(20,25,30));dr=ImageDraw.Draw(sheet)
for i,(label,im) in enumerate(panels):
    x=(i%2)*400;y=(i//2)*430;sheet.paste(im,(x,y+30));dr.text((x+10,y+8),label+' | red: contacts, yellow: compression',fill='white')
sheet.save(out/'defect-overlay.png')
(out/'classification.json').open('x',encoding='utf8').write(json.dumps(report,indent=2))
print(out)
for k,v in report.items():
    print(k,{p:{'contacts':r['contacts'],'classification':r['classification'],'compressed':r['compressed']} for p,r in v.items()})
    print('worst curl edges',v['curl']['worstEdges'][:3])
