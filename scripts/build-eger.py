"""Blender --background --factory-startup --python scripts/build-eger.py
Build original cosmetic game art in game coordinates. Writes eger.blend and
eger.js. The browser reads the same indexed meshes without a fetch or loader.
"""
import base64
import json
import math
import struct
from pathlib import Path
import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.use_file_extension = True
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = "NONE"
materials = {}
for key, color in dict(walnut='77432a', check='552e19', steel='282e33',
                       slate='434849', edge='777b78', gold='d0a158', black='101313',
                       red='a42e1b', glove='222820', pad='414536', stitch='947953',
                       olive='454c32', leather='27291e').items():
    mat = bpy.data.materials.new(key)
    mat.diffuse_color = [float(int(color[i:i+2],16)/255)**2.2 for i in (0,2,4)] + [1]
    mat.metallic = .47 if key in ['gold','edge','steel','slate'] else 0
    mat.roughness = .42 if mat.metallic else .72
    materials[key] = mat

def blender(v):
    x,y,z = v
    return Vector((x,-z,y))

def game(v):
    return v.x,v.z,-v.y

parts = {}
def model(group, name, mat, verts, faces, uvs):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([blender(v) for v in verts], [], faces)
    mesh.update()
    uv = mesh.uv_layers.new()
    for loop in mesh.loops:
        uv.data[loop.index].uv = uvs[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name,mesh)
    obj.data.materials.append(materials[mat])
    if group not in parts:
        parts[group] = bpy.data.collections.new(group)
        scene.collection.children.link(parts[group])
    parts[group].objects.link(obj)
    return obj

def loft(group, name, mat, rings, sides=16, power=.62, warp=0):
    # rings: longitudinal position, height, half-width, half-height, optional lateral offset
    vs, uv, faces = [], [], []
    def signed(x):
        return math.copysign(abs(x)**power,x)
    for i,(z,y,w,h,*dx) in enumerate(rings):
        for j in range(sides+1):
            t = math.tau*j/sides
            d = warp*math.sin(3*t+i*.82)
            vs.append(((dx or [0])[0]+w*signed(math.cos(t)), y+h*signed(math.sin(t)), z+d))
            uv.append((j/sides, (z-rings[0][0])/(rings[-1][0]-rings[0][0])))
            if i and j:
                k=len(vs)-1
                faces.append((k-sides-2,k-sides-1,k,k-1))
    faces += [tuple(reversed(range(sides))),tuple(range(len(vs)-sides-1,len(vs)-1))]
    return model(group,name,mat,vs,faces,uv)

def cable(group,name,mat,path,n=10):
    vs,uv,faces=[],[],[]
    path=list(path)
    ref = Vector((0,0,1))
    for i,(*xyz,r) in enumerate(path):
        axis = (Vector(path[min(i+1,len(path)-1)][:3])-Vector(path[max(0,i-1)][:3])).normalized()
        if abs(axis.dot(ref))>.97:
            ref=Vector((1,0,0))
        v = axis.cross(ref).normalized()
        ref = v.cross(axis).normalized()
        for j in range(n):
            t=math.tau*j/n
            vs.append(Vector(xyz)+r*(math.cos(t)*ref+math.sin(t)*v))
            uv.append((j/n,i/(len(path)-1)))
            if i:
                a=(i-1)*n+j
                b=(i-1)*n+(j+1)%n
                faces.append((a,b,b+n,a+n))
    faces += [tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))]
    return model(group,name,mat,vs,faces,uv)

