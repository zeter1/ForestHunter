"""Original Forest Hunter boar mesh + skin bake, Blender background CLI.
Game Y-up, +Z forward. Runtime uses the same skeleton for both LODs.
"""
import bpy, bmesh, json, random, sys, tempfile, base64
from pathlib import Path
from mathutils import Vector, noise
from math import sin, cos, pi
ROOT=Path(__file__).resolve().parents[1]
def mix(a,b,t): return tuple(x+(y-x)*t for x,y in zip(a,b))
def clamp(t): return max(0,min(1,t))
def smooth(a,b,x):
    t=clamp((x-a)/(b-a)); return t*t*(3-2*t)
variants={
 'normal':(.97,1.,1.,(.091,.059,.034),.139),
 'runner':(.82,.948,1.04,(.142,.077,.033),.12),
 'armored':(1.085,1.052,1.,(.084,.073,.059),.168),
 'rabid':(.94,1.027,1.028,(.112,.045,.024),.169),
 'boss':(1.105,1.065,1.05,(.066,.046,.032),.216)
}
# parent indices and absolute bind pivots (game coordinates).
bones=[('body',-1,(0,0,0)),('neck',0,(0,.88,.79))]
for x,z in [( .28,.43),(-.28,.43),(.28,-.44),(-.28,-.44)]:
    fore=z>0
    bones.extend([('upper',0,(x,.63,z)),('lower',len(bones),(x,.25,z+(.079 if fore else -.048)))])
