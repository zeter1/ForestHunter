"""Blender -b --factory-startup --python scripts/build-taiga.py
Decorative Forest Hunter slot 5. All coordinates are stylized game art.
Generate the editable scene and the small indexed buffers used by rangerArt.
"""
import base64
import json
import math
import struct
from pathlib import Path
import bpy

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
parts = {}
for key in ('Body', 'Curve', 'World', 'Left', 'Right', 'Thumb', 'Press'):
    group = bpy.data.collections.new(key)
    bpy.context.scene.collection.children.link(group)
    parts[key] = group
materials = {}
for key, rgb in dict(walnut='883f21', leather='42261a', thread='bc9155', leaf='eab366',
                     iron='1a2025', satin='353d45', lip='6b6d6a', black='0d1012',
                     glass='153240', glove='383a2a', suede='272823', welt='1d2118', tack='80715a').items():
    mat = bpy.data.materials.new(name=key)
    mat.diffuse_color = [(int(rgb[i:i+2],16)/255)**2.2 for i in (0,2,4)] + [1]
    mat.metallic = .56 if key in ('iron','satin','lip','leaf') else 0
    mat.roughness = .18 if key=='glass' else .52
    materials[key] = mat

def signed(v, power):
    return math.copysign(abs(v)**power, v)

def form(name, paint, stations, power=.58, n=16, vertical=False, moving=False, flutes=0):
    """Loft elliptical sections (depth, height, radii, lateral offset)."""
    if lite:
        n = 8
    verts, uvs, faces = [], [], []
    for i, (z,y,w,h,*dx) in enumerate(stations):
        for j in range(n):
            t = math.tau*j/n
            k = 1 - (flutes if j%2 else 0)
            a = signed(math.cos(t),power)*k
            b = signed(math.sin(t),power)*k
            x = (dx[0] if dx else 0)+w*a
            v = y+h*b
            verts.append((x,-v,-z) if vertical else (x,-z,v))
            uvs.append((.5+.39*b+.09*a,(z-stations[0][0])/(stations[-1][0]-stations[0][0])))
            if i:
                u, r = i*n+j, i*n+(j+1)%n
                faces.append((u-n,r-n,r,u))
    for section, step in [(0,-1),(len(stations)-1,1)]:
        k = len(verts)
        verts.extend(verts[section*n:section*n+n])
        uvs.extend(uvs[section*n:section*n+n])
        faces.append(tuple(range(k,k+n))[::step])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    uv = mesh.uv_layers.new()
    for loop in mesh.loops:
        uv.data[loop.index].uv = uvs[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name,mesh)
    obj.data.materials.append(materials[paint])
    parts['World' if lite else 'Curve' if moving else 'Body'].objects.link(obj)

def bar(name, paint, a, b, y, w, h, x=0, p=.45, n=8, **opts):
    if not lite and (min(w,h)<.006 or b-a<.007):
        form(name,paint,[(a,y,w,h,x),(b,y,w,h,x)],p,min(n,18),**opts)
        return
    f = min(.003,(b-a)*.16,min(w,h)*.35)
    form(name,paint,[(a,y,w*.9,h*.9,x),(a+f,y,w,h,x),
                     (b-f,y,w,h,x),(b,y,w*.9,h*.9,x)],p,n,**opts)

def ring(name, paint, a, b, r, **opts):
    bar(name,paint,a,b,.177,r,r,p=1,n=20,**opts)