for group,n in [('Body',24),('World',8)]:
    for side in (-1,1):
        x=.033*side
        loft(group,'Blued satin','steel',[(z,.026,r,r,x) for z,r in
             [(-.67,.029),(-.667,.032),(-.636,.032),(-.203,.034),(-.105,.036),(-.085,.035)]],n,1)
    loft(group,'Spine','slate',[(-.656,.055,.009,.005),(-.148,.057,.013,.007),(-.066,.061,.014,.006)],8)
    loft(group,'Forestock','walnut',[(-.432,-.024,.033,.016),(-.418,-.026,.052,.026),
         (-.389,-.027,.058,.032),(-.313,-.03,.061,.033),(-.206,-.033,.061,.034),
         (-.157,-.032,.065,.037),(-.109,-.026,.069,.043),(-.096,-.026,.064,.039)],n,.74)
    loft(group,'Graphite','slate',[(-.126,.005,.064,.061),(-.11,.006,.071,.066),
         (-.07,.008,.072,.07),(.031,.01,.072,.07),(.059,.011,.068,.067),
         (.086,.01,.057,.06),(.097,.009,.052,.055)],n,.53)
    loft(group,'Walnut','walnut',[(.091,.009,.052,.053),(.114,.004,.046,.048),
         (.139,-.006,.04,.043),(.177,-.022,.035,.041),(.201,-.033,.037,.046),
         (.232,-.053,.039,.045),(.267,-.073,.04,.05),(.305,-.093,.043,.059),
         (.429,-.155,.048,.076),(.47,-.177,.05,.083)],n,.83)
    loft(group,'Palm swell','check',[(.113,-.043,.022,.021),(.126,-.055,.034,.044),
         (.153,-.069,.035,.05),(.175,-.07,.031,.047),(.189,-.062,.028,.04),(.201,-.047,.024,.021)],n,.78)
    cable(group,'Loop','steel',[(-.012,-.048,.025,.009),(-.012,-.093,.026,.008),
          (-.012,-.115,.039,.007),(-.012,-.12,.071,.007),(-.012,-.113,.105,.007),
          (-.012,-.088,.132,.007)],10)
    if group=='Body':
        cable('Press','Copper accent','gold',[(-.015,-.044,.086,.009),(-.015,-.069,.085,.008),
              (-.015,-.091,.074,.006),(-.015,-.104,.061,.005)],12)
        cable('Press','Index','glove',[(.061,-.058,.15,.02),(.063,-.063,.103,.017),
               (.048,-.072,.068,.015),(.025,-.083,.057,.014),(-.008,-.084,.055,.014),
               (-.031,-.084,.061,.013),(-.037,-.083,.067,.008)],14)
        cable('Press','Index welt','pad',[(-.027,-.077,.051,.003),(-.034,-.077,.056,.003),
              (-.039,-.078,.062,.002)],8)
    loft(group,'Heel','black',[(.466,-.175,.05,.083),(.472,-.178,.051,.084),(.49,-.187,.05,.083)],n)
    for z,y,w,h in [(.094,.009,.053,.056),(-.119,.005,.069,.066),(.462,-.173,.05,.083)]:
        loft(group,'Inlay','gold',[(z-.002,y,w,h),(z+.002,y,w,h)],n,.59)
    if group=='World':
        loft(group,'Inset','black',[(-.101,-.056,.058,.024),(.019,-.056,.058,.024)],8)
        continue
    loft(group,'Crown','steel',[(-.103,.073,.018,.004),(-.059,.077,.034,.005),
         (.028,.079,.037,.005),(.067,.074,.025,.005),(.095,.063,.01,.004)],14)
    loft(group,'Checkering','check',[(.122,.001,.045,.047),(.145,-.01,.04,.044),
          (.179,-.022,.036,.042),(.201,-.033,.038,.047),(.22,-.045,.04,.049)],24,.84)
    for s in (-1,1):
        for z,h in [(-.058,.032),(-.024,.044),(.009,.028)]:
            # Faceted fir motif, slightly raised from the dark escutcheon.
            for level in range(3):
                y=.01+h*(.95-.4*level)
                w=h*(.21+.066*level)
                cable(group,'Fir','gold',[(s*.0723,y-.54*h,z-w,.001),
                      (s*.0727,y,z,.0026),(s*.0723,y-.54*h,z+w,.001)],6)
            cable(group,'Trunk','gold',[(s*.0726,.012,z,.0018),(s*.0726,.01-h*.66,z,.0012)],6)
        for y in (-.033,.051):
            cable(group,'Fillet','edge',[(s*.069,y,-.106,.001),(s*.071,y,-.078,.0015),
                  (s*.071,y,.024,.0015),(s*.066,y,.053,.001)],7)
    loft('Cassette','Carrier','black',[(-.109,-.052,.05,.024),(-.1,-.052,.059,.03),
         (.012,-.052,.059,.03),(.021,-.052,.053,.026)],12)
    for z in (-.086,-.048,-.01):
        for y,r,mat in [(-.018,.016,'red'),(-.046,.017,'gold')]:
            cable('Cassette','Ember',mat,[(-.048,y+(.032 if mat=='red' else .018),z,r),(-.048,y if mat=='red' else y+.01,z,r)],12)

