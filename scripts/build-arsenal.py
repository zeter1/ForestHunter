"""Build the Forest Arsenal in Blender 5.x. Run in a new background session.
blender -b --factory-startup --python-exit-code 1 -P scripts/build-arsenal.py
Local coordinates below use the game's metres, Y up, +Z towards the entrance.
The packed mesh library is sampled from Blender geometry. Nothing loads over HTTP.
"""
import base64
import json
import math
from pathlib import Path
import random
import struct
import shutil
import tempfile
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError("Run in a fresh background session")
ROOT = Path(__file__).resolve().parents[1]
blend = ROOT / 'art-source/arsenal.blend'
output = ROOT / 'src/assets/arsenal.js'
if (blend.exists() or output.exists()) and '--replace-arsenal' not in sys.argv:
    raise RuntimeError('Back up the two outputs first, then pass -- --replace-arsenal')
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.resolution_x, scene.render.resolution_y = 1600, 900
scene.render.resolution_percentage = 100
scene.world = bpy.data.worlds.new('Morning')
scene.world.color = (.34,.41,.47)
rng = random.Random(714)
materials, meshes, groups = {}, {}, {}
# The same colour swatches are passed to Three in sRGB.
swatches = dict(pine='223e34',sage='37594b',dark='132722',iron='263535',slate='374841',
    bronze='987040',gold='d6a965',brass='f9cf81',oak='9c6238',cedar='75452b',
    honey='cf8e54',bark='5d3925',edge='754429',ash='876a52',ivory='ebcf95',
    rock='817766',grout='514a40',rock2='a69379',rock3='625d53',black='171b19',
    linen='ffe7b0',amber='ffac39',bulb='fff0ad',wine='8a3026',cloth='53604a',
    canvas='dbc289',moss='547442',leaf='83a551',bottle='31544a',glass='b5d5c9',
    shadow='2b2017',umber='3e261c',saffron='c08432',oxide='91412d',felt='365345')
def linear(x):
    v=x/255
    return v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4

for name,hexval in swatches.items():
    m=bpy.data.materials.new(name.title())
    m.diffuse_color=tuple(linear(v) for v in bytes.fromhex(hexval))+(1,)
    m.metallic=.55 if name in ('iron','gold','brass','bronze') else .035
    m.roughness=.38 if m.metallic>.1 else .76
    # Blender 5 uses the shader graph independently of the solid-view colour.
    if m.node_tree is None:
        m.use_nodes=True
    graph=m.node_tree
    bs=graph.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=m.diffuse_color
    bs.inputs['Roughness'].default_value=m.roughness
    bs.inputs['Metallic'].default_value=m.metallic
    if name in ('pine','sage','edge','oak','honey','bark','cedar','ash'):
        coord=graph.nodes.new('ShaderNodeTexCoord')
        vec=graph.nodes.new('ShaderNodeVectorMath')
        vec.operation='MULTIPLY'
        vec.inputs[1].default_value=(1,12,16)
        grain=graph.nodes.new('ShaderNodeTexNoise')
        grain.inputs['Scale'].default_value=4.8
        grain.inputs['Detail'].default_value=3.0
        grain.inputs['Distortion'].default_value=.48
        ramp=graph.nodes.new('ShaderNodeValToRGB')
        for j,k in enumerate((.42,1.34)):
            pt=ramp.color_ramp.elements[j]
            pt.position=(.265,.735)[j]
            pt.color=tuple(v*k for v in m.diffuse_color[:3])+(1,)
        for i,node in enumerate((coord,vec,grain,ramp)):
            node.location=(-1170+244*i,180)
        graph.links.new(coord.outputs['Object'],vec.inputs[0])
        graph.links.new(vec.outputs[0],grain.inputs['Vector'])
        graph.links.new(grain.outputs['Fac'],ramp.inputs[0])
        graph.links.new(ramp.outputs['Color'],bs.inputs['Base Color'])
    if name in ('bulb','linen','amber','glass'):
        if name=='glass':
            bs.inputs['Transmission Weight'].default_value=.9
            bs.inputs['Roughness'].default_value=.09
            bs.inputs['Alpha'].default_value=.12
            m.diffuse_color=(*m.diffuse_color[:3],.12)
        else:
            bs.inputs['Emission Color'].default_value=m.diffuse_color
            bs.inputs['Emission Strength'].default_value=.65 if name=='linen' else 4
    materials[name]=m

def group(n):
    if n not in groups:
        c=bpy.data.collections.new(n)
        scene.collection.children.link(c)
        groups[n]=c
    return groups[n]

def pos(p):
    x,y,z=p
    return Vector((x,-z,y))

def matrix(x,y,z,rz=0,rx=0,ry=0):
    return Matrix.Translation(pos((x,y,z))) @ Matrix.Rotation(ry,4,'Z') @ Matrix.Rotation(-rz,4,'Y') @ Matrix.Rotation(rx,4,'X')