for lite in (False,True):
    form('Taper','iron',[(z,0,r,r) for z,r in
         [(-.98,.016),(-.971,.021),(-.937,.021),(-.928,.014),(-.52,.019)]],1)
    bar('Cap','iron',-.594,-.537,.006,.046,.048,p=.74)
    form('Carved fore','walnut',[(-.56,.002,.042,.044),(-.53,.003,.052,.054),
         (-.465,.003,.055,.057),(-.35,.002,.057,.058),(-.248,0,.056,.055),
         (-.193,.002,.055,.056),(-.149,.005,.051,.056)],.76)
    bar('Ferrule','iron',-.212,-.151,.007,.058,.063,p=.61)
    bar('Planes','iron',-.178,.23,-.002,.056,.058,p=.24,n=16)
    form('Crest','satin',[(-.153,.045,.045,.03),(-.112,.046,.054,.039),
         (.191,.046,.054,.039),(.232,.044,.051,.035),(.251,.038,.045,.029)],.67)
    bar('Shadow','black',.216,.256,.003,.053,.058)
    form('Walnut neck','walnut',[(.024,.176,.038,.048),(.069,.177,.034,.04),
          (.125,.185,.032,.038),(.178,.198,.039,.043),(.208,.21,.038,.045)],.7,vertical=True)
    form('Arched walnut','walnut',[(.221,.008,.043,.051),(.26,.017,.05,.058),
         (.295,.031,.048,.045),(.352,.042,.044,.037),(.462,.037,.045,.036),
         (.536,.009,.05,.046),(.584,-.025,.052,.056),(.632,-.053,.055,.096),
         (.661,-.055,.056,.117)],.65)
    form('Lower arc','walnut',[(.188,-.189,.036,.03),(.222,-.203,.036,.023),
         (.289,-.208,.029,.021),(.39,-.201,.029,.019),(.513,-.177,.033,.021),
         (.602,-.151,.045,.033),(.65,-.121,.051,.041)],.72)
    bar('Pad','black',.636,.692,-.058,.061,.126,p=.51,n=16)
    form('Leather bolster','leather',[(.288,.072,.045,.018),(.302,.077,.055,.026),
         (.324,.078,.059,.029),(.428,.076,.059,.029),(.487,.068,.058,.03),
         (.507,.057,.056,.029),(.519,.049,.048,.024),(.523,.045,.042,.016)],.54)
    form('Curved insert','iron',[(.042,-.052,.036,.072),(.089,-.052,.036,.072),
         (.166,-.063,.036,.071),(.218,-.079,.035,.07)],.32,vertical=True,moving=True)
    bar('Foot','black',.209,.229,-.08,.04,.074,vertical=True,moving=True)
    bar('Saddle','iron',-.124,.062,.098,.039,.026)
    form('Glazed silhouette','iron',[(z,.177,r,r) for z,r in
         [(-.319,.058),(-.306,.061),(-.229,.06),(-.16,.037),(.031,.038),
          (.079,.056),(.142,.058),(.159,.06),(.17,.059)]],1,32)
    form('Soft rubber','black',[(z,.177,r,r) for z,r in
         [(.139,.061),(.156,.065),(.177,.065),(.18,.064),(.181,.059)]],1,80)
    form('Rim','satin',[(.181,.177,.058,.058),(.1816,.177,.057,.057)],1,72)
    form('Inner lip','black',[(.1817,.177,.056,.056),(.182,.177,.056,.056)],1,72)
    form('Blue coating','glass',[(.1821,.177,.053,.053),(.183,.177,.053,.053)],1,96)
    bar('Knob','iron',-.255,-.205,-.054,.031,.031,p=1,n=20,vertical=True)
    if lite:
        continue
    for side in (-1,1):
        for i in range(5):
            z=-.483+.054*i
            bar('Inset','black',z,z+.037,.025,.004,.009,.052*side,.68)
            form('Line','satin',[(d,z-.047+.023*i,.003,.004,.035*side)
                 for d,z in [(.07,-.052),(.089,-.052),(.166,-.063),(.207,-.076)]],
                 .78,8,vertical=True,moving=True)
        for z,y in [(-.142,.022),(-.138,-.032),(.028,.014),(.107,.01),(.208,.018)]:
            bar('Rivet','satin',z-.008,z+.008,y,.006,.008,.055*side,.88)
            bar('Point','lip',z-.004,z+.001,y+.004,.001,.001,.061*side)
        bar('Edge','lip',-.143,.216,.043,.0016,.0015,.055*side)
        bar('Bead','black',-.156,.226,.036,.002,.004,.056*side)
        bar('Panel','satin',-.085,.013,-.012,.003,.014,.056*side)
        bar('Inset','black',-.077,.006,-.012,.002,.01,.059*side)
        bar('Seam','black',-.515,-.219,.009,.0015,.0018,.055*side)
    for z in (-.936,-.916,-.58):
        bar('Edge','satin',z,z+.011,0,.023,.023,p=1,n=12)
    bar('Fin','iron',-.943,-.919,.028,.007,.023)
    for z in (-.139,.019):
        ring('Cuff','black',z,z+.03,.045)
        bar('Base','satin',z,z+.03,.115,.033,.032)
        ring('Edging','satin',z+.005,z+.009,.046)
    for z,r in [(-.305,.062),(-.292,.062),(.065,.054),(.133,.061),(.129,.063)]:
        ring('Burnished edge','satin',z,z+.005,r)
    ring('Knurl','black',.082,.127,.062,flutes=.06)
    for i in range(24):
        t = i*math.tau/24
        bar('Grip','satin',.088,.123,.177+.061*math.sin(t),.0025,.0025,.061*math.cos(t),.9,6)
    bar('Dimpled crown','satin',-.265,-.238,-.054,.035,.035,p=1,n=36,vertical=True,flutes=.071)
    bar('Cap line','lip',-.242,-.24,-.054,.035,.035,p=1,n=16,vertical=True)
    for j in range(21):
        z=.31+j*.0095
        yy=.077-.019*max(0,(z-.418)/.094)**1.5
        xx=-.058+.004*((z-.397)/.1)**4
        bar('Thread','thread',z,z+.0057,yy-.012,.0013,.0012,xx,.9,5)
    # A small golden sprig embossed on the side facing the camera.
    for j in range(3):
        for direction in (-1,1):
            z=.464-j*.007
            form('Leaf','leaf',[(z-.011,.078+direction*.011,.0007,.0006,-.0584),
                 (z-.005,.078+direction*.006,.0011,.0039,-.0589),
                 (z,.078,.001,.001,-.059)],.94,6)
    bar('Vein','leaf',.437,.47,.078,.0014,.001,-.059)
    # Rolled end and curved seam around the leather pad.
    for j in range(17):
        t = math.pi*(j+.45)/17
        x = -.048*signed(math.cos(t),.54)
        y = .049+.024*signed(math.sin(t),.54)
        z = .518
        bar('Back stitches','thread',z,z+.002,y,.0014,.0014,x,.9)
    for j in range(17):
        z=.328+j*.009
        y=.077-.019*max(0,(z-.418)/.094)**1.5
        bar('Rolled edge','thread',z,z+.0047,y+.017,.0015,.0011,-.055,.96)
    bar('Side medal','satin',-.079,-.027,.179,.035,.027,-.039,.89,18)
    bar('Edge medal','lip',-.075,-.03,.18,.036,.023,-.041,.94,16)
    for a,b,y in [(.245,.275,-.005),(.26,.282,.008)]:
        bar('Collar','walnut',a,b,y,.007,.036,-.048,.62,12)
    # Slim bevels and a shaded inset stay visible below the lens.
    bar('Spine','iron',.051,.193,.083,.024,.004,p=.58,n=12)
    bar('Inlay','black',.061,.184,.087,.017,.0008)
    for side in (-1,1):
        bar('Lustre','lip',.054,.191,.086,.00085,.0007,.021*side)
        bar('Flank','iron',.022,.186,.079,.002,.003,.031*side)
    for z in (.101,.122,.143,.164):
        bar('Cut','satin',z,z+.005,.088,.016,.001)
    for z in (.19,.212):
        bar('Edge','satin',z,z+.005,.046,.054,.04,p=.67,n=12)