# Secondary appendages are children of the original rig; old bone indices stay stable.
bones.extend([('tail',0,(0,.88,-.77)),('earL',1,(-.18,1.10,.80)),('earR',1,(.18,1.10,.80))])
class Mesh:
    def __init__(self,near):
        self.near=near; self.v=[]; self.f=[]; self.c=[]; self.fur=[]; self.si=[]; self.sw=[]
        self.weight=lambda q:(0,0,0.)
        self.closed={}
    def close_range(self,start,transform):
        for i in range(start,len(self.v)):
            self.closed[i]=tuple(transform(self.v[i]))
    def vertex(self,q,col,fur,shade):
        self.v.append(tuple(q))
        self.c.append(tuple(clamp(x*shade) for x in col));self.fur.append(int(fur))
        a,b,t=self.weight(q);t=round(clamp(t),4)
        self.si.extend([a,b,0,0]);self.sw.extend([round(1-t,4),t,0,0])
    def bridge(self,base,n,count):
        for i in range(count-1):
            for j in range(n):
                a=base+i*n+j;b=base+i*n+(j+1)%n;self.f.append((a,b,b+n,a+n))
        self.f.extend((tuple(base+j for j in reversed(range(n))),tuple(base+(count-1)*n+j for j in range(n))))
    def tube(self,rings,col,n=16,fur=False):
        if not self.near:n=max(5,int(n*.48))
        base=len(self.v)
        for i,(center,rx,ry) in enumerate(rings):
            p=Vector(center)
            d=Vector(rings[min(i+1,len(rings)-1)][0])-Vector(rings[max(i-1,0)][0]);d.normalize()
            u=Vector((1,0,0))
            if abs(d.dot(u))>.92:u=Vector((0,0,1))
            u=(u-d*d.dot(u)).normalized();w=d.cross(u).normalized()
            for j in range(n):
                a=2*pi*j/n
                q=p+u*(rx*cos(a))+w*(ry*sin(a))
                k=noise.noise_vector(q*23)[0]
                self.vertex(q,col,fur,1+k*(.16 if fur else .055))
        self.bridge(base,n,len(rings))
    def ell(self,center,radii,col,n=12,steps=8,fur=False):
        x,y,z=center;rx,ry,rz=radii
        if not self.near:steps=max(4,steps//2)
        self.tube([((x,y,z-rz*cos(pi*i/steps)),max(.002,rx*sin(pi*i/steps)),max(.002,ry*sin(pi*i/steps))) for i in range(steps+1)],col,n,fur)
    def bake(self,name):
        mesh=bpy.data.meshes.new(name);mesh.from_pydata(self.v,[],self.f);mesh.update()
        bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(mesh);bm.free()
        mesh.calc_loop_triangles()
        data=dict(position=[round(x,4) for v in mesh.vertices for x in v.co],
            color=[round(x,3) for c in self.c for x in c],fur=self.fur,
            skinIndex=self.si,skinWeight=self.sw,index=[i for tri in mesh.loop_triangles for i in tri.vertices])
        data['closedEye']=[[i,*[round(x-data['position'][i*3+j],4) for j,x in enumerate(q)]] for i,q in sorted(self.closed.items())]
        assert len(data['position'])==len(data['color'])==len(self.v)*3
        assert len(self.si)==len(self.sw)==len(self.v)*4
        bpy.data.meshes.remove(mesh);return data
# A skin cross-section is (forward, underside, ridge, half-width).
# Keep the closed 15-ring trunk first for the camera/containment oracle.
def make(key,near):
    width,height,length,fur,tusklen=variants[key]
    rng=random.Random(301+len(key))
    m=Mesh(near)
    boss=key=='boss';fast=key=='runner';scarred=key=='rabid'
    dark=mix(fur,(.012,.008,.006),.76)
    mane=mix(fur,(.255,.204,.137),.57 if boss else .20)

    def coat(q):
        x,y,z=q
        dorsal=smooth(.98,1.30,y/height)
        highlight=.78+.27*smooth(.52,1.14,y)-.12*smooth(.65,.94,z)
        if scarred:highlight+=.28*dorsal
        if key=='armored':highlight-=.12*smooth(.42,.82,y)
        cheek=smooth(.75,1.12,z)*(1-smooth(1.14,1.46,z))
        shade=(.50+.53*smooth(.39,.84,y))*(highlight+.16*cheek)
        base=mix(fur,mane,.58*dorsal)
        return tuple(v*shade for v in base)

    def lock(p,d,side,r,col):
        # A tapered triangular section with a swept tip. The root is buried
        # inside the skin; the normals still catch light when seen end-on.
        p=Vector(p);d=Vector(d);side=Vector(side).normalized()
        cross=d.cross(side).normalized()
        off=len(m.v)
        for q,k in [(p-side*r,.53),(p+side*r,.67),(p+cross*r*.72,1.03),(p+d,1.48)]:
            m.vertex(q,col,1,k)
        m.f.extend(tuple(off+k for k in face) for face in [(0,2,1),(0,1,3),(1,2,3),(2,0,3)])

    def neck(q):return (0,1,smooth(.54,1.,q.z))
    m.weight=neck
    trunk=[(-.914,.698,.818,.042),(-.86,.567,.956,.201),(-.733,.475,1.045,.305),
           (-.54,.414,1.104,.356),(-.328,.457,1.133,.347),(-.105,.439,1.163,.350),
           (.129,.389,1.231,.392),(.344,.386,1.292,.406),(.553,.428,1.285,.375),
           (.738,.483,1.177,.306),(.906,.538,1.086,.278),(1.051,.560,1.006,.243),
           (1.209,.544,.886,.198),(1.373,.524,.761,.139),(1.502,.513,.690,.106)]
    sections=[]
    for z,b,t,w in trunk:
        body=1-smooth(.62,1.29,z)
        z=z*(length if z<0 else 1)
        w*=1+(width-1)*body
        if .09<z<.73 and key=='armored':w*=1.08
        if fast:b+=.065*body
        t+=(height-1)*body
        sections.append((z,b,t,w))
    def section(z):
        i=next((k for k in range(1,len(sections)) if sections[k][0]>=z),len(sections)-1)
        a,b=sections[i-1:i+1]
        return mix(a[1:],b[1:],clamp((z-a[0])/(b[0]-a[0])))
    # Anatomical rings lie in transverse planes even near the sloping snout.
    n=32 if near else 15
    for z,b,t,w in sections:
        for j in range(n):
            angle=2*pi*j/n
            h=sin(angle);x=w*cos(angle)
            y=(b+t+(t-b)*h)*.5
            x*=1-.13*max(0,h)*smooth(.45,1.05,z)
            if z<.72:
                x*=1+.04*cos(3*angle)*cos(angle)
            q=Vector((x,y,z))
            m.vertex(q,coat(q),1,.97+.10*noise.noise_vector(q*10)[0])
    m.bridge(0,n,len(sections))
    for j in range(522 if near else 64):
        # Vary width, sweep, length and colour of individual locks.
        z=rng.triangular(-.674,.814,.48) if j%2 else rng.uniform(-.724,.786)
        b,t,w=section(z)
        x=rng.uniform(-.61,.61)*w
        y=(b+t+(t-b)*max(0,1-(x/w)**2)**.5)*.5
        ridge=(.28+.72*smooth(-.52,.38,z))*(1-smooth(.56,.88,z))
        spread=rng.uniform(.019,.079)*ridge*(1.55 if boss or scarred else .68 if fast else 1.)
        delta=rng.uniform(.062,.178)
        rise=spread+.024
        # Rotate the tip around the central shaft so the locks read as
        # overlapping tufts both in profile and from directly in front.
        c=mix(fur,(.347,.276,.185) if not boss else (.49,.417,.312),rng.uniform(.25,.97)*ridge)
        lock((x,y-.019,z),(x*.332, rise,-delta),(1,rng.uniform(-.87,.87),.04),
             rng.uniform(.012,.026) if near else .035,c)
    if near:
        for sign in (-1,1):
            for _ in range(82):
                z=rng.uniform(-.79,.925)
                bottom,top,w=section(z)
                a=rng.uniform(-1.43,-.45)
                p=(sign*w*.95*cos(a),(bottom+top+(top-bottom)*sin(a))*.5+.011,z)
                lock(p,(sign*.013,-rng.uniform(.02,.051),-rng.uniform(.038,.110)),(1,.24*sign,0),.015,mix(dark,fur,.18))

    # Tail including the coarse brush.
    m.weight=lambda q:(0,10,smooth(.78,1.01,-q.z))
    back=-.84*length
    m.tube([((0,.877,back),.037,.041),((.008,.83,back-.126),.023,.024),
            ((.027,.766,back-.242),.017,.017),((.055,.709,back-.338),.026,.028),
            ((.078,.621,back-.396),.033,.043),((.091,.568,back-.476),.004,.003)],dark,10,True)
    for i in range(19 if near else 4):
        lock((.068+rng.uniform(-.02,.02),.664,back-.37),(.022,-rng.uniform(.052,.13),-rng.uniform(.05,.13)),(1,0,0),.013,dark)

    # Graduated muzzle, mouth, nose pad and inset nostrils.
    m.weight=lambda q:(1,1,0.)
    m.tube([((0,.603,1.017),.107,.052),((0,.58,1.183),.155,.054),
            ((0,.551,1.36),.121,.047),((0,.542,1.456),.089,.033),
            ((0,.548,1.487),.044,.021)],mix(fur,dark,.72),16,True)
    nose=(.068,.056,.046)
    m.tube([((0,.605,1.45),.102,.084),((0,.602,1.489),.123,.095),
            ((0,.604,1.511),.114,.089),((0,.605,1.534),.134,.099),
            ((0,.605,1.551),.113,.089),((0,.605,1.557),.084,.062)],nose,22)
    for s in (-1,1):
        m.ell((s*.055,.61,1.554),(.028,.03,.008),(.004,.002,.001),10,5)
        m.tube([((s*.121,.53,1.395),.005,.004),((s*.147,.566,1.28),.008,.006),
                ((s*.172,.59,1.165),.007,.006),((s*.171,.61,1.096),.001,.001)],(.008,.004,.002),6)
        if near:
            # Raised nasal edge with a recessed dark centre and radiating folds.
            m.tube([((s*.024,.611,1.547),.004,.003),((s*.042,.632,1.554),.006,.005),
                    ((s*.069,.629,1.55),.006,.006),((s*.09,.614,1.54),.003,.003)],(.092,.066,.048),7)
            for k in range(3):
                z=1.387+k*.036
                y=.756-.76*(z-1.387)
                m.tube([((0,y,z),.004,.005),((s*.069,y-.018,z),.009,.008),
                        ((s*.114,y-.062,z-.008),.006,.007)],mix(fur,dark,.31),6,True)
        # Each eye sits in the tapered skull, under a furred brow.
        eye=.202+(width-1)*.063
        start=len(m.v)
        m.ell((s*eye,.892,1.078),(.026,.021,.044),(.014,.007,.004),12,6)
        m.close_range(start,lambda q:(s*(eye+.011)+.34*(q[0]-s*eye),.89+.10*(q[1]-.892)+.004*cos((q[2]-1.078)*46),q[2]))
        start=len(m.v)
        m.ell((s*(eye+.014),.893,1.081),(.016,.015,.022),(.157,.071,.019),12,6)
        m.ell((s*(eye+.026),.895,1.086),(.009,.012,.015),(.003,.001,.001),10,5)
        if near:m.ell((s*(eye+.033),.902,1.093),(.004,.004,.004),(.88,.81,.62),6,4)
        m.close_range(start,lambda q:(q[0]-s*.070,.893+(q[1]-.893)*.25,q[2]))
        start=len(m.v)
        m.ell((s*(eye-.001),.896,1.079),(.028,.038,.054),mix(fur,dark,.29),10,6,True)
        inner=Vector((s*(eye-.085),.884,1.068))
        for i in range(start,len(m.v)):
            m.closed[i]=m.v[i]
            m.v[i]=tuple(inner+(Vector(m.v[i])-inner)*.035)
        m.tube([((s*(eye+.004),.929,.926),.027,.023),((s*(eye+.003),.936,1.016),.039,.028),
                ((s*(eye-.009),.927,1.083),.038,.023),((s*.161,.885,1.175),.018,.012),
                ((s*.132,.822,1.225),.004,.005)],mix(fur,dark,.04),10,True)
        if near:
            m.tube([((s*(eye-.01),.855,1.001),.041,.029),((s*(eye-.005),.86,1.058),.035,.021),
                    ((s*.168,.842,1.151),.019,.011),((s*.154,.807,1.203),.003,.002)],mix(fur,dark,.22),9,True)
            for _ in range(34):
                y=rng.uniform(.644,.83)
                z=rng.uniform(.87,1.146)
                b,t,w=section(z)
                x=w*max(.02,1-((y-b)/(t-b)*2-1)**2)**.5
                lock((s*(x-.023),y,z),(.054*s,-rng.uniform(.018,.056),-rng.uniform(.054,.119)),(0,1,0),.011,mix(dark,fur,rng.uniform(.53,1.)))
        # Folded ears with a concave forward-facing pinna, a rolled outer edge and guard hairs.
        ear=11 if s<0 else 12
        m.weight=lambda q,ear=ear:(1,ear,smooth(.977,1.217,q.y))
        slope=.074 if fast else .138 if scarred else .104
        for inside in [False,True]:
            base=len(m.v);n=11 if near else 7
            rings=[(.979,.056),(1.064,.082),(1.136,.092),(1.201,.067),(1.252,.035),(1.291,.005)]
            for i,(y,w) in enumerate(rings):
                h=(y-.979)/.312
                for j in range(n):
                    u=2*j/(n-1)-1
                    radius=w*(.95 if fast else 1.08 if boss else 1)
                    x=s*(.184+h*slope+radius*u)
                    z=.874-.103*h-1.02*radius*u
                    dip=radius*(1-u*u)
                    z+=(-1.14*dip if not inside else -.54*dip+.029*sin(h*pi))
                    if scarred and i==3 and j==n-1:z-=.03;x-=s*.041
                    col=mix((.017,.010,.007),fur,.78*abs(u)**3+.11*h) if inside else mix(dark,fur,.67)
                    m.vertex(Vector((x,y,z)),col,1,.79+.91*abs(u)**5)
            for i in range(len(rings)-1):
                for j in range(n-1):
                    a=base+i*n+j
                    face=(a,a+1,a+n+1,a+n)
                    m.f.append(face if (s==1)==inside else face[::-1])
        # Join the outer ear to the recessed inner fold.
        span=len(rings)*n
        for edge in [0,n-1]:
            for i in range(len(rings)-1):
                a=base+i*n+edge
                m.f.append((a,a+n,a+n-span,a-span))
        for end in [0,len(rings)-1]:
            for i in range(n-1):
                a=base+end*n+i
                m.f.append((a,a+1,a+1-span,a-span))
        # Short outward-facing tufts along the two rims.
        for i in range(38 if near else 5):
            k=rng.randrange(1,5)
            t=rng.random()
            y,w=mix(rings[k],rings[k+1],t)
            u=1 if i%2 else -1
            h=(y-.979)/.312
            lock((s*(.184+slope*h+w*u*.91),y,.885-.103*h-1.02*w*u),
                 (s*(.018*u+.006),rng.uniform(.012,.033),-.016*u-.006),(1,0,-s),.006,
                 mix(fur,mane,.34))
        m.weight=lambda q:(1,1,0.)
        # Curving lower canine. Dark roots, warm enamel, narrow worn tips.
        h=tusklen*(.72 if s<0 and boss else .91)
        base=len(m.v)
        m.tube([((s*.121,.588,1.256),.025,.018),((s*.161,.568,1.304),.026,.031),
               ((s*.179,.578,1.32),.024,.029),((s*.191,.60+h*.26,1.303),.017,.022),
               ((s*.203,.592+h*.69,1.276),.012,.014),((s*.207,.596+h,1.247),.006 if boss and s<0 else .002,.004)],
               (.435,.339,.221),13)
        for i in range(base,len(m.v)):
            m.c[i]=mix((.062,.028,.011),m.c[i],smooth(.564,.706,m.v[i][1]))
        if near:m.ell((s*.165,.604,1.244),(.018,.014,.031),(.21,.141,.083),8,4)
    # Cant the pad upward. Each nostril and crease follows the pad.
    for i, (x,y,z) in enumerate(m.v):
        if z>1.45:
            m.v[i]=(x,y+.012*smooth(1.45,1.557,z),z+(y-.603)*.45*smooth(1.45,1.535,z))
    # Muscle volumes taper from deep inside the body to each fetlock. Use
    # horizontal sections to preserve the shoulder, hock and split hoof profile.
    for i,(x,z) in enumerate([( .28,.43),(-.28,.43),(.28,-.44),(-.28,-.44)]):
        fore=i<2;up=2+i*2;lo=up+1;s=1 if x>0 else -1
        def weight(q,up=up,lo=lo):
            if q.y>.408:return (0,up,1-smooth(.40,.81,q.y))
            blend=1-smooth(.202,.349,q.y)
            return (lo,lo,0.) if blend>.998 else (up,lo,blend)
        m.weight=weight
        if fore:
            rings=[(1.116,.162,-.082,.071,.103),(.95,.205,-.056,.153,.226),
                (.80,.238,-.043,.171,.245),(.651,.265,-.026,.155,.211),
                (.52,.285,-.011,.125,.164),(.4,.287,-.015,.093,.119),
                (.315,.284,.032,.081,.099),(.253,.28,.048,.067,.078),
                (.201,.28,.042,.058,.068),(.142,.28,.036,.052,.055),(.088,.28,.049,.051,.056),(.061,.28,.061,.041,.045)]
        else:
            rings=[(1.01,.162,-.117,.067,.111),(.916,.191,-.109,.149,.202),
                (.784,.222,-.086,.164,.244),(.646,.242,-.053,.168,.226),
                (.519,.258,-.029,.146,.204),(.435,.268,-.024,.121,.159),
                (.343,.277,-.019,.088,.125),(.267,.28,-.054,.078,.099),
                (.222,.28,-.048,.071,.079),(.168,.28,-.012,.063,.067),(.108,.28,.032,.057,.068),(.062,.28,.054,.042,.044)]
        base=len(m.v);n=16 if near else 8
        if not near:rings=[rings[j] for j in (0,2,4,5,7,9,11)]
        for y,cx,dz,rx,rz in rings:
            size=1+(width-1)*smooth(.28,.92,y)
            for j in range(n):
                a=j*2*pi/n
                q=Vector((s*cx*size+rx*cos(a)*size,y,z+dz+rz*sin(a)*size))
                shade=.74+.26*smooth(.28,.80,y)
                col=mix((.035,.024,.016),coat(q),smooth(.116,.737,y))
                m.vertex(q,col,1,shade*(1+.11*noise.noise_vector(q*26)[0]))
        m.bridge(base,n,len(rings))
        if near:
            # Small wisps break up the hard intersection at the shoulder.
            for j in range(31):
                y,cx,dz,rx,rz=rings[rng.randrange(1,7)]
                a=rng.uniform(-1.43,1.43)
                size=1+(width-1)*smooth(.28,.92,y)
                px=s*(cx+rx*cos(a)*.95)*size
                q=Vector((px,y,z+dz+rz*sin(a)*size))
                lock(q,(.008*s,-rng.uniform(.044,.109),-rng.uniform(.016,.047)),(0,0,1),.012,mix(dark,coat(q),.81))
        m.weight=lambda q,lo=lo:(lo,lo,0.)
        # Flattened sole. Keep the centre under the two-link contact anchor.
        for toe in (-1,1):
            hoof=(.029,.023,.018)
            base=len(m.v);n=10 if near else 6
            for y,lead,rx,rz in [(.001,.08,.031,.061),(.014,.089,.032,.068),(.049,.079,.029,.062),(.089,.056,.026,.046)]:
                for j in range(n):
                    a=j*pi*2/n
                    q=Vector((x+toe*(.026+.009*sin(a))+rx*cos(a),y,z+lead+rz*sin(a)))
                    muddy=noise.noise_vector(q*38)[1]
                    m.vertex(q,mix(hoof,(.084,.055,.029),clamp(.41-y*6+muddy*.76)),0,1)
            m.bridge(base,n,4)
            if near:m.ell((x+toe*.03,.111,z-.025),(.013,.026,.017),hoof,7,4)
    if key=='armored':
        m.weight=neck
        for sign in (-1,1):
            for i in range(3):
                # Scutes wrap the shoulder and sink into the upper arm.
                z=.145+.159*i;x=sign*(.407+.027*sin(i*1.72))
                m.tube([((x*.71,.557+.036*i,z+.02),.043,.056),((x*.98,.706+.031*i,z),.083,.139),
                        ((x, .903+.019*i,z),.084,.15),((x*.86,1.08,z-.045),.068,.136),
                        ((x*.59,1.206,z-.065),.044,.088)],mix(dark,fur,.52+.16*i),11,True)
    if boss and near:
        m.weight=neck
        for i in range(2):
            m.tube([((.279,.758+i*.018,.67),.003,.002),((.346,.8+i*.018,.606),.009,.008),
                   ((.401,.938+i*.018,.497),.008,.007),((.358,1.092+i*.018,.363),.002,.002)],(.195,.109,.064),6)
    return m.bake(key+('-near' if near else '-far'))
out={key:{'near':make(key,True),'far':make(key,False)} for key in variants}
# Pack the authored albedo as a compact browser texture without touching the PNG.
coat_path=ROOT/'art-source/boar-coat.png'
tufts_path=ROOT/'art-source/boar-tufts.png'
def pack_map(source):
    img=bpy.data.images.load(str(source))
    with tempfile.TemporaryDirectory(dir=ROOT/'art-source') as tmp:
        encoded=Path(tmp)/'coat.jpg'
        scene=bpy.context.scene
        scene.view_settings.view_transform='Standard'
        scene.render.image_settings.file_format='JPEG'
        scene.render.image_settings.quality=88
        img.save_render(str(encoded),scene=scene)
        assert encoded.read_bytes()[:2]==b'\xff\xd8'
        return 'data:image/jpeg;base64,'+base64.b64encode(encoded.read_bytes()).decode('ascii')
asset=ROOT/'src/assets/forest-boar.js'
asset.write_text('// Original Blender skin/LOD bake: scripts/build-boar-assets.py\n(globalThis.ForestHunter??={}).assets??={};\nForestHunter.assets.boar='+json.dumps({'bones':bones,'variants':out,'coat':pack_map(coat_path),'tufts':pack_map(tufts_path)},separators=(',',':'))+';\n',encoding='utf-8')
for key,lods in out.items():print(key,[(k,len(v['position'])//3,len(v['index'])//3) for k,v in lods.items()])
print(asset,asset.stat().st_size,'bytes')

# Optional editable Blender source, generated from the exact game mesh and weights.
# This is an offline authoring artifact; the browser never loads it.
def save_blend():
    def xyz(p):return (p[0],-p[2],p[1])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat=bpy.data.materials.new('Boar vertex albedo')
    if mat.node_tree is None:mat.use_nodes=True
    mat.node_tree.nodes.clear()
    shader=mat.node_tree.nodes.new('ShaderNodeBsdfPrincipled');shader.inputs['Roughness'].default_value=.89
    output=mat.node_tree.nodes.new('ShaderNodeOutputMaterial')
    mat.node_tree.links.new(shader.outputs['BSDF'],output.inputs['Surface'])
    colors=mat.node_tree.nodes.new('ShaderNodeVertexColor');colors.layer_name='Albedo'
    # Same coat packed for offline material preview. Use object coordinates
    # baked to UVs so the pattern follows deformation of the rig.
    tx=mat.node_tree.nodes.new('ShaderNodeTexImage')
    tx.image=bpy.data.images.load(str(coat_path));tx.image.pack()
    mask=mat.node_tree.nodes.new('ShaderNodeAttribute');mask.attribute_name='Bristles'
    dye=mat.node_tree.nodes.new('ShaderNodeMixRGB');dye.blend_type='MULTIPLY'
    gain=mat.node_tree.nodes.new('ShaderNodeVectorMath');gain.operation='SCALE';gain.inputs['Scale'].default_value=9.
    strands=mat.node_tree.nodes.new('ShaderNodeTexImage')
    strands.image=bpy.data.images.load(str(tufts_path));strands.image.pack()
    layer=mat.node_tree.nodes.new('ShaderNodeMixRGB');layer.inputs[0].default_value=.48
    mat.node_tree.links.new(tx.outputs['Color'],layer.inputs[1])
    mat.node_tree.links.new(strands.outputs['Color'],layer.inputs[2])
    mat.node_tree.links.new(layer.outputs[0],gain.inputs[0])
    mat.node_tree.links.new(mask.outputs['Fac'],dye.inputs[0])
    mat.node_tree.links.new(colors.outputs['Color'],dye.inputs[1])
    mat.node_tree.links.new(gain.outputs[0],dye.inputs[2])
    mat.node_tree.links.new(dye.outputs[0],shader.inputs['Base Color'])
    names=[f'{name}_{i}' for i,(name,_,_) in enumerate(bones)]
    for j,(key,lods) in enumerate(out.items()):
        arm=bpy.data.armatures.new(key+' skeleton');rig=bpy.data.objects.new(key+' rig',arm)
        bpy.context.collection.objects.link(rig);rig.location.x=j*3.4
        bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
        for i,(name,parent,p) in enumerate(bones):
            b=arm.edit_bones.new(names[i]);b.head=xyz(p)
            if i==0:tail=(0,.48,0)
            elif i==1:tail=(0,.75,1.43)
            elif i==10:tail=(0,.61,-1.07)
            elif i>=11:tail=(p[0]*1.65,1.35,.69)
            elif i%2==0:tail=bones[i+1][2]
            else:tail=(p[0],.035,p[2]+.08)
            b.tail=xyz(tail)
            if parent>=0:b.parent=arm.edit_bones[names[parent]]
        bpy.ops.object.mode_set(mode='OBJECT');rig.select_set(False)
        rig.show_in_front=True
        for lod,d in lods.items():
            pos=d['position'];idx=d['index'];data=bpy.data.meshes.new(key+' '+lod)
            data.from_pydata([xyz(pos[i:i+3]) for i in range(0,len(pos),3)],[],[idx[i:i+3] for i in range(0,len(idx),3)])
            data.update()
            for face in data.polygons:face.use_smooth=True
            attr=data.color_attributes.new(name='Albedo',type='FLOAT_COLOR',domain='POINT')
            for i,c in enumerate(attr.data):c.color=(*d['color'][i*3:i*3+3],1.)
            weights=data.attributes.new('Bristles','FLOAT','POINT')
            for i,f in enumerate(d['fur']):weights.data[i].value=.63*f
            uvs=data.uv_layers.new(name='Coat')
            for loop in data.loops:
                x,y,z=pos[loop.vertex_index*3:loop.vertex_index*3+3]
                uvs.data[loop.index].uv=(.56-.63*z+.19*x,.63*y-.27*z+.12*abs(x))
            obj=bpy.data.objects.new(key+' '+lod,data);bpy.context.collection.objects.link(obj)
            obj.parent=rig;data.materials.append(mat)
            obj.shape_key_add(name='Basis')
            lid=obj.shape_key_add(name='EyesClosed')
            for i,dx,dy,dz in d['closedEye']:
                lid.data[i].co+=Vector(xyz((dx,dy,dz)))
            groups=[obj.vertex_groups.new(name=n) for n in names]
            for i in range(len(data.vertices)):
                for k in range(4):
                    w=d['skinWeight'][i*4+k]
                    if w>0:groups[d['skinIndex'][i*4+k]].add([i],w,'ADD')
            mod=obj.modifiers.new('Forest Hunter skeleton','ARMATURE');mod.object=rig
            if lod=='far':obj.hide_set(True);obj.hide_render=True
    folder=ROOT/'art-source';folder.mkdir(exist_ok=True)
    bpy.context.preferences.filepaths.save_version=0
    bpy.context.preferences.filepaths.file_preview_type='NONE'
    bpy.ops.wm.save_as_mainfile(filepath=str(folder/'forest-boars.blend'),compress=True)
if '--save-blend' in sys.argv:save_blend()