pieces=[]
bucket='Frame'
kind='shell'
def part(shape,mat,x,y,z,w,h,d,r=0,rz=0,rx=0,ry=0,n=12,k=1,*,label=None,shade=1):
    key=(shape,round(w,5),round(h,5),round(d,5),r,n,k)
    if key not in meshes:
        me=bpy.data.meshes.new(shape)
        bm=bmesh.new()
        if shape=='box':
            bmesh.ops.create_cube(bm,size=1)
            bmesh.ops.scale(bm,vec=(w,d,h),verts=list(bm.verts))
            if r:
                bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(r,.4*min(w,h,d)),segments=1,affect='EDGES')
        elif shape=='truss':
            pts=[(-w/2,-d/2,0),(w/2,-d/2,0),(0,-d/2,h),(-w/2,d/2,0),(w/2,d/2,0),(0,d/2,h)]
            vv=[bm.verts.new(p) for p in pts]
            for f in [(0,1,2),(5,4,3),(3,4,1,0),(0,2,5,3),(1,4,5,2)]:
                bm.faces.new([vv[i] for i in f])
        elif shape=='pod':
            bmesh.ops.create_icosphere(bm,subdivisions=1,radius=.5)
            bmesh.ops.scale(bm,vec=(w,d,h),verts=list(bm.verts))
        else:
            bmesh.ops.create_cone(bm,cap_ends=True,cap_tris=False,segments=n,radius1=w/2,radius2=w*k/2,depth=h)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(me)
        bm.free()
        me.materials.append(materials[mat])
        me.update()
        meshes[key]=me
    o=bpy.data.objects.new(label or bucket,meshes[key])
    o.material_slots[0].link='OBJECT'
    o.material_slots[0].material=materials[mat]
    o.matrix_world=matrix(x,y,z,rz,rx,ry)
    group(bucket).objects.link(o)
    if kind!='preview':
        pieces.append((o,mat,kind,shade))
    return o

def box(mat,x,y,z,w,h,d,r=0,**kw):
    return part('box',mat,x,y,z,w,h,d,r,**kw)

def cyl(mat,x,y,z,w,h,k=1,n=12,**kw):
    return part('turn',mat,x,y,z,w,h,w,n=n,k=k,**kw)

def beam(mat,a,b,t,d,r=.012):
    x,y,z=a
    dx,dy,dz=[v-u for u,v in zip(a,b)]
    return box(mat,x+dx/2,y+dy/2,z+dz/2,math.hypot(dx,dy,dz),t,d,r,rz=math.atan2(dy,math.hypot(dx,dz)),ry=-math.atan2(dz,dx))

def lettering(s,x,y,z,size):
    font=bpy.data.curves.new('Shop name','FONT')
    font.body=s
    font.align_x='CENTER'
    font.align_y='CENTER'
    font.size=size
    font.extrude=.013
    font.bevel_depth=.003
    for p in ('C:/Windows/Fonts/georgiab.ttf','C:/Windows/Fonts/arialbd.ttf'):
        if Path(p).exists():
            font.font=bpy.data.fonts.load(p,check_existing=True)
            break
    o=bpy.data.objects.new('Lettering',font)
    group('Signage').objects.link(o)
    o.matrix_world=matrix(x,y,z,rx=math.pi/2)
    font.materials.append(materials['brass'])
    # Outlines only, no font embedded or required at runtime.
    bpy.context.view_layer.update()
    deps=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.meshes.new_from_object(o.evaluated_get(deps))
    copy=bpy.data.objects.new(s,mesh)
    copy.matrix_world=o.matrix_world.copy()
    mesh.materials.clear()
    mesh.materials.append(materials['brass'])
    group('Signage').objects.link(copy)
    bpy.data.objects.remove(o,do_unlink=True)
    bpy.data.curves.remove(font)

def stone(x,y,z,w,h,d):
    box(rng.choice(['rock','rock','rock2','rock3']),x,y,z,w,h,d,.025,shade=.76+rng.random()*.38)

def boards(x,y,z,width,height,depth,step=.16):
    count=round(width/step)
    for i in range(count):
        q=x-width/2+(i+.5)*width/count
        box('pine',q,y,z,width/count-.004,height,depth,.006,shade=.8+rng.random()*.33)

def wall_lamp(x,y,z):
    box('iron',x,y+.12,z-.16,.11,.44,.10,.01)
    box('bronze',x,y+.39,z,.075,.05,.44,.008)
    cyl('iron',x,y+.29,z,.06,.24)
    cyl('iron',x,y+.17,z,.40,.14,.36,6)
    cyl('bulb',x,y,z,.265,.29,.88,6)
    for a in range(6):
        ang=a*math.pi/3
        cyl('iron',x+.123*math.cos(ang),y,z+.123*math.sin(ang),.018,.31,1,5)
    cyl('bronze',x,y-.163,z,.315,.044,1,6)
    cyl('iron',x,y-.218,z,.10,.084,2.1,6)