# Posed gloves. Arcs are in the same arbitrary art space as the decorative mesh.
# Cross-sections move along each curve; the thin overlays follow the curved cloth.
from mathutils import Vector
anchors = {'Left':(-92,-71,-278), 'Thumb':(-92,-71,-278),
           'Right':(82,-77,273), 'Press':(0,0,0), 'Body':(0,0,0)}

def arc(part, name, key, path, axis=(0,1,0), sides=12, exponent=.83):
    points = [Vector(s[:3]) for s in path]
    verts, faces, coords = [], [], []
    anchor = Vector(anchors[part])
    for i, point in enumerate(points):
        tangent = (points[min(i+1,len(path)-1)]-points[max(0,i-1)]).normalized()
        across = tangent.cross(Vector(axis)).normalized()
        outward = across.cross(tangent)
        radius = path[i][3]
        other = path[i][4] if len(path[i])>4 else radius
        for j in range(sides):
            angle = math.tau*j/sides
            c, s = signed(math.cos(angle),exponent), signed(math.sin(angle),exponent)
            v = point + outward*radius*c + across*other*s
            x,y,z = (v-anchor)*.001
            verts.append((x,-z,y))
            coords.append((.5+.47*c, i/(len(path)-1)))
            if i:
                a = i*sides+j
                b = i*sides+(j+1)%sides
                faces.append((a-sides,b-sides,b,a))
    faces.extend((tuple(reversed(range(sides))),tuple(range(len(verts)-sides,len(verts)))))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    layer = mesh.uv_layers.new()
    for loop in mesh.loops:
        layer.data[loop.index].uv = coords[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name,mesh)
    obj.data.materials.append(materials[key])
    obj.location = (anchor.x*.001,-anchor.z*.001,anchor.y*.001)
    parts[part].objects.link(obj)