# Preserve the independent hand silhouette used by the other poses.
loft('Support','Palm','glove',[(-.081,-.012,.025,.012),(-.067,-.01,.052,.021),
     (-.026,-.012,.061,.024),(.012,-.016,.057,.03),(.042,-.028,.04,.03),(.052,-.038,.02,.018)],16)
for i in range(4):
    z=-.063+i*.03
    cable('Support','Finger','glove',[(.026,-.012,z,.017),(.054,.005,z,.016),
         (.072,.027,z,.015),(.075,.052,z,.014),(.07,.074-i*.004,z,.012),
         (.065,.08-i*.004,z,.006)],10)
cable('Support','Thenar','glove',[(-.014,-.023,.022,.031),(-.049,.001,.006,.033),(-.066,.025,-.009,.024)],14)
cable('SupportThumb','Thumb','glove',[(-.056,.008,.009,.03),(-.071,.034,-.012,.025),
      (-.069,.052,-.038,.021),(-.065,.063,-.061,.016),(-.064,.065,-.07,.01),
      (-.064,.065,-.074,.003)],14)
cable('SupportThumb','Thumb base','glove',[(-.062,-.013,.028,.034),(-.077,.016,.006,.029),
     (-.074,.039,-.026,.025),(-.068,.052,-.049,.021)],16)
cable('SupportThumb','Thumb facing','pad',[(-.096,.018,.006,.012),(-.097,.031,-.018,.011),(-.092,.046,-.036,.011),(-.086,.059,-.058,.008)])
for i in range(7):
    a=i/7
    cable('SupportThumb','Thread','stitch',[(-.103+.01*t,.022+.033*t,-.006-.049*t,.0011)
          for t in (a,a+.088)],6)
cable('SupportThumb','Topstitch','stitch',[(-.085,.031,-.018,.001),(-.087,.045,-.039,.001),(-.081,.056,-.058,.001)],6)
cable('Support','Heel','glove',[(-.028,-.006,-.03,.036),(-.042,-.011,.006,.043),
    (-.066,-.02,.04,.048),(-.062,-.037,.067,.046),(-.077,-.055,.089,.045)],20)
cable('Support','Reinforcement','pad',[(-.067,-.024,-.027,.011),(-.082,-.012,.003,.013),
     (-.093,-.012,.032,.011),(-.094,-.016,.06,.008)],14)
for i in range(11):
    a=i/11
    cable('Support','Stitches','stitch',[(-.074-.022*t,-.025-.009*math.cos(5*t),-.023+.087*t,.0013)
        for t in (a,a+.066)],6)

for group in ('Support','SupportThumb'):
    parts[group].hide_viewport=parts[group].hide_render=True
    for part in parts[group].objects:
        for v in part.data.vertices:
            v.co-=blender((-.077,.002,.07))
        part.data.update()

# Sculpt the fitted pair in the rest pose. Each stroke is a row of overlapping
# ellipsoids. Fuse them in Blender, then keep the compact, smooth outer skin.
rest = {'Right': (.111,-.032,.222), 'Left': (-.087,-.091,-.195)}
rest['Thumb'] = rest['Left']