def plant(x,y,z,scale):
    s=scale
    cyl('oxide',x,y+.15*s,z,.26*s,.30*s,1.37)
    cyl('honey',x,y+.281*s,z,.39*s,.054*s)
    cyl('umber',x,y+.307*s,z,.33*s,.01*s)
    for j in range(19):
        a=j*2.39
        f=(.025+j*.009)*s
        part('pod','moss' if j%3 else 'leaf',x+math.sin(a)*f,y+(.55-.009*j)*s,z+math.cos(a)*f,.115*s,.58*s,.058*s,rx=.18+j*.085,ry=a)

# Exterior. The shop origin retains the old threshold and GPS landmark.
front,back,half=3.5,-6.5,7
high=4.18
bucket='01 • Stone and joinery'
box('rock3',0,-.16,-1.50,14.18,.27,10.18)
for side in [-1,1]:
    box('pine',side*7,2.08,-1.50,.24,4.2,10.04)
    for i in range(49):
        box('pine',side*7.13,2.07,-6.4+i*.205,.066,4.16,.19,.007,shade=rng.uniform(.8,1.22))
    for z in (-6.39,-3.22,.1,3.44):
        box('bark',side*7.18,2.03,z,.19,4.14,.20,.012)
    for i in range(17):
        stone(side*7.15,.22,-6.18+i*.588,.22,.46,.575)
    box('ash',side*7.17,.49,-1.5,.27,.078,10.10,.01)
    # Large framed shop windows. No solid panel behind the glazing.
    x=side*4.40
    for xx,w in ((side*2.01,.70),(side*6.66,.58)):
        boards(xx,2.09,3.5,w,4.18,.24)
    for y,h in ((.425,.85),(3.65,1.06)):
        boards(x,y,3.5,4.02,h,.24)
    box('grout',side*4.36,.293,3.642,5.3,.58,.13)
    for j in range(2):
        for i in range(9+j):
            w=5.28/(9+j)
            stone(side*(1.72+(i+.5)*w),.141+.282*j,3.712,w-.012,.273,rng.uniform(.14,.20))
    box('ash',side*4.36,.617,3.704,5.36,.104,.32,.022)
    for dx in (-2.03,2.03):
        box('edge',x+dx,1.985,3.54,.136,2.49,.42,.015)
        box('gold',x+dx,.9,3.766,.142,.08,.04,.004)
    for y in (.844,3.14):
        box('edge',x,y,3.54,4.28,.144,.45,.014)
    box('honey',x,.794,3.62,4.33,.092,.52,.014)
    for dx in (-1.20,-.40,.40,1.2):
        box('dark',x+dx,1.99,3.536,.047,2.174,.112,.006)
    for y in (1.4,2.58):
        box('dark',x,y,3.52,4.04,.049,.107,.005)
    kind='preview'
    box('glass',x,1.99,3.48,4.0,2.20,.025)
    kind='shell'
    box('oak',side*6.92,2.10,3.632,.26,4.22,.28,.018)
    box('honey',side*1.65,1.67,3.566,.20,3.34,.4,.017)
    box('bark',side*1.686,1.58,3.80,.26,3.16,.147,.014)
    wall_lamp(2.04*side,2.32,3.948)
box('pine',0,3.69,3.52,3.37,1.06,.24)
box('edge',0,3.176,3.56,3.63,.092,.51,.01)
box('oak',0,4.033,3.65,14.30,.26,.27,.02)
box('pine',0,2.073,-6.5,14.11,4.23,.25)
for i in range(21):
    box('pine',0,.1+i*.199,-6.347,13.85,.194,.069,.004,shade=rng.uniform(.74,1.03))
# Plank flooring with staggered joints. The texture and contact shading are baked in the viewer.
bucket='02 • Floorboards and portico'
kind='floor'
for i in range(40):
    z=-6.375+i*.25
    xs=[-7]+[a+(i%3)*1.12 for a in (-6,-2.36,1.34)]+[7]
    for x0,x1 in zip(xs,xs[1:]):
        box('cedar',(x0+x1)/2,-.038,z,x1-x0-.004,.076,.248,.004,shade=rng.uniform(.69,1.05))
for i in range(9):
    for x in (-4.2,0,4.2):
        box('honey',x,-.052,3.61+i*.22,4.196,.104,.216,.005,shade=rng.uniform(.69,.94))
kind='shell'
for side in (-1,1):
    for x in (2.60,6.12):
        box('oak',side*x,1.85,5.02,.244,3.7,.252,.017)
        box('grout',side*x,.30,5.02,.43,.6,.43,.025)
        for i in range(3):
            stone(side*x,.108+.197*i,5.02,.506,.19,.509)
        box('ash',side*x,.635,5.02,.555,.102,.557,.018)
        for y in (.77,3.39):
            box('bronze',side*x,y,5.02,.272,.17,.285,.013)
            for dx in (-.072,.072):
                cyl('brass',side*x+dx,y,5.174,.033,.03,n=8,rx=math.pi/2)
        beam('cedar',(side*x,2.81,5.02),(side*(x-.69),3.57,5.02),.135,.19)
    beam('cedar',(side*2.6,2.81,5.02),(side*3.35,3.57,5.02),.135,.19)
    box('bark',side*4.57,3.61,4.98,4.15,.203,.22,.017)
    box('slate',side*4.84,3.83,4.32,4.46,.133,2.15,.01,rx=.195)
    for j in range(13):
        box('iron',side*(2.66+j*.36),3.919,4.321,.034,.049,2.15,rx=.195)
    box('bronze',side*4.815,3.626,5.386,4.52,.05,.052)