def piping(part, path, axis=(0,1,0)):
    arc(part,'Raised welt','welt',[(*p,1.65) for p in path],axis,6)
    for a,b in zip(path,path[1:]):
        n = max(1,round(math.dist(a,b)/7.5))
        for i in range(n):
            pair = [Vector(a).lerp(Vector(b),(i+d)/n) + Vector((-1.4,.2,.55)) for d in (.1,.68)]
            arc(part,'Waxed thread','tack',[(*v,.72) for v in pair],axis,5)

# The back of the left hand fans out from the cuff. A separate thumb web
# can flex during the animation without moving the bases of the fingers.
arc('Left','Palm','glove',[
    (-96,-141,-245,34,41),(-91,-129,-260,42,49),(-83,-112,-280,51,55),
    (-68,-90,-307,54,63),(-50,-76,-336,53,68),(-29,-73,-355,43,70),
    (-6,-71,-361,21,64),(18,-67,-361,15,57),(29,-66,-360,10,49)],(0,0,1),20)
arc('Left','Outer knuckles','welt',[
    (-91,-115,-261,20,20),(-75,-96,-292,34,36),(-53,-84,-327,30,51),
    (-34,-81,-350,24,57),(-6,-78,-364,14,54),(13,-74,-364,10,43)],(0,0,1))
for i,(z,r,y) in enumerate([(-408,14,13),(-378,15,19),(-348,14,12),(-321,12,-2)]):
    arc('Left','Finger','glove',[
        (-6,-74,z+1,r,r+2),(17,-67,z,r+3,r+2),(34,-59,z-2,r+2,r+1),
        (49,-48,z-6,r,r+1),(61,-30,z-8,r-1,r),(65,-17,z-10,r,r),
        (66,y-9,z-12,r-2,r-1),(63,y,z-15,r-4,r-3),(60,y+4,z-16,3,4)],(0,0,1))
arc('Thumb','Thumb web','glove',[
    (-96,-108,-272,27,34),(-90,-80,-307,36,43),(-84,-54,-334,34,40),
    (-75,-34,-365,28,34),(-71,-14,-393,24,26),(-72,0,-413,19,21),
    (-70,12,-440,18,18),(-65,18,-452,14,15),(-64,18,-460,6,6)],(1,0,0),18)