def sculpt(group, name, strokes, budget):
    bm = bmesh.new()
    for path in strokes:
        def knot(p):
            x,y,z,r,*axes = p
            return Vector((x,y,z)), Vector((r,*axes) if axes else (r,r,r))
        prev = None
        for p in path:
            pos, radius = knot(p)
            a,b = prev or (pos,radius)
            steps = max(1, math.ceil((pos-a).length/.005))
            for i in range(1,steps+1):
                center = blender(a.lerp(pos,i/steps))
                size = b.lerp(radius,i/steps)
                m = Matrix.Translation(center) @ Matrix.Diagonal((size.x,size.z,size.y,1))
                bmesh.ops.create_icosphere(bm,subdivisions=2,radius=1,matrix=m)
            prev = pos,radius
    obj = model(group,name,'glove',[],[],[])
    bm.to_mesh(obj.data)
    bm.free()
    bpy.context.view_layer.objects.active = obj
    obj.data.remesh_voxel_size = .002
    bpy.ops.object.voxel_remesh()
    smooth = obj.modifiers.new('Relax fabric','SMOOTH')
    smooth.factor,smooth.iterations = .83,7
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    mesh = obj.data
    mesh.calc_loop_triangles()
    collapse = obj.modifiers.new('Game mesh','DECIMATE')
    collapse.ratio = min(1,budget/len(mesh.loop_triangles))
    bpy.ops.object.modifier_apply(modifier=collapse.name)
    uv = mesh.uv_layers.active or mesh.uv_layers.new()
    for face in mesh.polygons:
        face.use_smooth = True
    for loop in mesh.loops:
        x,y,z = game(mesh.vertices[loop.vertex_index].co)
        uv.data[loop.index].uv = (3*(x-y*.58), 2*(z+y*.37))
    mesh.update()
    return obj

right = sculpt('Right','Fitted glove R',[
    # Wrist, palm and the ridge along the outer knuckles.
    [(.114,-.094,.25,.04,.043,.039),(.098,-.078,.222,.042,.052,.044),
     (.075,-.065,.189,.04,.063,.045),(.062,-.068,.15,.029,.057,.032)],
    [(.089,-.052,.218,.035,.05,.043),(.073,-.026,.196,.033,.049,.043),
     (.05,-.005,.177,.024,.038,.033)],
    [(.07,-.066,.169,.028),(.057,-.102,.153,.031),(.047,-.125,.16,.026)],
    [(.069,-.089,.204,.039),(.049,-.11,.178,.033),(.026,-.121,.163,.026),
     (-.002,-.126,.154,.02),(-.025,-.123,.152,.017)],
    # Thumb web, middle joint and flattened tip.
    [(.071,-.03,.21,.038),(.053,-.007,.194,.033),
     (.048,.011,.179,.025,.026,.026),(.043,.021,.167,.021,.022,.024),
     (.034,.031,.155,.019),(.028,.039,.143,.018,.017,.019),
     (.024,.043,.13,.016,.014,.017)],
    [(.054,-.074,.133,.022),(.026,-.079,.112,.018),(.001,-.078,.104,.016),
     (-.024,-.075,.111,.017),(-.044,-.066,.129,.017),
     (-.049,-.057,.154,.016),(-.046,-.057,.173,.015),(-.041,-.057,.186,.013)],
    [(.057,-.099,.14,.021),(.035,-.106,.12,.017),(.007,-.11,.107,.016),
     (-.018,-.107,.11,.016),(-.041,-.1,.127,.016),(-.047,-.091,.151,.016),
     (-.044,-.089,.171,.014),(-.038,-.093,.177,.012)],
    [(.055,-.119,.174,.023),(.045,-.13,.15,.018),(.02,-.134,.129,.016),
     (-.006,-.135,.121,.0155),(-.025,-.132,.125,.015),(-.04,-.125,.14,.015),
     (-.043,-.12,.155,.014),(-.039,-.119,.164,.012)]
],5700)