for i in range(4):
    box('honey',4.38,.486,4.215+i*.123,2.25,.075,.117,.013)
for x in (3.52,5.24):
    for z in (4.21,4.58):
        box('iron',x,.216,z,.064,.48,.079,.007)
    box('iron',x,.704,4.204,.068,.62,.055,rx=.14)
for i in range(3):
    box('oak',4.38,.665+.148*i,4.16-i*.02,2.22,.132,.068,.01,rx=.14)
plant(-4.99,.01,4.38,1.46)
plant(-4.26,.01,4.59,1.01)

bucket='03 • Standing seam roof and collar ties'
kind='roof'
# Ridge across the storefront. The standing seams run down to the gutters.
angle=math.atan2(2.42,5.78)
for side in (-1,1):
    part('truss','cedar',side*7.013,4.145,-1.5,10.06,2.14,.19,ry=side*math.pi/2)
    for i in range(-16,17):
        h=2.14-abs(i)*.128
        box('pine',side*7.14,4.17+h/2,-1.5+i*.303,.084,h,.286,.003,shade=rng.uniform(.72,1.08))
    z=-1.5+side*2.89
    box('slate',0,5.356,z,15.31,.176,6.293,.012,rx=side*angle)
    box('cedar',0,5.215,z,15.21,.152,6.286,.012,rx=side*angle)
    for j in range(37):
        x=-7.55+j*.4194
        box('iron',x,5.472,z,.047,.064,6.32,.007,rx=side*angle)
        box('ash',x,5.511,z,.016,.009,6.31,rx=side*angle,shade=.52)
    for x in (-7.61,7.61):
        box('bark',x,5.306,z,.183,.309,6.42,.012,rx=side*angle)
        box('honey',x+math.copysign(.101,x),5.314,z,.041,.117,6.39,.008,rx=side*angle)
    box('edge',0,4.079,-1.5+side*5.77,15.34,.213,.176,.012)
    box('iron',0,4.176,-1.5+side*5.855,15.32,.10,.138,.018)
    # Cross gable over the entrance.
    box('slate',side*1.814,5.05,3.765,4.31,.157,4.253,.01,rz=-side*.551)
    for yoff,z in [(-.12,5.787),(.047,5.92)]:
        box('oak' if yoff<0 else 'edge',side*1.814,5.05+yoff,z,4.374,.204,.188,.014,rz=-side*.551)
    for i in range(12):
        box('iron',side*1.814,5.17,1.768+i*.369,4.3,.052,.043,rz=-side*.551)
    beam('oak',(0,4.78,5.733),(side*1.445,5.202,5.733),.135,.19)
    box('oak',side*2.59,4.07,5.03,.22,1.28,.23,.015)
    beam('edge',(side*2.61,3.72,5.05),(side*2.61,4.06,3.54),.174,.21)
    box('oak',side*2.59,4.05,5.68,.176,1.14,.187,.016)
    box('bronze',side*2.59,4.426,5.704,.224,.182,.205,.01)
    cyl('brass',side*2.59,4.426,5.82,.051,.035,n=10,rx=math.pi/2)
part('truss','bark',0,3.666,5.452,7.245,2.378,.162)
for i in range(-14,15):
    h=2.32-abs(i)*.156
    box('bark',i*.245,3.69+h/2,5.55,.24,h,.064,shade=rng.uniform(.56,.91))
box('honey',0,5.365,5.766,.176,1.42,.182,.014)
box('oak',0,4.785,5.748,4.18,.169,.238,.012)
box('bronze',0,4.788,5.877,.224,.204,.04,.008)
box('iron',0,6.586,-1.5,15.375,.209,.242,.043)
box('iron',0,6.189,3.77,.158,.17,4.347,.023)
for z in (-5.85,-3.05,-.2,2.65):
    peak=6.273-abs(z+1.5)*.417
    box('cedar',0,4.056,z,14.09,.22,.205,.012)
    box('oak',0,(peak+4.056)/2,z,.174,peak-4.056,.184,.01)
    for side in (-1,1):
        beam('oak',(0,peak,z),(side*6.92,4.036,z),.181,.218)
        beam('oak',(0,4.056,z),(side*3.09,(peak+4.056)*.5,z),.162,.166)
        beam('oak',(side*6.84,3.075,z),(side*5.26,4.112,z),.163,.169)
        box('bronze',side*2.99,4.06,z,.217,.254,.235,.011)
        box('iron',side*6.71,3.83,z,.163,.416,.217,.015)
for x,z in [(-2.16,1.49),(2.16,1.49),(-2.16,-2.62),(2.16,-2.62)]:
    cyl('iron',x,4.31,z,.028,2.38,n=8)
    cyl('bronze',x,3.305,z,.139,.15)
    cyl('iron',x,3.173,z,.614,.18,.28,20)
    cyl('gold',x,3.08,z,.625,.034,n=20)
    cyl('bulb',x,3.056,z,.54,.016,n=20)
    cyl('bulb',x,3.018,z,.098,.083,1.25)
