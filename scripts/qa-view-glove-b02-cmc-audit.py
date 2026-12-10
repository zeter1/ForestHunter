"""QA-only CMC signed-angle comparison; immutable input candidates."""
import ast,copy,hashlib,json,math,sys,time
from pathlib import Path
from datetime import datetime,timezone
from collections import Counter
from PIL import Image,ImageDraw
R=Path(__file__).resolve().parents[1]
Q=R/'qa-output'
paths={k:Q/v/'topology.json' for k,v in {'v5c':'view-glove-candidate-v5c-20261209T130106148595Z','v5d':'view-glove-candidate-v5d-20261209T131439944264Z','spatial':'view-glove-b02-spatial-study-20261209T133230665805Z'}.items()}
hashes={k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in paths.items()}
D={k:json.loads(p.read_text(encoding='utf8')) for k,p in paths.items()}
D['geometry_only']=copy.deepcopy(D['v5d']);D['geometry_only']['bones']=copy.deepcopy(D['v5c']['bones'])
source=(R/'scripts/validate-view-glove-v5.py').read_text(encoding='utf8')
classifier=(R/'scripts/qa-view-glove-v5d-contact.py').read_text(encoding='utf8')
extra=(R/'scripts/qa-view-glove-b02-spatial-extra.py').read_text(encoding='utf8')
def loadfn(src,name,ns):
    node=next(n for n in ast.parse(src.lstrip(chr(65279))).body if isinstance(n,ast.FunctionDef) and n.name==name)
    exec(compile(ast.Module(body=[node],type_ignores=[]),name,'exec'),ns)
sys.argv=[sys.argv[0],str(paths['spatial'].parent)]
ns={};exec(compile(source.split("R={'controls':",1)[0],'<validator>','exec'),ns)
loadfn(extra,'pose',globals());loadfn(classifier,'cross_kind',globals());loadfn(source,'render',ns)
assert cross_kind([(0,0,0),(2,0,0),(0,2,0)],[(.5,.5,-1),(.5,.5,1),(.8,.5,0)])=='proper-crossing'
out=Q/('view-glove-b02-cmc-audit-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
start=time.monotonic()
report={'inputs':hashes,'cases':{},'limits':'Original fixed-axis R_flex @ R_cross composition; cross axis longitudinal x flex, applied first in rest space; signed stress angles not anatomical ROM. Discrete nonincident SAT, classification eps 1e-7 m; no CCD.'}
sheet=Image.new('RGB',(800,1720),(20,25,30));draw=ImageDraw.Draw(sheet)
for row,(name,d) in enumerate(D.items()):
    V,F,T,tags=[d[k] for k in ('vertices','faces','triangles','vertexTags')]
    ns.update(V=V,F=F,T=T,tags=tags,base=[ns['area'](V,t) for t in T])
    b=d['bones']['thumb.CMC'];axis=ns['unit'](ns['cross'](b['longitudinal'],b['axis']))
    cases={};report['cases'][name]={'axes':{'flex':b['axis'],'longitudinal':b['longitudinal'],'cross':axis,'pivot':b['pivot'],'dotFlexLong':ns['dot'](b['axis'],b['longitudinal'])},'angles':cases}
    for deg in [0,*range(-1,-16,-1),3,6,9,12,15]:
        v=pose(d,{'thumb':.5},deg);a=ns['analyze'](v)
        a['classification']=dict(Counter(cross_kind([v[k] for k in T[i]],[v[k] for k in T[j]]) for i,j in a['contactPairs']))
        cases[str(deg)]=a
        if deg in (0,-15):
            col=int(deg==-15);view=(-.32,.19,.33);im=ns['render'](v,F,view,False);dr=ImageDraw.Draw(im);cam=ns['unit'](view);right=ns['unit'](ns['cross']((0,0,1),cam));up=ns['unit'](ns['cross'](cam,right))
            def point(p):return(200+ns['dot'](ns['diff'](p,(.015,0,0)),right)*400/.24,200-ns['dot'](ns['diff'](p,(.015,0,0)),up)*400/.24)
            for i,j in a['contactPairs']:
                for t in (i,j):
                    pts=[point(v[k]) for k in T[t]];dr.line(pts+[pts[0]],fill=(255,75,60),width=2)
            x=col*400;y=row*430;sheet.paste(im,(x,y+30));draw.text((x+8,y+8),f'{name} {deg} deg | {a["contacts"]} contacts',fill='white')
        if deg==-15:
            ids=sorted({k for pair in a['contactPairs'] for i in pair for k in T[i]})
            a['vertices']=[{'id':k,'tag':tags[k],'rest':V[k],'posed':v[k],'weights':d['weights'][k]} for k in ids]
    print(name,[(k,a['contacts']) for k,a in cases.items()],cases['-15']['classification'],flush=True)
report['seconds']=time.monotonic()-start
assert hashes=={k:hashlib.sha256(p.read_bytes()).hexdigest() for k,p in paths.items()}
(out/'results.json').open('x',encoding='utf8').write(json.dumps(report,indent=2))
sheet.save(out/'contact-overlay.png')
print('DONE',report['seconds'],flush=True)