left = sculpt('Left','Fitted glove L',[
    [(-.09,-.155,-.164,.041),(-.074,-.118,-.203,.048,.045,.047),
     (-.042,-.095,-.238,.043,.032,.059),(-.041,-.086,-.275,.034,.027,.039)],
    [(-.071,-.105,-.216,.04),(-.075,-.081,-.243,.033),(-.07,-.055,-.262,.025)],
    [(-.036,-.09,-.241,.047,.03,.067),(.012,-.084,-.254,.041,.025,.062),
     (.043,-.073,-.254,.025,.025,.06)],
    *[[(.026,-.081,z,.019),(.052,-.068,z,.017),(.07,-.046,z,.016),
       (.074,-.028,z+lean,.015),(.068,y,z+lean,.013)]
      for z,y,lean in [(-.306,-.011,-.006),(-.273,-.007,-.002),(-.24,-.008,.002),(-.209,-.018,.006)]]
],4300)
thumb = sculpt('Thumb','Articulated thumb',[
    [(-.072,-.089,-.224,.035),(-.085,-.062,-.248,.028),
     (-.081,-.04,-.267,.023),(-.076,-.027,-.286,.021),
     (-.075,-.02,-.302,.018),(-.069,-.021,-.313,.015)]
],1100)

# Project the fabric reinforcements and their thread onto the finished skin.
# Rows give the pad centre and half-width, in rest space.
def patch(skin, rows, facing, across, stitched=False):
    group = skin.users_collection[0].name
    axis = Vector(facing).normalized()
    lateral = Vector(across).normalized()
    vs, uv, faces = [], [], []
    columns = 8
    for i,(*xyz,w) in enumerate(rows):
        for j in range(columns+1):
            t = j*2/columns-1
            origin = Vector(xyz) + lateral*(w*t) + axis*.105
            hit,point,normal,_ = skin.ray_cast(blender(origin),blender(-axis))
            if not hit:
                raise ValueError((skin.name,i,j))
            lift = .00055 + .0021*(1-t*t)*min(1,i*.65,(len(rows)-1-i)*.65)
            vs.append(Vector(game(point+normal*lift)))
            uv.append((j/columns,i/(len(rows)-1)))
            if i and j:
                k = len(vs)-1
                face = (k-columns-2,k-columns-1,k,k-1)
                if (vs[k-1]-vs[k]).cross(vs[k-columns-1]-vs[k]).dot(axis)<0:
                    face = face[::-1]
                faces.append(face)
    model(group,'Suede facing','pad',vs,faces,uv)
    if stitched:
        for j in (1,columns-1):
            line = vs[j::columns+1]
            for a,b in zip(line[1:-2],line[2:-1]):
                cable(group,'Topstitch','stitch',[(*a,.0008),(*a.lerp(b,.6),.0008)],5)

patch(right,[
    (.049,.007,.183,.007),(.054,.003,.188,.013),(.060,-.002,.192,.017),
    (.066,-.007,.196,.019),(.072,-.012,.202,.02),(.077,-.018,.207,.021),
    (.082,-.024,.213,.021),(.087,-.03,.22,.022),(.093,-.036,.227,.022),
    (.099,-.042,.234,.021),(.105,-.048,.241,.019),(.109,-.053,.247,.012)],
    (0,1,1),(1,0,-.55),True)
patch(right,[
    (.024,.042,.127,.006),(.025,.042,.133,.01),(.027,.04,.139,.012),
    (.029,.038,.145,.012),(.031,.035,.151,.011),(.034,.032,.157,.007)],
    (-.65,1,.6),(1,.2,-.25))
patch(thumb,[
    (-.069,-.021,-.31,.006),(-.073,-.022,-.303,.011),(-.074,-.023,-.296,.013),
    (-.076,-.026,-.289,.014),(-.079,-.03,-.282,.014),(-.08,-.035,-.275,.014),
    (-.081,-.04,-.268,.012),(-.081,-.045,-.263,.007)],
    (-1,.26,.27),(0,1,.5),True)