kind='shell'
bucket='04 • Enamel fascia and pine crest'
def plaque(x,y,z,w,h):
    box('bark',x,y,z,w+.14,h+.142,.161,.042)
    box('gold',x,y,z+.064,w+.055,h+.061,.105,.034)
    box('dark',x,y,z+.115,w,h,.067,.022)
    for t in (-1,1):
        for v in (-1,1):
            cyl('brass',x+t*(w/2-.094),y+v*(h/2-.103),z+.155,.038,.023,n=8,rx=math.pi/2)
    lettering('ЛЕСНОЙ АРСЕНАЛ',x,y,z+.15,w*.076)
    for radius,material,dz in ((h*.94,'gold',-.08),(h*.865,'dark',-.038)):
        cyl(material,x,y+h*.62,z+dz,radius,.105,n=36,rx=math.pi/2)
    for j in range(3):
        part('truss','brass',x,y+h*(.645+j*.096),z+.045,h*(.42-j*.076),h*.166,.027)
    box('gold',x,y+.603*h,z+.03,.043,h*.147,.026)
plaque(0,3.82,5.822,5.204,.88)
plaque(0,3.46,-6.058,4.05,.674)
# Moving leaves are exported about their own hinge. The glass panes move with them.
bucket='05 • Hinged entry'
for side in [-1,1]:
    kind='left' if side<0 else 'right'
    x=side*.775
    for dx in (-.685,.685):
        box('pine',x+dx,1.574,front,.167,3.137,.151,.012)
    for y,h in ((.508,1.016),(3.044,.182)):
        box('pine',x,y,front,1.241,h,.161,.009)
    for v in (-1,1):
        box('sage',x,.55,front+v*.083,1.046,.667,.038,.015)
        for y in (.22,.88):
            box('bronze',x,y,front+v*.105,1.06,.027,.02)
        box('gold',side*.095,1.251,front+v*.098,.078,.304,.036,.012)
        box('brass',side*.142,1.283,front+v*.147,.16,.041,.045,.009)
    for j in range(3):
        box('pine',x,1.493+j*.487,front,1.26,.058,.099,.009)
    box('pine',x,1.98,front,.049,1.99,.097,.007)
    for y in (.351,2.74):
        cyl('gold',side*1.52,y,front,.081,.235,n=10)
    kind='preview'
    box('glass',x,1.968,front,1.246,1.946,.018)

# Retail bays. Markers in the blend are the single source of positions and facing.
kind='joinery'
bucket='06 • Display bays'
slots=[]
def slot(key,x,y,z,yaw,w,h,d,px,py,pz,pw,ph):
    marker=bpy.data.objects.new(key,None)
    marker.empty_display_type='CUBE'
    marker.empty_display_size=.5
    marker.matrix_world=matrix(x,y,z,ry=yaw)@Matrix.Diagonal((w,d,h,1))
    marker['catalog']=key
    group('Product anchors').objects.link(marker)
    slots.append([key,x,y,z,round(yaw,7),w,h,d,px,py,pz,pw,ph])

# Six illuminated full size bays. Facing inward on the west wall.
for side,count,step in [(-1,6,1.56),(1,9,1.04)]:
    for j in range(count):
        z=-1.5+(j-(count-1)/2)*step
        box('pine',side*6.466,.445,z,.761,.877,step-.012,.012)
        box('sage',side*6.071,.443,z,.059,.625,step-.136,.015)
        box('pine',side*6.033,.445,z,.042,.515,step-.233,.01)
        box('bronze',side*6.005,.695,z,.047,.034,step*.207,.006)
        box('edge',side*6.425,.885,z,.887,.086,step-.008,.016)
        box('brass',side*5.979,.866,z,.032,.029,step-.014)
        box('dark',side*6.441,2.655,z,.946,.225,step-.006,.015)
        box('gold',side*5.964,2.572,z,.035,.038,step-.009)
        box('bulb',side*6.364,2.531,z,.102,.069,step-.165,.012)
        box('linen',side*6.807,1.718,z,.07,1.621,step-.035,.008)
        if side<0:
            box('bark',-6.355,1.043,z,.515,.242,1.196,.024)
            for dz in (-.28,.28):
                cyl('bronze',-6.447,1.496,z+dz,.029,.68,n=8)
                box('brass',-6.37,1.827,z+dz,.173,.035,.038,.007)
            item=['bazooka','sniper','rifle','shotgun','smg','crossbow'][j]
            slot('weapon:'+item,-6.33,1.72,z,math.pi/2,1.365,1.02,.593,-6.074,1.035,z,1.112,.249)
        else:
            item=['mine','trap','bazooka','crossbow','sniper','rifle','shotgun','smg','pistol'][j]
            box('edge',6.369,1.31,z,.72,.776,.988,.025)
            box('pine',6.025,1.142,z,.106,.362,.958,.012)
            box('felt',6.333,1.704,z,.644,.058,.987,.01)
            slot('ammo:'+item,6.339,1.932,z,-math.pi/2,.765,.397,.482,5.964,1.353,z,.914,.286)
    for i in range(count+1):
        z=-6.18+i*step
        box('pine',side*6.464,1.733,z,.816,1.658,.055,.006)
        box('gold',side*6.043,1.753,z,.046,1.65,.029,.005)
    for y in (.099,2.875):
        box('cedar',side*6.414,y,-1.5,.989,.132,9.532,.012)
    for i in range(9):
        z=-5.66+i*1.04
        box('sage',side*6.753,3.393,z,.103,.881,1.019,.009)
        for v in (-1,1):
            box('oak',side*6.633,3.40,z+v*.467,.126,.994,.045)
