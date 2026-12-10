"""Matched CPU comparison and reproducible rig-local rotation contract for one pinned QA run."""
import sys
from pathlib import Path
R=Path(__file__).resolve().parents[1]
evidence_dir=Path(sys.argv[1]).resolve()
source=(R/'scripts/qa-view-glove-b02-opposition-frames.py').read_text(encoding='utf8')
prefix=source[:source.index('plan=')];prefix='\n'.join(l for l in prefix.splitlines() if not l.startswith('out=Q/'))
exec(compile(prefix,'<frames-prefix>','exec'))
r=json.loads((evidence_dir/'results.json').read_text()); x=np.array(r['newParameters'])
from PIL import Image,ImageDraw
sheet=Image.new('RGB',(1200,860),(20,25,30));dr=ImageDraw.Draw(sheet)
vs=[('LEGACY END',legacy_skin(params)),('NEW MID',newskin(stage(x,.5))),('NEW END',newskin(x))]
for row,view in enumerate([(-.32,.19,.33),(.15,.16,-.4)]):
    for col,(label,v0) in enumerate(vs):
        im=ns['render']([tuple(q) for q in v0],F,view,False);sheet.paste(im,(col*400,row*430+30));dr.text((col*400+5,row*430+7),label,fill='white')
assert not (evidence_dir/'matched-cpu.png').exists()
sheet.save(evidence_dir/'matched-cpu.png')
# Provide explicit local rotations for independent Blender LBS evaluation.
def rotations(x,legacy=False):
    a,b,c,m,i,im,ip,idd=x
    rr={}
    for k,j in B.items():
        if k=='palm':rr[k]=np.eye(3);continue
        if k=='thumb.CMC':
            rr[k]=(rotation(f,a)@rotation(cross,b)@rotation(lnew,c)) if legacy else (rotation(fixed[:,0],a)@rotation(M[:,1],b)@rotation(M[:,2],c))
        else:
            deg={'thumb.MCP':m,'thumb.IP':i,'index.MCP':im,'index.PIP':ip,'index.DIP':idd}.get(k,0)
            rr[k]=rotation(j['axis'] if legacy else frames[k][:,0],deg)
    return {k:v.tolist() for k,v in rr.items()}
states={}
for label,t in [('neutral',0),('phase-025',.25),('phase-050',.5),('phase-075',.75),('phase-100',1)]:
    xx=stage(x,t);states[label]={'localWorldRotations':rotations(xx),'vertices':newskin(xx).tolist()}
old=np.r_[params[:5],params[5]*np.array([45,60,35])]
states['legacy-end']={'localWorldRotations':rotations(old,True),'vertices':legacy_skin(params).tolist()}
# Pin topology source and pose contract; no source files altered.
with (evidence_dir/'rig-contract.json').open('x') as q:json.dump({'source':str(P),'sourceSHA256':h,'states':states},q)
print('CPU sheet and rig contract saved; six states')