patch(left,[
    (-.071,-.081,-.237,.007),(-.072,-.086,-.231,.012),(-.073,-.092,-.225,.015),
    (-.074,-.098,-.22,.017),(-.075,-.104,-.214,.018),(-.077,-.111,-.208,.019),
    (-.08,-.119,-.203,.018),(-.082,-.125,-.198,.016),(-.084,-.132,-.193,.009)],
    (-1,0,.4),(0,.55,1),True)
for y,z in [(-.066,.128),(-.1,.127),(-.127,.132)]:
    patch(right,[(-.043,y-.004,z,.005),(-.045,y-.002,z+.005,.008),
          (-.047,y,z+.01,.009),(-.047,y+.002,z+.015,.008),
          (-.047,y+.004,z+.02,.008),(-.046,y+.006,z+.025,.007),
          (-.045,y+.007,z+.03,.004)],(-1,0,0),(0,1,0))


# Bake soft contact shading into the static glove folds and the wood beneath
# the fixed hand. Do not cast the moving left glove onto the prop.
def bake_contact(groups, receivers):
    vertices, faces = [], []
    for group in groups:
        for obj in parts[group].objects:
            offset = len(vertices)
            vertices.extend(v.co.copy() for v in obj.data.vertices)
            faces.extend(tuple(offset+i for i in f.vertices) for f in obj.data.polygons)
    surface = BVHTree.FromPolygons(vertices,faces)
    # A deterministic cosine-weighted hemisphere, shared by every vertex.
    rays = []
    samples = 48
    for i in range(samples):
        r = math.sqrt((i+.5)/samples)
        phi = i*math.pi*(3-math.sqrt(5))
        rays.append(Vector((r*math.cos(phi), r*math.sin(phi), math.sqrt(1-r*r))))
    for group,mat in receivers:
        for obj in parts[group].objects:
            if obj.active_material.name != mat:
                continue
            shade = obj.data.attributes.new('Contact','FLOAT','POINT')
            for v in obj.data.vertices:
                origin = v.co+v.normal*.0003
                rotate = v.normal.to_track_quat('Z','Y')
                cover = 0
                for ray in rays:
                    distance = surface.ray_cast(origin,rotate@ray,.038)[3]
                    if distance is not None:
                        cover += 1-distance/.038
                shade.data[v.index].value = max(.22,1-1.15*cover/len(rays))

bake_contact(('Right','Body'), [('Right','glove'),('Body','check')])
bake_contact(('Left','Thumb'), [('Left','glove'),('Thumb','glove')])


# Keep the wrist joint convention used by the shared sleeve animation.
for group,origin in rest.items():
    for part in parts[group].objects:
        for v in part.data.vertices:
            v.co-=blender(origin)
        part.data.update()

# One shared ridged cuff for all nine poses, oriented down the sleeve axis.
loft('Cuff','Soft leather','leather',[(0,0,.043,.043),(.006,0,.055,.055),(.019,0,.056,.056),
    (.022,0,.053,.053),(.031,0,.056,.056),(.047,0,.059,.059),(.054,0,.061,.061),(.069,0,.06,.06)],24,.92,.001)
for z in (.009,.052):
    loft('Cuff','Welt','pad',[(z,0,.062,.062),(z+.004,0,.062,.062)],24,.91,.001)
for j in range(32):
    def point(a):
        return (.059*math.cos(a),.059*math.sin(a),.024,.00145)
    cable('Cuff','Thread','stitch',[point(math.tau*j/32),point(math.tau*(j+.55)/32)],5)
loft('Cuff','Rolled fabric','olive',[(.064,0,.061,.061),(.072,0,.069,.069),
    (.094,0,.067,.067),(.10,0,.059,.059),(.116,0,.065,.065),(.126,0,.058,.058)],24,.92,.004)