for side in (-1,1):
    for y in (3.005,3.868):
        box('honey',side*6.67,y,-1.5,.235,.088,9.57,.013)
# Island cabinets with brass rails, deep green felt and labels facing the aisle.
bucket='07 • Field tables'
for x,z,depth in [(-3.13,-1.041,2.769),(3.13,-.485,1.43)]:
    for y,width,height,m in ((.083,1.2,.166,'bark'),(.479,1.098,.787,'pine'),(.823,1.17,.029,'gold'),(.923,1.284,.154,'oak'),(1.002,1.17,.035,'felt')):
        box(m,x,y,z,width,height,depth-(1.29-width),.015)
    for s in (-1,1):
        for dz in (-1,1):
            box('edge',x+s*.526,.481,z+dz*(depth*.5-.101),.103,.81,.106,.014)
            box('bronze',x+s*.526,.784,z+dz*(depth*.5-.101),.122,.094,.12,.011)
        box('gold',x+s*.603,1.007,z,.038,.031,depth-.08,.007)
        box('gold',x,1.007,z+s*(depth*.5-.048),1.195,.03,.046,.006)
    for dz in ((-.664,.664) if x<0 else (0,)):
        name=('weapon:trap' if dz<0 else 'weapon:mine') if x<0 else 'health:medkit'
        side=1 if x>0 else -1
        box('bark',x-side*.564,1.13,z+dz,.119,.34,.956,.011)
        slot(name,x+side*.076,1.287,z+dz,-side*math.pi/2,1.132,.644,.866,x-side*.632,1.18,z+dz,.931,.206)

bucket='08 • Counter and wall map'
kind='joinery'
for y,w,h,d,m in [(.082,5.46,.163,.931,'edge'),(.491,5.341,.856,.818,'pine'),(.943,5.586,.154,1.012,'oak'),(.873,5.554,.027,.979,'gold')]:
    box(m,0,y,-4.78,w,h,d,.016)
for i in range(-2,3):
    x=i*1.05
    box('bronze',x,.481,-4.37,.982,.608,.052,.006)
    box('sage',x,.481,-4.335,.94,.561,.044,.01)
    box('pine',x,.481,-4.304,.863,.478,.049,.008)
for x in (-1.84,1.84):
    cyl('bronze',x,1.087,-4.855,.29,.12,.43,18)
    cyl('brass',x,1.289,-4.855,.054,.4)
    cyl('bulb',x,1.472,-4.855,.425,.044,1,16)
    cyl('pine',x,1.564,-4.855,.469,.155,.48,18)
    cyl('brass',x,1.48,-4.855,.48,.026,1,18)
box('canvas',-.938,1.044,-4.577,.632,.047,.414,.008)
box('wine',-.938,1.077,-4.577,.661,.023,.426,.006)
box('gold',-1.159,1.095,-4.577,.034,.022,.394)
box('black',1.148,1.14,-4.819,.558,.239,.446,.016)
box('bronze',1.148,1.169,-4.581,.47,.045,.045,.007)
box('iron',1.148,1.369,-4.865,.432,.269,.126,.015,rx=-.17)
box('amber',1.148,1.388,-4.795,.318,.101,.023,rx=-.17)
box('gold',0,1.869,-6.29,4.323,2.273,.094,.03)
box('canvas',0,1.869,-6.215,4.196,2.161,.067,.002)
for side in [-1,1]:
    x=side*3.32
    box('dark',x,1.54,-6.206,1.896,3.027,.179)
    for dx in [-.943,0,.943]:
        box('bark',x+dx,1.524,-6.06,.104,3.03,.572,.016)
    for y in (.16,.858,1.567,2.29,3.012):
        box('oak',x,y,-6.036,2.02,.096,.599,.01)
        box('bronze',x,y-.031,-5.725,1.996,.023,.014)
    kind='details'
    for i,y in enumerate((.21,.909,1.618,2.341)):
        for t in [-1,1]:
            q=x+t*.47
            if (i+t+side)%3==0:
                plant(q,y,-6.015,.73)
            elif (i+t*side)%2:
                for k in range(7):
                    f=q-.32+.106*k
                    h=rng.uniform(.31,.53)
                    box(rng.choice(['bark','wine','sage','edge','cloth']),f,y+h/2,-5.952,.094,h,.324,.012)
                    box('gold',f,y+h*.8,-5.782,.085,.019,.016)
            else:
                for k in range(2):
                    box('cloth' if k else 'cedar',q,y+.115+.23*k,-6.008,.754,.218,.348,.016)
                    box('brass',q,y+.115+.23*k,-5.823,.14,.065,.038,.007)
    plant(side*3.92,3.06,-5.99,.98)
    kind='joinery'