arc('Thumb','Suede thumb','suede',[
    (-119,-84,-305,7,10),(-119,-68,-326,12,19),(-107,-50,-346,11,23),
    (-96,-29,-370,10,21),(-91,-12,-393,8,17),(-87,-1,-414,6,14),
    (-83,11,-437,6,12),(-75,17,-452,4,6)],(1,0,0))
arc('Left','Leather gusset','suede',[
    (-108,-113,-252,22,25),(-100,-84,-272,25,36),(-85,-64,-293,22,42),
    (-78,-48,-314,19,33),(-72,-43,-342,10,21)],(1,0,0))
piping('Thumb',[(-131,-84,-284),(-130,-68,-306),(-118,-43,-327),(-104,-24,-353),
                 (-98,-9,-380),(-92,1,-404),(-88,11,-431),(-78,17,-449)],(1,0,0))
piping('Left',[(-134,-114,-245),(-130,-89,-253),(-119,-72,-257),(-103,-57,-264),
               (-82,-49,-268),(-62,-54,-274)],(0,0,1))
# Cupped right palm and the inner edge seen through the cut-out.
arc('Right','Palm','glove',[
    (95,-151,313,28,32),(82,-135,292,40,43),(68,-122,267,46,43),
    (57,-116,240,53,35),(54,-114,207,54,24),(49,-112,177,52,22),
    (41,-112,150,45,19),(31,-119,138,33,12)],sides=20)
arc('Right','Thenar','glove',[
    (80,-133,291,36,37),(60,-116,273,42,40),(38,-103,263,44,37),
    (13,-91,254,38,32),(-13,-83,247,32,28),(-35,-85,233,26,25),
    (-48,-97,216,22,21),(-49,-111,194,19,19),(-46,-118,181,9,10)],sides=18)
arc('Right','Thumb reinforcement','suede',[
    (46,-114,300,17,9),(26,-96,290,27,12),(3,-87,279,22,10),
    (-22,-85,269,19,9),(-42,-88,252,17,8),(-63,-98,226,14,8),
    (-63,-111,197,9,6)],sides=12)
piping('Right',[(-65,-121,195),(-68,-113,215),(-61,-108,237),(-46,-104,257),
                (-24,-106,274),(2,-110,285),(25,-118,297),(39,-135,307)])
for i,(y,r) in enumerate([(-114,17),(-144,16),(-171,14)]):
    z = 129+i*7
    arc('Right','Curled finger','glove',[
        (55,y+6,z+52,r,r+4),(43,y+4,z+23,r+2,r+3),(29,y,z+6,r+1,r+1),
        (6,y-2,z,r,r),(-19,y-2,z+2,r,r),(-37,y,z+11,r-1,r+1),
        (-46,y+1,z+27,r,r),(-46,y+6,z+58-i*4,r-1,r),
        (-44,y+10,z+65-i*4,r-3,r-4),(-40,y+13,z+71-i*4,6,7)])
    arc('Right','Finger reinforcement','suede',[
        (-38,y-4,z-1,5,4),(-51,y-3,z+10,r-5,6),(-60,y,z+26,r-4,5),
        (-60,y+5,z+48,r-6,5),(-57,y+8,z+58,4,3)],sides=10)
arc('Press','Flex','glove',[
    (51,-79,170,18,19),(42,-81,143,18,19),(30,-85,122,17,17),
    (12,-87,103,16,16),(-10,-88,89,15,15),(-30,-89,86,14,14),
    (-38,-90,83,10,11),(-44,-89,80,5,6)])
arc('Press','Flex pad','suede',[(14,-85,86,7,4),(-9,-87,75,9,6),
    (-29,-89,73,9,6),(-40,-89,74,7,5)])

