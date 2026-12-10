"""B02 bounded anatomy pass: dorsal metacarpal/joint relief, pinned pose diagnostics."""
import sys
from pathlib import Path
R=Path(__file__).resolve().parents[1]
src=(R/'scripts/qa-view-glove-b02-opposition-frames.py').read_text(encoding='utf8')
prefix=src[:src.index('plan=')]
exec(compile('\n'.join(l for l in prefix.splitlines() if not l.startswith('out=Q/')),'<frames-prefix>','exec'))
import copy
from PIL import Image,ImageDraw
oldC=C.copy(); oldd=copy.deepcopy(d)
previous=Q/'view-glove-b02-opposition-frames-20261209T161248594162Z'
x=np.array(json.loads((previous/'results.json').read_text())['newParameters'])
out=Q/('view-glove-b02-anatomy-relief-'+datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ'));out.mkdir()
print('OUTPUT',out,flush=True)
plan={'baseSHA256':h,'rigSHA256':hashlib.sha256((previous/'field-glove-rig-qa.blend').read_bytes()).hexdigest(),'goal':'Dorsal metacarpal arch, MCP knuckles and phalangeal joint/shaft contrast; retain cuff, thumb contact pads, first-web support and existing rig','sourceRefs':['https://www.handsurgeryresource.net/surface-anatomy','https://www.ncbi.nlm.nih.gov/sites/books/NBK538343/','https://www.ncbi.nlm.nih.gov/sites/books/NBK580533/'],'method':'Bone landmark guided smooth relief; dimensions artistic not clinical; preserve topology and all weights; fixed thumb, web and volar digit surfaces','acceptance':'visible improvement and no contact/area regression; smoke first; full matrices only if promising'}
(out/'plan.json').write_text(json.dumps(plan,indent=2))
# Exact prior ray sample coordinates, fixed palm-frame Z; report changes in span only for two-hit pairs.
section=json.loads((P.parent/'section-audit.json').read_text())
def sections(v):
    a=v[tri]*1000; ab=a[:,1]-a[:,0];ac=a[:,2]-a[:,0]
    det=ab[:,0]*ac[:,1]-ab[:,1]*ac[:,0]
    valid=np.abs(det)>1e-10
    result=[]
    for s in section['samples']:
        xx=s['xMM']-a[:,0,0]; yy=s['yMM']-a[:,0,1]
        u=np.divide(xx*ac[:,1]-yy*ac[:,0],det,out=np.zeros_like(det),where=valid)
        w=np.divide(ab[:,0]*yy-ab[:,1]*xx,det,out=np.zeros_like(det),where=valid)
        ok=valid&(u>=-1e-9)&(w>=-1e-9)&(u+w<=1+1e-9)
        z=np.sort((a[:,0,2]+u*ab[:,2]+w*ac[:,2])[ok])
        hits=[float(y) for i,y in enumerate(z) if i==0 or y-z[i-1]>1e-5]
        result.append({'xMM':s['xMM'],'yMM':s['yMM'],'hits':len(hits),'spanMM':hits[-1]-hits[0] if len(hits)>=2 else None})
    return result
def edgeinfo(v):
    a=[60,61]; return {'lengthMM':float(np.linalg.norm(v[a[0]]-v[a[1]])*1000),'neighborAreaRatios':(areas(v)/areas(oldC))[[56,63]].tolist()}
phases={str(t):newskin(stage(x,t)) for t in (0,.25,.5,.75,1)}
base_s=sections(oldC); diag={}
for label,v in phases.items():
    ss=sections(v); ratios=[b['spanMM']/a['spanMM'] for a,b in zip(base_s,ss) if a['hits']==b['hits']==2 and a['spanMM']>0]
    diag[label]={'edge':edgeinfo(v),'twoHitPaired':len(ratios),'minSpanRatio':min(ratios) if ratios else None,'maxSpanRatio':max(ratios) if ratios else None,'samples':ss}
(out/'baseline-local-diagnostics.json').write_text(json.dumps({'method':'fixed Z ray span, not tracked tissue or local volume; historical XY samples','edge60_61':{'tags':[tags[i] for i in [60,61]],'weights':[d['weights'][i] for i in [60,61]],'triangles':[56,63]},'phases':diag},indent=2))
print('BASE DIAGNOSTICS',[(k,v['edge']['lengthMM'],v['twoHitPaired'],v['minSpanRatio']) for k,v in diag.items()],flush=True)
# Anatomy shape field from four MCP landmarks; distinguish metacarpal ridges from interosseous valleys.
def g(a,c,s):return np.exp(-.5*((a-c)/s)**2)
def S(a,b,z):return smooth((z-a)/(b-a))
v=oldC*1000; q=v.copy(); xx,yy,zz=v.T
digits=['little','ring','middle','index']
palm=np.array([t=='palm' for t in tags]); dorsal=1-S(-10,-2,zz)
# Guard CMC-driven web and wrist, with a continuous spatial taper rather than discontinuous selection.
cmc=np.array([w.get('thumb.CMC',0) for w in d['weights']])
webguard=1-S(.05,.4,cmc); radialguard=1-S(37,47,yy)
prox=1-S(51,78,xx)
dorsal_field=np.zeros(len(v)); support=np.zeros(len(v))
for digit in digits:
    px,py,pz=np.array(B[digit+'.MCP']['pivot'])*1000
    center=py+(xx-px)*(-py*.0030)
    # Narrow dorsal ridge becomes a rounded metacarpal head near its pivot.
    ridge=g(yy,center,5.6)*g(xx,25,24)
    head=g(yy,py,7.3)*g(xx,px+1.5,9.0)
    dorsal_field+=1.8*ridge+3.1*head
    support=np.maximum(support,g(yy,center,7.5))
dorsal_field-=1.5*(1-support)*g(xx,23,24)
mask=palm*dorsal*webguard*radialguard*prox
q[:,2]-=mask*dorsal_field
# More natural proximal and middle phalangeal shafts and rounded dorsal PIP/DIP joints.
# Keep palmar pads untouched and smoothly fade at the finger web; no joint angle change.
for digit in digits:
    ids0=np.array([t==digit for t in tags])
    p0=np.array(B[digit+'.MCP']['pivot'])*1000
    p1=np.array(B[digit+'.PIP']['pivot'])*1000
    p2=np.array(B[digit+'.DIP']['pivot'])*1000
    tip=np.array(B[digit+'.DIP']['tip'])*1000
    ax=unit(p1-p0); lat=unit(np.array(B[digit+'.MCP']['axis']))
    dist=(v-p0)@ax; lateral=(v-p0)@lat
    dp=np.linalg.norm(p1-p0); dd=(p2-p0)@ax; end=(tip-p0)@ax
    fade=S(5,15,dist)*(1-S(end-9,end-2,dist))
    # Preserve the contact region of the index; dorsal-only modest relief.
    joint=1.65*g(dist,dp,5)+1.15*g(dist,dd,4)
    shaft=.9*g(dist,.53*dp,7)+.65*g(dist,(dp+dd)/2,5)
    fac=ids0*fade*(1-S(-4,1,zz-p0[2]))
    q[:,2]-=fac*(joint-shaft)
    q-=np.outer(fac*.035*lateral*(g(dist,.53*dp,8)+g(dist,(dp+dd)/2,5)),lat)
C=q/1000; C[np.all(q==v,axis=1)]=oldC[np.all(q==v,axis=1)]; candidate=copy.deepcopy(oldd);candidate['vertices']=C.tolist()
assert all(candidate[k]==oldd[k] for k in ('bones','faces','triangles','weights','vertexTags'))
assert np.array_equal(C[np.array(tags)=='thumb'],oldC[np.array(tags)=='thumb'])
# Dorsal-only target: no numerical modification at the already problematic first web endpoints.
C[[60,61,62,63,70,71]]=oldC[[60,61,62,63,70,71]]
candidate['vertices']=C.tolist()
(out/'topology.json').write_text(json.dumps(candidate))
base=areas(C); restE=lengths(C); vh=np.column_stack([C,np.ones(len(C))])
ns.update(V=C.tolist(),F=F,T=T,tags=tags,base=base.tolist())
report={'changedVertices':int(np.count_nonzero(np.linalg.norm(C-oldC,axis=1)>1e-8)),'maxDisplacementMM':float(np.max(np.linalg.norm(C-oldC,axis=1))*1000),'minRestAreaRatio':float(np.min(base/areas(oldC))),'sourceUnchanged':hashlib.sha256(P.read_bytes()).hexdigest()==h,'candidateSHA256':hashlib.sha256((out/'topology.json').read_bytes()).hexdigest(),'smoke':{}}
def clean(a):return not a['contacts'] and not a['compressedTriangles'] and a['minAreaRatio']>=.25
for k,fac,ang in poses:
    if k not in ('curl-0','relaxed','curl-5','curl-10','stress--15','index-thumb','little-ring','asymmetric'):continue
    report['smoke'][k]=evaluate(np.array(pose(candidate,fac,ang)))
    print('SMOKE',k,report['smoke'][k]['contacts'],report['smoke'][k]['minAreaRatio'],flush=True)
for t in (.25,.5,.75,1):
    label='phase-'+str(t);report['smoke'][label]=metrics(newskin(stage(x,t)))
    print('SMOKE',label,report['smoke'][label]['contacts'],report['smoke'][label]['minAreaRatio'],report['smoke'][label]['gapMM'],flush=True)
report['smokePass']=sum(clean(a) for a in report['smoke'].values())
report['smokeTotal']=len(report['smoke'])
report['status']='QA-only; smoke not full acceptance'
(out/'results.json').write_text(json.dumps(report,indent=2,default=lambda o:o.item() if isinstance(o,np.generic) else list(o)))
# Matched CPU views, not actual Armature renders.
sheet=Image.new('RGB',(1200,860),(20,25,30));dr=ImageDraw.Draw(sheet)
for row,(label,data) in enumerate([('Thenar Fold',oldC),('Anatomy relief',C)]):
    for col,(viewname,view) in enumerate([('DORSAL',(-.25,.12,-.55)),('PALMAR',(-.32,.19,.33)),('SIDE',(0,1,.05))]):
        im=ns['render']([tuple(q) for q in data],F,view,False);sheet.paste(im,(col*400,row*430+30));dr.text((col*400+5,row*430+7),label+' | '+viewname,fill='white')
sheet.save(out/'matched-cpu.png')
# New mesh + original rig rotations: transfer independent CPU targets to the original armature.
contract=json.loads((previous/'rig-contract.json').read_text())
for label,t in [('neutral',0),('phase-025',.25),('phase-050',.5),('phase-075',.75),('phase-100',1)]:
    contract['states'][label]['vertices']=newskin(stage(x,t)).tolist()
contract['states']['legacy-end']['vertices']=legacy_skin(params).tolist()
contract['source']=str(out/'topology.json');contract['sourceSHA256']=report['candidateSHA256']
(out/'rig-contract.json').write_text(json.dumps(contract))
print('DONE',json.dumps({k:v for k,v in report.items() if k!='smoke'}),flush=True)