# Raised supply cases with recessed label fields. Export a separate assembly per item.
bucket='09 • Stock samples'
for j,(key,x,y,z,yaw,w,h,d,*_) in enumerate(slots):
    if not key.startswith(('ammo:','health:')):
        continue
    kind=key
    med=key.startswith('health:')
    main='wine' if med else ['cloth','oxide','iron','sage','bark','saffron','wine','bottle','cloth'][j-6]
    w,h,d=(.854,.58,.452) if med else (.756,.412,.482)
    box(main,0,h*.484,0,w,h*.948,d,.039)
    box('oxide' if med else 'bronze',0,h*.87,0,w+.011,.047,d+.009,.012)
    box('wine' if med else main,0,h*.954,0,w+.008,h*.165,d+.004,.013)
    box('black',0,h*1.17,0,.291,.041,.068,.015)
    for side in (-1,1):
        box('iron',side*.128,h*1.103,0,.036,h*.174,.064,.006)
        for v in (-1,1):
            box('bark' if med else 'dark',side*w*.368,h*.478,v*d*.497,.067,h*.926,.035,.008)
            box('bronze',side*w*.368,h*.831,v*d*.539,.066,.094,.026,.008)
            box('brass',side*w*.368,h*.84,v*d*.555,.039,.037,.021,.005)
            if med:
                box('linen',0,.301,v*.23,.231,.076,.018,.006)
                box('linen',0,.301,v*.23,.076,.231,.02,.006)
    # Store local transforms for the export; the source scene shows the real in-store positions.
    for o,mat,batch,_ in reversed(pieces):
        if batch!=kind:
            break
        o['local']=[v for row in o.matrix_world for v in row]
        o.matrix_world=matrix(x,1.02 if med else 1.733,z,ry=yaw)@o.matrix_world

# A woven entry runner below the open door leaves.
kind='joinery'
bucket='10 • Woven runner and brass inlay'
box('dark',0,.003,1.975,2.536,.005,2.214)
box('cloth',0,.006,1.975,2.438,.002,2.118)
box('dark',0,.008,1.975,2.312,.002,1.996)
for s in [-1,1]:
    box('canvas',s*1.107,.010,1.975,.013,.003,1.913)
    box('canvas',0,.010,1.975+s*.949,2.23,.003,.014)
    for k in range(-5,6):
        box('bark',k*.184,.010,1.975+s*.782,.105,.003,.105,ry=math.pi/4)
        box('honey',k*.184,.012,1.975+s*.782,.052,.003,.052,ry=math.pi/4)
    for k in range(-3,4):
        box('honey',s*.985,.012,k*.184+1.975,.065,.003,.065,ry=math.pi/4)
for a in (-1,1):
    for b in (-1,1):
        for size in (.43,.57):
            box('ash',a*size/2,.014,1.975+b*size/2,size*1.414,.003,.027,ry=a*b*math.pi/4)
box('ash',0,.014,1.975,.326,.003,.326,ry=math.pi/4)
box('cloth',0,.018,1.975,.201,.003,.201,ry=math.pi/4)
# Front border and low plants at the four pillars. Keep the entrance open.
kind='details'
bucket='11 • Front garden'
for side in [-1,1]:
    for x in (2.68,3.54,5.47,6.42,7.02):
        z=5.56+rng.random()*.25
        for i in range(9):
            a=2.4*i
            r=.08+.27*rng.random()
            part('pod',rng.choice(('rock','rock3','grout')),side*x+math.cos(a)*r,.014,z+math.sin(a)*r,.18+r*.4,.057+r*.28,.246,ry=a)
        for i in range(26):
            a=i*2.39
            r=(.04+.012*i)*rng.uniform(.8,1.4)
            part('pod',rng.choice(('moss','leaf','sage')),side*x+math.sin(a)*r,.14+(.36-r)*.18,z+math.cos(a)*r,.105,.34+r*.85,.058,rx=.34+i*.052,ry=a,shade=rng.uniform(.68,1.10))
    for k in range(2):
        x=side*(4.31-k*.21)
        for i in range(9):
            part('pod','moss' if i%2 else 'leaf',x+side*.063*math.sin(1.7*i),3.1-i*.069,-5.684,.125,.203,.074,rz=math.sin(i)*.78)
    for i in range(2):
        x=side*(2.63+i*3.49)
        box('bronze',x,3.513,5.15,.305,.066,.042,.008)
        for dx in [-.081,.081]:
            cyl('gold',x+dx,3.516,5.18,.026,.027,n=8,rx=math.pi/2)