# Bake indexed, quantized positions/UVs and per-vertex smooth normals for file://.
payload={}
def pack(b):
    return base64.b64encode(b).decode('ascii')
for group,collection in parts.items():
    buffers={}
    for obj in collection.objects:
        me=obj.data
        me.calc_loop_triangles()
        vb,ib,ao=buffers.setdefault(obj.active_material.name,(bytearray(),bytearray(),bytearray()))
        contact=me.attributes.get('Contact')
        if contact:
            ao.extend(round(255*value.value) for value in contact.data)
        start=len(vb)//16
        uv=[None]*len(me.vertices)
        for loop in me.loops:
            uv[loop.vertex_index]=me.uv_layers.active.data[loop.index].uv
        for v in me.vertices:
            values=(*game(v.co),*game(v.normal),*uv[v.index])
            vb.extend(struct.pack('<8h',*(round(x*32000) for x in values)))
        for tri in me.loop_triangles:
            ib.extend(struct.pack('<3H',*(start+i for i in tri.vertices)))
    payload[group]={}
    for mat,(vb,ib,ao) in buffers.items():
        assert not ao or len(ao)*16==len(vb)
        payload[group][mat]=[pack(vb),pack(ib)]+([pack(ao)] if ao else [])
    print(group, sum(len(i)//6 for v,i,_ in buffers.values()),'triangles')
asset=ROOT/'src/assets/eger.js'
asset.write_text('// Blender artwork generated by scripts/build-eger.py\nForestHunter.assets.eger='+json.dumps(payload,separators=(',',':'))+';\n',encoding='utf8')

# Editable Blender preview rig, same pivots as the runtime.
parts['World'].hide_viewport=parts['World'].hide_render=True
rig=bpy.data.armatures.new('Ranger')
obj=bpy.data.objects.new('Ranger',rig)
scene.collection.objects.link(obj)
bpy.context.view_layer.objects.active=obj
bpy.ops.object.mode_set(mode='EDIT')
poses={**rest,'Cassette':(0,0,0),'Press':(0,0,0)}
for name,pos in poses.items():
    bone=rig.edit_bones.new(name)
    bone.head=blender(pos)
    bone.tail=bone.head+Vector((0,.055,0))
    if name=='Thumb':
        bone.parent=rig.edit_bones['Left']
bpy.ops.object.mode_set(mode='OBJECT')
for name,pos in poses.items():
    for part in parts[name].objects:
        part.parent=obj
        part.parent_type='BONE'
        part.parent_bone=name
        part.location=(0,-.055,0)
for part in parts['Cuff'].objects:
    part.parent=obj
    part.parent_type='BONE'
    part.parent_bone='Left'
    part.location=blender((0,-.058,.019))+Vector((0,-.055,0))
obj.show_in_front=True
# Preview the carrier and attached hand, in normalized key poses.
scene.frame_start,scene.frame_end=1,61
scene.render.fps=24
for frame,delta,angle,reach in [(1,(0,0,0),0,0),(15,(0,0,0),0,1),
        (29,(-.157,-.163,.042),-.16,1),(33,(-.157,-.163,.042),-.16,1),
        (48,(0,0,0),0,1),(61,(0,0,0),0,0)]:
    for key in ('Left','Cassette'):
        bone=obj.pose.bones[key]
        bone.rotation_mode='XYZ'
        bone.rotation_euler.y=-angle
        bone.location=blender(delta)
        if key=='Left':
            bone.location+=blender((-.009,-.02,.204))*reach
        bone.keyframe_insert('location',frame=frame)
        bone.keyframe_insert('rotation_euler',frame=frame)
for frame,amount in ((1,0),(2,1),(5,0)):
    obj.pose.bones['Press'].location=blender((0,0,.017*amount))
    obj.pose.bones['Press'].keyframe_insert('location',frame=frame)
scene.frame_set(1)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art-source/eger.blend'),compress=True)