# The two visible strokes under the prop silhouette and the animated accent.
arc('Body','Guard','iron',[(0,-49,39,22,10),(0,-66,40,19,8),
    (0,-105,47,18,7),(0,-117,52,18,7),(0,-124,63,18,7),(0,-126,77,18,7),
    (0,-123,114,18,7),(0,-115,130,18,8),(0,-96,143,22,10)],(1,0,0),12,.45)
arc('Body','Guard highlight','satin',[(-17,-62,36,2,2),(-17,-104,43,2,2),
    (-17,-119,51,2,2),(-17,-128,65,2,2),(-17,-129,84,2,2),(-17,-127,108,2,2)],(1,0,0),8)
arc('Press','Trigger accent','lip',[(0,-49,102,10,10),(0,-66,109,9,8),(0,-82,111,9,6),
    (0,-96,107,9,6),(0,-107,97,9,5),(0,-111,87,8,4),(0,-111,82,6,3)],(1,0,0),12,.52)

# Offline short-range ambient occlusion. Bake only within sets that stay
# together so a moving glove leaves no printed shadow on the wood.
from mathutils.bvhtree import BVHTree

def occluders(names):
    points, faces = [], []
    for key in names:
        for obj in parts[key].objects:
            start = len(points)
            points += [v.co+obj.location for v in obj.data.vertices]
            faces += [[start+k for k in f.vertices] for f in obj.data.polygons]
    return BVHTree.FromPolygons(points,faces)

def occlusion(v, origin, tree):
    n = v.normal
    u = n.orthogonal().normalized()
    w = n.cross(u)
    at = v.co+origin+.0006*n
    shade = 0
    for i in range(32):
        t = i*2.39996323
        r = math.sqrt((i+.5)/32)
        d = u*(math.cos(t)*r)+w*(math.sin(t)*r)+n*math.sqrt(1-r*r)
        dist = tree.ray_cast(at,d,.073)[3]
        if dist is not None:
            shade += (1-dist/.073)**1.4
    return round(255*max(.22,1-1.42*shade/32))

trees = {}
for group in [('Body',),('Curve',),('Left','Thumb'),('Right','Press')]:
    tree = occluders(group)
    for name in group:
        trees[name] = tree

def pack(collection):
    buffers, shadows = {}, {}
    tree = trees.get(collection.name)
    for obj in collection.objects:
        mesh = obj.data
        mesh.calc_loop_triangles()
        verts, indices = buffers.setdefault(obj.active_material.name,(bytearray(),bytearray()))
        start = len(verts)//16
        if tree and obj.active_material.name != 'glass':
            shade = shadows.setdefault(obj.active_material.name,bytearray())
            shade.extend(occlusion(v,obj.location,tree) for v in mesh.vertices)
        uv = [None]*len(mesh.vertices)
        for loop in mesh.loops:
            uv[loop.vertex_index] = mesh.uv_layers.active.data[loop.index].uv
        for v in mesh.vertices:
            x,y,z = v.co
            nx,ny,nz = v.normal
            verts.extend(struct.pack('<8h',*(round(k*32000) for k in (x,z,-y,nx,nz,-ny,*uv[v.index]))))
        for tri in mesh.loop_triangles:
            indices.extend(struct.pack('<3H',*(start+i for i in tri.vertices)))
    print(collection.name,sum(len(i)//6 for v,i in buffers.values()),'triangles')
    return {k:[base64.b64encode(b).decode('ascii') for b in list(pair)+([shadows[k]] if k in shadows else [])]
            for k,pair in buffers.items()}

asset = {key:pack(group) for key,group in parts.items()}
parts['World'].hide_viewport = parts['World'].hide_render = True
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art-source/taiga.blend'),compress=True)
(root/'src/assets/taiga.js').write_text('// Generated by scripts/build-taiga.py\nForestHunter.assets.taiga='+
    json.dumps(asset,separators=(',',':'))+';\n',encoding='utf8')
