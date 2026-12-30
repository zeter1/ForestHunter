"""Blender 5.2: blender -b --factory-startup --python-exit-code 1 -P scripts/build-guard.py

Build the articulated forest warden in metres. Only writes the packed game mesh.
Coordinates in the tables below are right, height, forward. Pose and weapons
are supplied by guard-visual.js. Pass -- --replace to refresh an existing export.
"""
import base64
import json
import math
from pathlib import Path
import struct
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

target = Path(__file__).resolve().parents[1] / "src/assets/guard-mesh.js"
parts = {}
part = "body"
cloth = "989c76"
web = "74694c"
hem = "9a885f"
nylon = "494833"
black = "242622"
rubber = "33352e"
edge = "575846"
gold = "f1b338"
mask = "34382c"


def loft(color, rings, sides=14, power=.86, fold=0):
    """Sections are (height, half width, half depth, depth offset[, x])."""
    points, faces, uv = [], [], []
    for j, (h, w, d, z, *offset) in enumerate(rings):
        for i in range(sides):
            a = math.tau*i/sides+math.pi
            s, c = math.sin(a), math.cos(a)
            ripple = fold*math.sin(3*a+j*2.7)*math.sin(j*1.9)
            x = (offset[0] if offset else 0)+w*math.copysign(abs(s)**power, s)*(1+ripple)
            depth = z+d*math.copysign(abs(c)**power, c)*(1+ripple)
            points.append((x, -depth, h+ripple*.046))
            uv.append((i/sides, h))
            if j:
                k = j*sides+i
                l = j*sides+(i+1)%sides
                faces.append((k-sides, l-sides, l, k))
    faces.extend([tuple(range(sides)), tuple(range(len(points)-sides, len(points)))])
    mesh = bpy.data.meshes.new(part)
    mesh.from_pydata(points, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    mesh.calc_loop_triangles()
    obj = bpy.data.objects.new(part, mesh)
    bpy.context.scene.collection.objects.link(obj)
    vertices, triangles = parts.setdefault(part, (bytearray(), bytearray()))
    # Mirror the weave around the sides to preserve its scale at the front.
    tile = (0 if color == cloth else 1 if color in (web,hem,"742530") else
            2 if color in (mask,"454838") else 3 if color == nylon else 4)
    gains = (1.07, .81 if color==web else 1.06, .94, .88, 1)
    lo, hi = rings[0][0], rings[-1][0]
    width = max(r[1] for r in rings)
    span = min(.455, (hi-lo)*(1.13 if tile==0 else 2.8))
    uspan = min(.46,width*(3.52 if tile==0 else 8.1))
    base = len(vertices)//16
    rgb = bytes.fromhex(color)
    for v in mesh.vertices:
        x, y, h = v.co
        a, b, c = v.normal
        u, t = uv[v.index]
        shade = .95+.065*c+.033*math.cos(h*56+u*7)
        if tile!=4:
            front = .5-abs((u+.25)%1-.5)*2
            u = .25+(tile%2)*.5+front*uspan
            t = .75-(tile//2)*.5+((t-lo)/(hi-lo)-.5)*span
            tint = [min(255,round(244*gains[tile]*shade))]*3
            if color == "742530":
                tint = [min(255,round(value*shade)) for value in (243,80,103)]
        else:
            u=t=0
            tint = [max(0, min(255, round(k*shade))) for k in rgb]
        vertices.extend(struct.pack('<hhhbbbBBBHH', *(round(k*10000) for k in (x,h,-y)),
                                    *(round(k*127) for k in (a,c,-b)), *tint,
                                    round(u*65535),round(t*65535)))
    for tri in mesh.loop_triangles:
        triangles.extend(struct.pack('<HHH', *(base+i for i in tri.vertices)))


def pad(color, x, h, z, w, height, d, bevel=.12, sides=8):
    a, b = h-height/2, h+height/2
    r = min(height*.24, min(w,d)*bevel)
    loft(color, [(a,w*.4,d*.4,z,x),(a+r,w/2,d/2,z,x),
                 (b-r,w/2,d/2,z,x),(b,w*.4,d*.4,z,x)],sides,.36)


def bulb(color, x, h, z, w, y, d, n=12):
    loft(color, [(h+y*math.sin(a),w*math.cos(a),d*math.cos(a),z,x)
                 for a in (-1.49,-.91,-.44,0,.49,.93,1.49)], n, 1)


def pouch(x,h,z,w,height,depth,side=1):
    pad(nylon,x,h,z,w,height,depth)
    pad(web,x,h+.008,z+side*.013,w*.93,height*.93,depth)
    pad(hem,x,h+height*.27,z+side*depth*.55,w,.045,.02)
    pad(nylon,x,h+.005,z+side*(depth*.5+.027),w*.27,height*.67,.012)
    pad(edge,x,h-.013,z+side*(depth*.5+.037),.026,.018,.012)


# Weighted stance: the front foot points downrange. Cargo trousers bunch at
# the gaiters. The knee, boot toe and thigh all follow the same bent leg.
for side in (-1,1):
    x = .163*side
    z = side*.125
    for h,w,d in ((.019,.15,.315),(.044,.144,.302)):
        pad(black if h<.03 else rubber,x,h,z+.043,w,.038,d,.16,12)
    loft("483e31",[(.045,.074,.149,z+.046,x),(.077,.076,.147,z+.046,x),
                  (.111,.073,.131,z+.023,x),(.148,.069,.086,z-.012,x),
                  (.206,.077,.081,z-.012,x),(.23,.075,.082,z-.012,x)],12,.67)
    pad(rubber,x,.098,z+.125,.142,.051,.141,.32,12)
    for j in range(4):
        pad(black,x,.122+.022*j,z+.106-.011*j,.113,.012,.022)
    knee = .121+side*.082
    loft(cloth,[(.19,.073,.08,z,x),(.218,.091,.091,z,x),(.25,.082,.08,z,x),
                (.29,.093,.092,z,x),(.35,.099,.098,z*.8+.02,x),(.426,.089,.092,knee-.022,x),
                (.463,.092,.098,knee,x),(.519,.095,.098,knee,x),(.56,.108,.107,knee-.009,x),
                (.592,.1,.104,knee-.036,x),(.64,.115,.115,knee-.056,x*.93),
                (.73,.12,.129,z*.54,x*.86),(.84,.125,.132,z*.24-.024,x*.68),
                (.978,.115,.12,-.036,x*.59)],16,.88,.08)
    for j in (-1,1):
        pad(nylon,x,.486+j*.059,knee,.193,.032,.205,.1,12)
    pad(rubber,x,.485,knee+.085,.155,.171,.075,.35,12)
    pad(edge,x,.485,knee+.103,.125,.133,.067,.4,12)
    for j in (-1,0,1):
        pad(rubber,x,.485+j*.027,knee+.137,.081,.009,.009)
    pouch(side*.222,.754,z*.46,.093,.164,.149)
loft(cloth,[(.787,.133,.108,-.034),(.857,.219,.155,-.045),(.91,.235,.159,-.037),
            (.975,.226,.138,-.036),(1.069,.207,.142,-.016),(1.13,.205,.144,0),
            (1.24,.226,.144,.014),(1.395,.263,.165,.027),(1.475,.239,.133,.039),
            (1.535,.123,.114,.037)],22,.8,.046)
loft(black,[(.922,.228,.164,-.033),(.939,.241,.179,-.033),(.988,.237,.174,-.027),
            (1,.214,.142,-.027)],18,.72)
pad(edge,0,.964,.154,.089,.064,.03)
pad(black,0,.964,.167,.056,.038,.018)
for i in (-1,1):
    pouch(i*.159,.957,.112,.101,.126,.067)
    pouch(i*.153,.948,-.166,.101,.139,.091,-1)
# Plate carrier, webbing, retention straps and radio.
loft(nylon,[(1.022,.215,.169,-.013),(1.046,.224,.183,0),(1.18,.228,.182,.008),
            (1.33,.242,.195,.019),(1.428,.198,.164,.036),(1.465,.148,.15,.044)],16,.62)
for s in (-1,1):
    pad(web,s*.157,1.407,.045,.088,.202,.299,.23)
    pad(hem,s*.154,1.427,.194,.079,.041,.023)
    pad(rubber,s*.15,1.375,.195,.081,.046,.026)
    pad(web,s*.15,1.375,.21,.059,.022,.015)
    pouch(s*.197,1.17,-.104,.097,.215,.132,-1)
pad(web,0,1.264,.191,.33,.323,.064,.19,12)
for i in range(5):
    pad(hem if i==4 else nylon,0,1.203+i*.041,.228,.318,.023,.02)
for i in (-1,0,1):
    pouch(i*.111,1.137,.22,.102,.193,.073)
pad(nylon,0,1.351,.243,.167,.061,.014)
for i in (-1,0,1):
    pad(hem,i*.032,1.351,.253,.017,.031,.009)
pad(web,0,1.26,-.176,.352,.403,.19,.3,12)
pad(nylon,0,1.271,-.266,.32,.334,.059,.27)
pouch(0,1.209,-.299,.26,.178,.065,-1)
for x in (-.105,.105):
    pad(hem,x,1.258,-.332,.028,.306,.013)
pad(black,.196,1.364,-.165,.079,.182,.07)
pad(rubber,.207,1.544,-.171,.012,.269,.012)
part="collar"
loft(cloth,[(1.43,.166,.167,.011),(1.469,.198,.182,.016),
            (1.501,.172,.158,.005),(1.526,.15,.135,-.013),
            (1.553,.144,.118,-.03),(1.563,.108,.095,-.046)],26,.98,.086)
part="body"
for side in (-1,1):
    for j in range(3):
        pad(black,side*(.161-.006*j),1.221+.033*j,.233,.014,.017,.007)
    pad(edge,side*.174,1.31,.191,.021,.12,.038)
    pad(hem,side*.178,1.314,.211,.015,.11,.013)
    # Thread at each side of the front straps.
    for j in range(7):
        pad(web,side*.156,1.385+j*.012,.202,.064,.003,.004)
    for j in range(3):
        pad(rubber,side*.128,.982-j*.023,.161,.046,.013,.012)
    for j in range(6):
        pad(black,side*.164,.051,side*.125-.065+j*.046,.153,.01,.024)
# Radio microphone and the coiled lead on the shoulder strap.
pad(black,-.167,1.369,.214,.078,.115,.047,.21)
for j in range(6):
    pad(edge,-.167,1.346+j*.011,.24,.051,.003,.006)
loft(black,[(1.412+.098*j/24,.006,.007,.22-.094*(j/24)**4+.005*math.cos(j*1.56),
             -.171-.006*math.sin(j*1.56)) for j in range(25)],8,1)
# Head parts are local to the base of the neck.
part = "headset"
# Padded ear cups and rail mounts.
for s in (-1,1):
    pad(rubber,s*.11,.164,.004,.046,.11,.086,.27,12)
    pad(nylon,s*.124,.164,.004,.033,.081,.062,.27,12)
    pad(black,s*.109,.201,.054,.016,.051,.064,.2,12)
    for j in range(3):
        pad(edge,s*.121,.201,.038+j*.015,.005,.033,.006)
    pad(black,s*.108,.134,.043,.018,.059,.011)
    pad(hem,s*.109,.113,.044,.022,.009,.014)
part="helmet"
loft(nylon,[(.227,.144,.16,.008),(.246,.149,.174,.01),(.274,.145,.164,.01),
           (.301,.135,.154,.011),(.33,.117,.141,.011),(.35,.099,.118,.011),
           (.367,.061,.081,.011),(.373,.027,.037,.011)],32,.92)
loft(black,[(.229,.145,.174,.01),(.233,.154,.178,.01),(.242,.151,.177,.01)],32,.86)
loft(web,[(.245,.151,.172,.01),(.256,.149,.171,.01)],32,.88)
pad(nylon,0,.295,.171,.078,.064,.021)
pad(black,0,.295,.182,.069,.056,.009)
for s in (-1,1):
    pad(nylon,s*.137,.271,.009,.038,.048,.155,.18)
    for j in range(4):
        pad(black,s*.155,.268,.056-.029*j,.008,.024,.013)
part="cap"
loft(web,[(.226,.115,.143,.024),(.25,.121,.149,.023),(.303,.12,.143,.02),
           (.329,.109,.13,.017),(.349,.081,.099,.013),(.359,.046,.057,.011),
           (.363,.017,.024,.01)],26,.89,.021)
loft(nylon,[(.226,.114,.139,.023),(.229,.122,.147,.024),(.241,.12,.146,.023)],28,.88)
loft(web,[(.222,.099,.058,.188),(.228,.117,.072,.191),
          (.235,.122,.069,.187),(.241,.112,.066,.172)],26,.77)
bulb(hem,0,.363,.01,.015,.007,.015)
part="badge"
for j in range(3):
    loft(gold,[(.008*j,.019-.003*j,.004,0),(.019+.008*j,.002,.003,-.003)],8,.41)
pad(gold,0,-.004,0,.006,.01,.004)
# Silhouettes: the brim is an underslung flexible ring, the beret leans
# towards one ear. Hats and carried gear use the same metre frame as the rig.
part="boonie"
loft(web,[(.246,.21,.217,.015),(.254,.176,.19,.018),
          (.259,.125,.146,.018),(.273,.128,.146,.015),
          (.319,.113,.133,.008),(.344,.094,.115,.006),(.348,.062,.091,.004)],36,.97,.084)
loft(cloth,[(.261,.13,.154,.014),(.292,.128,.15,.014)],32,.92,.026)
for j in range(12):
    a=math.tau*j/12
    pad(hem,.128*math.cos(a),.279,.014+.15*math.sin(a),.017,.036,.014)
for side in (-1,1):
    loft(nylon,[(.032,.003,.004,.161,.018*side),(.064,.004,.004,.158,.067*side),
         (.153,.004,.004,.09,.121*side),(.248,.005,.006,.052,.125*side)],8,1)
pad(rubber,0,.039,.159,.05,.024,.021)
part="watchcap"
loft(mask,[(.236,.118,.15,.011),(.27,.123,.155,.01),(.294,.124,.152,.003),
           (.329,.116,.14,-.003),(.357,.091,.122,-.02),(.374,.068,.084,-.027),
           (.382,.039,.061,-.031),(.386,.012,.02,-.029)],32,.91,.032)
loft(mask,[(.233,.119,.149,.013),(.238,.129,.163,.012),
           (.248,.131,.163,.012),(.29,.133,.164,.009),(.3,.123,.152,.008)],34,.97)
pad(black,0,.267,.175,.064,.043,.012)
# Boom mic and textile pop filter.
loft(black,[(.115,.005,.007,.184,.078),(.126,.006,.011,.16,.123),
            (.154,.006,.012,.083,.14),(.179,.007,.011,.032,.136)],8)
bulb(rubber,.073,.116,.181,.022,.012,.013)
part="beret"
loft("742530",[(.24,.118,.149,.014),(.251,.134,.153,.015),
               (.267,.152,.159,.013,.014),(.281,.164,.164,.008,.019),
               (.299,.156,.155,.01,.016),(.325,.129,.137,.003,-.012),
               (.337,.105,.106,.005,-.024),(.343,.067,.088,.007,-.038),
               (.35,.037,.053,.005,-.039)],32,.89,.059)
loft(black,[(.234,.116,.148,.014),(.238,.125,.154,.015),
            (.247,.124,.153,.016),(.252,.12,.15,.014)],32,.9)
pad("382924",-.056,.289,.165,.062,.058,.018,.3,12)
for side in (-1,1):
    pad(gold,-.056+side*.022,.284,.174,.004,.022,.004)
part="cap"
for s in (-1,1):
    # Curved rim, tinted lenses and a slim retainer following the cap.
    for color,w,d,h,z in [(black,.063,.029,.037,.139),("795736",.058,.026,.032,.148),
                          ("392923",.054,.024,.028,.154)]:
        loft(color,[(.293+h*math.sin(a),w*math.cos(a),d*math.cos(a),
                     z+.003*math.sin(a),s*(.057+.004*math.sin(a)))
                    for a in (-1.47,-.92,-.46,0,.49,.95,1.46)],22,.85)
    bulb("996a42",s*.061,.308,.176,.025,.002,.0016,14)
    pad(rubber,s*.116,.292,.11,.015,.027,.063,.21,12)
pad(rubber,0,.294,.168,.029,.012,.014)
loft(nylon,[(.275,.124,.144,.017),(.303,.124,.141,.017)],32,.86)
# Shoulder pieces for a light tactical jacket.
part="pauldron"
loft(nylon,[(-.125,.114,.114,0),(-.092,.12,.119,0),
            (-.042,.118,.114,0),(.03,.111,.106,0),(.079,.076,.075,0),
            (.096,.045,.05,0)],20,.8,.034)
for n in range(2):
    loft("383d39",[(-.107+n*.029,.12,.12,0),(-.095+n*.029,.123,.121,0)],18,.8)
# Body load-outs. No repeated torso or arm geometry in the exported asset.
part="signals"
pad("2a2c25",.115,1.363,.257,.102,.127,.046)
pad(edge,.115,1.39,.282,.076,.04,.007)
for j in range(4):
    pad(black,.115,1.327+j*.011,.281,.067,.005,.007)
pad(rubber,.144,1.467,.236,.009,.116,.012)
part="ranger"
# Rolled sleeping mat with stitched retaining straps.
pad(cloth,0,1.464,-.225,.507,.178,.192,.38,16)
for s in (-1,1):
    pad(nylon,s*.148,1.465,-.225,.044,.193,.21,.25,12)
    pad(web,s*.168,1.383,.158,.069,.205,.135)
    pad(edge,s*.168,1.422,.226,.069,.048,.02)
    pad(black,s*.168,1.422,.239,.045,.03,.01)
for j in range(7):
    x=.125-.039*j
    pad("573620",x,1.28,.261,.037,.096,.035,.28)
    bulb("b49556",x,1.327,.267,.011,.022,.012,8)
    pad("775031",x,1.286,.282,.032,.043,.015)
part="heavy"
# Protective collar, shoulder yoke, centre plate and quick-release pulls.
loft(nylon,[(1.332,.229,.191,.013),(1.381,.238,.192,.023),
            (1.477,.241,.179,.023),(1.502,.204,.172,.012),
            (1.521,.167,.154,-.002),(1.54,.135,.125,-.018)],26,.77)
loft(mask,[(1.513,.16,.154,.002),(1.52,.17,.159,.001),
           (1.533,.16,.143,-.007),(1.547,.136,.128,-.016),
           (1.552,.115,.108,-.023)],26,.84,.034)
pad("252a2e",0,1.321,.243,.287,.188,.052,.25,12)
for j in range(3):
    pad("454a47",0,1.285+j*.042,.27,.249-j*.027,.019,.017)
for side in (-1,1):
    pad("42473f",.167*side,1.44,.197,.082,.09,.041)
    pad(black,.167*side,1.455,.216,.063,.029,.017)
    pad(nylon,.167*side,1.457,.216,.04,.011,.02)
part="officer"
# Broad leather sling with a centre buckle, over a fitted dress jacket.
for offset,width,color,depth in [(0,.038,"573521",.278),(-.029,.002,"bb945a",.287),(.029,.002,"bb945a",.287)]:
    loft(color,[(y,width,.009,z+depth,x+offset) for x,y,z in
        [(-.195,1.038,-.056),(-.126,1.127,.032),(-.048,1.221,.015),
         (.091,1.375,.001),(.166,1.479,-.062),(.182,1.492,-.125)]],10,.48)
pad("957641",.091,1.37,.292,.093,.069,.016)
pad("422921",.091,1.37,.302,.062,.043,.008)
for side in (-1,1):
    pad(nylon,.174*side,1.493,.062,.125,.04,.166)
    for j in range(2):
        pad(gold,.164*side,1.513,.101-j*.025,.083,.007,.009)
part="scout"
pad(cloth,0,1.268,-.267,.411,.527,.211,.32,16)
pad(web,0,1.48,-.253,.42,.13,.25,.28,12)
for s in (-1,1):
    pad(nylon,s*.114,1.281,-.36,.039,.496,.047)
    pouch(s*.221,1.237,-.181,.119,.24,.167,-1)
# A big draped field scarf, built in folds.
loft(hem,[(1.262,.113,.134,.085,-.072),(1.334,.168,.172,.07,-.046),
          (1.399,.224,.19,.061,-.019),(1.443,.235,.21,.039),
          (1.476,.22,.209,.029),(1.522,.194,.182,.008),
          (1.536,.151,.148,.002),(1.55,.124,.117,-.016)],32,.98,.079)
for j in range(3):
    h=1.369+.05*j
    # Raised seams taper at the neck.
    loft(web,[(h,.19,.184,.071-.012*j),(h+.026,.224-.007*j,.214,.064-.014*j),
              (h+.05,.202-.01*j,.187,.041-.014*j)],32,.88,.053)

# Downward bind axis, residual stretch is taken up in the sleeves.
part="upper"
loft(cloth,[(-.345,.065,.067,0),(-.307,.087,.089,0),(-.274,.082,.082,0),
           (-.214,.095,.097,0),(-.131,.103,.101,0),(-.084,.108,.1,0),
           (-.031,.106,.103,0),(.025,.092,.093,0),(.066,.077,.068,0),(.084,.04,.038,0)],16,.96,.048)
loft("bc862b",[(-.22,.1,.105,0),(-.216,.106,.11,0),(-.211,.107,.111,0),
               (-.201,.106,.11,0),(-.181,.11,.113,0),(-.16,.11,.113,0),
               (-.154,.112,.114,0),(-.15,.105,.108,0)],24,.96,.021)
for h in (-.212,-.161):
    loft("8f6124",[(h,.111,.114,0),(h+.003,.112,.115,0)],24,.96,.012)
for j in range(2):
    loft(nylon,[(-.115+j*.031,.105,.106,0),(-.096+j*.031,.11,.108,0)],18)
part="lower"
loft(cloth,[(-.291,.055,.057,0),(-.239,.072,.077,0),(-.211,.069,.073,0),
            (-.163,.09,.089,0),(-.131,.083,.083,0),(-.063,.093,.088,0),
            (-.03,.095,.093,0),(.016,.09,.09,0),(.066,.062,.058,0)],16,.93,.068)
pad(rubber,0,-.259,0,.127,.065,.126,.26,12)
part="hand"
bulb(black,0,0,0,.055,.059,.066)
for i in range(4):
    pad(rubber,.017,.033-.022*i,.04,.072,.023,.06,.36)
    pad(edge,.037,.033-.022*i,.06,.031,.014,.018,.29)
bulb(rubber,-.039,.028,.021,.027,.028,.056)

# Bake local contact shading in Blender, shared by all five uniforms.
for name,(data,indices) in parts.items():
    vertices = [Vector((x/10000,y/10000,z/10000)) for x,y,z in struct.iter_unpack('<hhh10x',data)]
    faces = list(struct.iter_unpack('<HHH',indices))
    tree = BVHTree.FromPolygons(vertices,faces,all_triangles=True)
    directions = []
    for j in range(48):
        h = (j+.5)/24-1
        radius = math.sqrt(1-h*h)
        directions.append(Vector((radius*math.cos(j*2.39996),h,radius*math.sin(j*2.39996))))
    for i,point in enumerate(vertices):
        k = i*16
        normal = Vector(struct.unpack_from('<bbb',data,k+6)).normalized()
        start = point+normal*.0024
        occ = 0
        for direction in directions:
            weight = direction.dot(normal)
            if weight<=0:
                continue
            distance = tree.ray_cast(start,direction,.14)[3]
            if distance is not None:
                occ += weight*(1-distance/.14)
        factor = max(.38,1-occ*.059)
        for c in range(3):
            data[k+9+c] = round(data[k+9+c]*factor)

encoded = {name:[base64.b64encode(b).decode('ascii') for b in buffers]
           for name,buffers in parts.items()}
with target.open('w' if '--replace' in sys.argv else 'x', encoding='utf8', newline='\n') as f:
    f.write('// Generated in Blender by scripts/build-guard.py. See guard-visual.js for the rig.\n')
    for variable,image in [('guardFabric','guard-fabric.webp'),('guardPortraits','guard-portraits.webp')]:
        atlas = target.parents[2] / 'art-source' / image
        f.write("globalThis.ForestHunter.assets."+variable+"='data:image/webp;base64,"+
                base64.b64encode(atlas.read_bytes()).decode('ascii')+"';\n")
    f.write('globalThis.ForestHunter.assets.guardMesh='+json.dumps(encoded,separators=(',',':'))+';\n')
print({name:len(buf[1])//6 for name,buf in parts.items()})