# Keep the visual sample layer separate from all geometry exported to the game.
# If a source file exists, preserve its editable presentation collection.
sample=Path(sys.argv[sys.argv.index('--preview-library')+1]) if '--preview-library' in sys.argv else blend
if sample.is_file():
    # The current file cannot be both an active Blender library and a save
    # destination. Read the self-contained preview from a private copy.
    with tempfile.TemporaryDirectory(prefix='preview-',dir=blend.parent) as temp:
        library=Path(temp)/'preview.blend'
        shutil.copyfile(sample,library)
        with bpy.data.libraries.load(str(library),link=False) as (available,objects):
            objects.collections=[n for n in available.collections if n=='In-game preview']
    for collection in objects.collections:
        if collection:
            scene.collection.children.link(collection)
            scene['preview_objects']=len(collection.objects)

def add_camera(name,p,t,lens):
    data=bpy.data.cameras.new(name)
    cam=bpy.data.objects.new(name,data)
    group('Cameras and lighting').objects.link(cam)
    cam.location=pos(p)
    cam.rotation_euler=(pos(t)-cam.location).to_track_quat('-Z','Y').to_euler()
    data.lens=lens
    return cam
scene.camera=add_camera('Arrival',(2.7,2.63,20),(0,2.77,1.2),33)
add_camera('Sales floor',(.26,1.73,3.161),(-.95,1.74,-4.75),16)
for i,(x,y,z,watts,size) in enumerate([(3,10,9,2870,8),(-4,3.6,-1.7,389,3),(4,3.6,-1.7,380,3),(0,3.4,-3.3,247,2),(0,3.51,4.81,91,2)]):
    light=bpy.data.lights.new('Softbox','AREA')
    light.energy=watts
    light.size=size
    light.color=(1,.79,.53) if i else (1,.94,.83)
    obj=bpy.data.objects.new('Canopy light',light)
    group('Cameras and lighting').objects.link(obj)
    obj.location=pos((x,y,z))
    if not i:obj.rotation_euler=(-obj.location).to_track_quat('-Z','Y').to_euler()
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            v=area.spaces.active
            v.shading.color_type='MATERIAL'
            v.shading.show_cavity=True
            v.overlay.show_overlays=False
            v.region_3d.view_perspective='CAMERA'

# Capture the actual local meshes once. Store normals, orientation, bevels and colour per instance.
def xyz(v):return (v.x,v.z,-v.y)
def packed(raw):return base64.b64encode(raw).decode('ascii')
def pack(me):
    me.calc_loop_triangles()
    ids,buf,ix={},bytearray(),bytearray()
    for tri in me.loop_triangles:
        for i in tri.vertices:
            p=xyz(me.vertices[i].co)
            record=struct.pack('<3h3b',*[round(q*2000) for q in p],*[round(v*127) for v in xyz(tri.normal)])
            if record not in ids:
                ids[record]=len(ids)
                buf.extend(record)
            ix.extend(struct.pack('<H',ids[record]))
    return [packed(buf),packed(ix)]
lib={}
names=list(swatches)
batches={}
for o,mat,batch,shade in pieces:
    if o.data not in lib:
        lib[o.data]=len(lib)
    M=o.matrix_world.copy()
    if 'local' in o:
        flat=o['local']
        M=Matrix([flat[i:i+4] for i in range(0,16,4)])
    x,y,z=xyz(M.translation)
    if batch in ('left','right'):
        x+=1.55 if batch=='left' else -1.55
        z-=front
    q=M.to_quaternion()
    a=[lib[o.data],names.index(mat),x,y,z,*xyz(q),q.w,shade]
    batches.setdefault(batch,[]).append([round(v,5) for v in a])
data=dict(materials=swatches,layout=dict(front=front,back=back,half=half,eaves=high,x=0,z=-25),
          slots=slots,meshes=[pack(me) for me in lib],parts=batches)
assert len(slots)==len(set(s[0] for s in slots))==18
assert len(pieces)>900 and len(lib)>90
# Both opening transforms are presentation only. The game animates each
# exported leaf relative to its hinge, starting at these same angles.
for leaf in group('05 • Hinged entry').objects:
    side=-1 if leaf.location.x<0 else 1
    hinge=Matrix.Translation(pos((side*1.55,0,front)))
    leaf.matrix_world=hinge @ Matrix.Rotation(-side*math.pi/2,4,'Z') @ hinge.inverted() @ leaf.matrix_world
scene['catalog_count']=len(slots)
scene['game_mesh_count']=len(pieces)
scene.render.engine='BLENDER_EEVEE_NEXT' if bpy.app.version<(5,0,0) else 'CYCLES'
if scene.render.engine=='CYCLES':
    scene.cycles.samples=32
scene.render.film_transparent=False
bpy.context.preferences.filepaths.save_version=0
bpy.context.view_layer.update()
bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True)
output.write_text('// Generated from art-source/arsenal.blend by scripts/build-arsenal.py\nForestHunter.assets.arsenal='+json.dumps(data,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf8')
print('PREVIEW',scene.get('preview_objects',0))
print('ARSENAL',len(pieces),'pieces',len(lib),'meshes',len(slots),'anchors',output.stat().st_size,'bytes',flush=True)
