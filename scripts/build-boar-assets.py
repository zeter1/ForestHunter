"""Original Forest Hunter boar mesh + skin bake, Blender background CLI.
Game Y-up, +Z forward. Runtime uses the same skeleton for both LODs.
"""
import bpy, bmesh, json, random, sys
from pathlib import Path
from mathutils import Vector, noise
from math import sin, cos, pi
ROOT=Path(__file__).resolve().parents[1]
def mix(a,b,t): return tuple(x+(y-x)*t for x,y in zip(a,b))
def clamp(t): return max(0,min(1,t))
def smooth(a,b,x):
    t=clamp((x-a)/(b-a)); return t*t*(3-2*t)
variants={
 'normal':(.95,1.,1.,(.135,.083,.045),.12),
 'runner':(.77,.94,1.04,(.24,.13,.057),.10),
 'armored':(1.13,1.06,1.,(.16,.17,.155),.17),
 'rabid':(.91,1.08,1.03,(.20,.065,.038),.23),
 'boss':(1.15,1.075,1.05,(.105,.075,.062),.35)
}
# parent indices and absolute bind pivots (game coordinates).
bones=[('body',-1,(0,0,0)),('neck',0,(0,.88,.79))]
for x,z in [( .28,.43),(-.28,.43),(.28,-.44),(-.28,-.44)]:
    fore=z>0
    bones.extend([('upper',0,(x,.63,z)),('lower',len(bones),(x,.25,z+(.025 if fore else -.12)))])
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
                if fur:q+=(u*cos(a)+w*sin(a))*(k*.009)
                self.v.append(tuple(q))
                shade=1+k*(.20 if fur else .055)
                if fur:shade*=.84+.16*clamp(q.y)
                self.c.append(tuple(clamp(x*shade) for x in col));self.fur.append(int(fur))
                a,b,t=self.weight(q);t=round(clamp(t),4)
                self.si.extend([a,b,0,0]);self.sw.extend([round(1-t,4),t,0,0])
        for i in range(len(rings)-1):
            for j in range(n):
                a=base+i*n+j;b=base+i*n+(j+1)%n;self.f.append((a,b,b+n,a+n))
        self.f.extend((tuple(base+j for j in reversed(range(n))),tuple(base+(len(rings)-1)*n+j for j in range(n))))
    def zloft(self,sections,col,n=24,fur=True):
        self.tube([((0,y,z),rx,ry) for z,y,rx,ry in sections],col,n,fur)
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
def make(key,near):
    width,height,length,fur,tusklen=variants[key];rng=random.Random(301+len(key))
    dark=mix(fur,(.022,.017,.013),.65);ivory=(.64,.52,.33);m=Mesh(near)
    # Continuous torso-neck-muzzle topology. Blended neck weights, no separate head seam.
    m.weight=lambda q:(0,1,smooth(.53,1.04,q.z))
    sections=[(-.88*length,.75*height,.035,.07),(-.78*length,.76*height,.22*width,.24*height),
      (-.60*length,.79*height,.34*width,.34*height),(-.38*length,.79*height,.39*width,.39*height),
      (-.10,.81*height,.41*width,.42*height),(.18,.84*height,.42*width,.46*height),
      (.40,.86*height,.40*width,.48*height),(.60,.86*height,.34*width,.43*height),
      (.78,.87+(height-1)*.55,.29*width,.34*height),(.91,.93,.29*width,.30),
      (1.04,.91,.275*width,.265),(1.17,.865,.235*width,.23),(1.27,.775,.17,.15),
      (1.43,.73,.137,.115),(1.50,.73,.122,.103)]
    # Distinct shoulder/haunch silhouette without changing the combat proxy.
    shoulder={'normal':1.04,'runner':.94,'armored':1.11,'rabid':1.03,'boss':1.10}[key]
    haunch={'normal':.98,'runner':.94,'armored':.99,'rabid':1.02,'boss':1.04}[key]
    sections=[(z,y,rx*(shoulder if .1<z<.7 else haunch if z<-.35 else 1),
              ry*(1.025 if .12<z<.65 else 1)) for z,y,rx,ry in sections]
    m.zloft(sections,fur,32)
    count=(32 if key=='boss' else 26) if near else (10 if key=='boss' else 8)
    for i in range(count):
        z=-.57+i*(1.15/(count-1))
        for side in (-1,1):
            x=side*rng.uniform(.025,.16)*width;z+=rng.uniform(-.017,.017)
            # Root fibers inside the loft, with a swept, tapered crest rather than spikes.
            y=(1.15+.16*(1-abs(z)))*height-.22*abs(x)
            h=rng.uniform(.025,.055)*(1.65 if key=='boss' else 1)
            m.tube([((x,y-.125,z),.017,.014),((x*1.13,y+h*.20-.025,z-.044),.010,.007),((x*1.24,y+h-.02,z-.10),.001,.001)],mix(dark,fur,rng.uniform(.15,.55)),5,True)
    m.weight=lambda q:(0,10,smooth(.78,1.02,-q.z))
    m.tube([((0,.88,-.77),.047,.047),((0,.80,-.94),.034,.033),((.015,.70,-1.06),.022,.022),((.035,.61,-1.07),.013,.014),((.065,.60,-1.03),.005,.006)],dark,10)
    if near:m.ell((.045,.61,-1.065),(.027,.043,.039),dark,9,5,True)
    m.weight=lambda q:(1,1,0.)
    def ell(c,r,col,n=12,steps=8,f=False):m.ell((c[0],c[1]+.88,c[2]+.96),r,col,n,steps,f)
    def tube(rings,col,n=12,f=False):m.tube([((x,y+.88,z+.96),rx,ry) for (x,y,z),rx,ry in rings],col,n,f)
    ell((0,-.15,.54),(.149,.095,.053),(.077,.048,.036),18)
    ell((0,-.205,.18),(.183,.082,.30),mix(dark,fur,.18),16)
    if near:ell((0,-.226,.40),(.127,.045,.145),dark,12,5)
    for s in (-1,1):
        ell((s*.057,-.132,.585),(.033,.016,.009),(.012,.008,.006))
        eye=.275*width
        start=len(m.v)
        ell((s*(eye-.019),.073,.12),(.059,.047,.068),dark,f=True)
        # Dark socket becomes a thin, slightly curved crease outside the closed lid.
        m.close_range(start,lambda q:(s*(eye+.039)+(q[0]-s*(eye-.019))*.14,.953+(q[1]-.953)*.105+.004*cos((q[2]-1.08)*35),1.09+(q[2]-1.08)*.78))
        if near:
            ell((s*(eye-.038),-.055,.06),(.081,.095,.15),mix(fur,dark,.18),12,6,True)
            ell((s*(eye-.019),.116,.115),(.061,.030,.073),mix(fur,dark,.52),12,5,True)
        start=len(m.v)
        ell((s*(eye+.022),.076,.15),(.021,.022,.028),(.29,.145,.035))
        if near:ell((s*(eye+.039),.076,.159),(.010,.015,.013),(.008,.006,.003))
        # Retract the iris/pupil behind a real skin-coloured lid, not a black eye.
        m.close_range(start,lambda q:(q[0]-s*.09,.954+(q[1]-.956)*.2,q[2]))
        start=len(m.v)
        ell((s*(eye-.006),.073,.13),(.044,.045,.066),mix(fur,dark,.24),12,8,True)
        # At rest the lid geometry is tucked inside the head; morph out on death.
        inner=Vector((s*(eye-.10),.953,1.09))
        for i in range(start,len(m.v)):
            m.closed[i]=m.v[i]
            m.v[i]=tuple(inner+(Vector(m.v[i])-inner)*.025)
        ear=11 if s<0 else 12
        m.weight=lambda q,ear=ear:(1,ear,smooth(1.09,1.27,q.y))
        tube([((s*.18,.22,-.16),.081,.059),((s*.23,.30,-.18),.086,.034),((s*.29,.41,-.22),.046,.023),((s*.31,.48,-.27),.005,.006)],dark,12,True)
        if near:tube([((s*.19,.24,-.115),.036,.016),((s*.23,.31,-.142),.049,.011),((s*.28,.40,-.186),.028,.009),((s*.30,.45,-.235),.003,.003)],mix(fur,(.22,.10,.075),.38),10)
        m.weight=lambda q:(1,1,0.)
        tube([((s*.15,-.20,.26),.044,.045),((s*.20,-.23,.34),.043,.044),((s*.24,-.20,.40),.036,.037),((s*.255,-.14,.42),.027,.028),((s*.265,-.10+tusklen*.5,.405),.017,.018),((s*.265,-.10+tusklen,.36),.002,.002)],ivory)
        if key=='boss':tube([((s*.18,.24,-.20),.065,.055),((s*.25,.40,-.24),.052,.043),((s*.31,.57,-.32),.036,.028),((s*.34,.68,-.46),.002,.002)],dark)
    for i,(x,z) in enumerate([( .28,.43),(-.28,.43),(.28,-.44),(-.28,-.44)]):
        fore=i<2;up=2+i*2;lo=up+1
        def weight(q,up=up,lo=lo):
            if q.y>.47:return (up,0,smooth(.47,.67,q.y))
            return (up,lo,1-smooth(.16,.34,q.y))
        m.weight=weight
        m.tube([((x,.68,z),.105*width,.12),((x,.48,z+(-.025 if fore else -.10)),.12*width,.13),
            ((x,.32,z+(.025 if fore else -.12)),.080,.087),((x,.24,z+(.025 if fore else -.12)),.069,.074),
            ((x,.10,z+.04),.048,.052),((x,.04,z+.055),.047,.049)],fur,16,True)
        m.weight=lambda q,lo=lo:(lo,lo,0.)
        for s in (-1,1):
            m.ell((x+s*.030,.035,z+.079),(.032,.035,.067),(.024,.022,.018),10,6)
            if near:m.ell((x+s*.034,.105,z-.004),(.014,.025,.022),dark,7,4)
    if key=='armored':
        m.weight=lambda q:(0,1,smooth(.53,1.04,q.z))
        for s in (-1,1):
            m.ell((s*.28,.86,.27),(.145,.32,.42),mix(fur,dark,.16),18,10,True)
            # Overlapping organic keratin scutes; no change to physical armor.
            for j in range(3 if near else 2):
                z=.08+j*(.20 if near else .31)
                m.ell((s*(.494-.014*j),.94-.022*j,z),(.072,.185,.137),
                      mix(dark,(.26,.24,.20),.46-.06*j),12,6)
            if near:m.ell((s*.32,1.12,.28),(.10,.09,.19),mix(dark,fur,.45),12,5)
    if key=='boss':
        # Weathered dark dorsal coat and muted diagonal shoulder markings.
        for i,(x,y,z) in enumerate(m.v):
            if not m.fur[i]:continue
            dorsal=smooth(.98,1.38,y)*(.55+.45*(1-clamp(abs(x)/.42)))
            c=tuple(v*(1-.28*dorsal) for v in m.c[i])
            if x>.24 and -.12<z<.48 and .68<y<1.17:
                stripe=max(0,1-abs(y-(.80+.45*z))/.045)
                c=mix(c,(.19,.115,.085),.42*stripe)
            m.c[i]=c
    return m.bake(key+('-near' if near else '-far'))
out={key:{'near':make(key,True),'far':make(key,False)} for key in variants}
asset=ROOT/'src/assets/forest-boar.js'
asset.write_text('// Original Blender skin/LOD bake: scripts/build-boar-assets.py\n(globalThis.ForestHunter??={}).assets??={};\nForestHunter.assets.boar='+json.dumps({'bones':bones,'variants':out},separators=(',',':'))+';\n',encoding='utf-8')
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
    mat.node_tree.links.new(colors.outputs['Color'],shader.inputs['Base Color'])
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
    bpy.ops.wm.save_as_mainfile(filepath=str(folder/'forest-boars.blend'),compress=True)
if '--save-blend' in sys.argv:save_blend()
