"""Blender -b --factory-startup --python scripts/build-grom.py
Grom-7, stylized video-game art only. Exports the rangerArt mesh format.
The original glove mesh is borrowed from the Forest Hunter field outfit.
"""
from pathlib import Path
import math
import json
import struct
import base64
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.file_preview_type = 'NONE'
groups = {}
for key in ('Body','World','Left','Thumb','Right','Press','Round','Panel','Flight'):
    group = groups[key] = bpy.data.collections.new(key)
    bpy.context.scene.collection.children.link(group)
colors = dict(olive='595635', iron='383632', lip='81796a', dark='201f1d', band='e8b131',
              signal='75ec63', badge='58553c', amber='fa961d', tread='2a2723',
              glove='373729', suede='525138', tack='aa9062', welt='1d1b19')
paints = {}
for key, color in colors.items():
    mat = paints[key] = bpy.data.materials.new(name='Grom '+key)
    mat.diffuse_color = [(int(color[i:i+2],16)/255)**2.2 for i in (0,2,4)] + [1]
    mat.metallic = .45 if key in ('iron','lip','olive') else 0
    mat.roughness = .58

def mesh(name, paint, vertices, faces, uv, dest=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata([(x,-z,y) for x,y,z in vertices], [], faces)
    data.update()
    layer = data.uv_layers.new()
    for loop in data.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]
    obj = bpy.data.objects.new(name, data)
    data.materials.append(paints[paint])
    groups[dest or part].objects.link(obj)
    return obj

def sweep(paint, profile, n=32, start=0, angle=math.tau, x=0, y=0, aspect=1, power=1, name='Band'):
    """Revolve a painted cross-section. Splitting the UV seam keeps the knurl continuous."""
    verts,uv,faces=[],[],[]
    if part=='World': n=12
    def shape(v): return math.copysign(abs(v)**power, v)
    for k,(z,r) in enumerate(profile):
        for j in range(n+1):
            t=start+angle*j/n
            verts.append((x+r*shape(math.cos(t)), y+aspect*r*shape(math.sin(t)), z))
            uv.append((j/n,k/(len(profile)-1)))
            if k and j:
                i=len(verts)-1
                faces.append((i-n-2,i-n-1,i,i-1))
    if angle<math.tau:
        a=list(range(0,len(verts)-1,n+1))[:-1]
        faces.extend([tuple(a),tuple(i+n for i in reversed(a))])
    mesh(name,paint,verts,faces,uv)

def wrap(paint,a,b,r,cut=.003,**opts):
    d=min(cut,(b-a)*.3)
    sweep(paint,[(a,.001),(a,r-d),(a+d,r),(b-d,r),(b,r-d),(b,.001)],**opts)

def slab(paint,z0,z1,y,w,h,x=0,bevel=.004,name='Panel'):
    d=min(bevel,w*.45,h*.45,(z1-z0)*.35)
    verts,uv,faces=[],[],[]
    for k,(z,b) in enumerate([(z0,d*.66),(z0+d,0),(z1-d,0),(z1,d*.66)]):
        a,c=w-b,h-b
        for j,(xx,yy) in enumerate([(a,c-d),(a-d,c),(-a+d,c),(-a,c-d),
                                    (-a,-c+d),(-a+d,-c),(a-d,-c),(a,-c+d)]):
            verts.append((x+xx,y+yy,z))
            uv.append((.5+yy/(2*h),(z-z0)/(z1-z0)))
            if k:
                i=k*8+j
                l=k*8+(j+1)%8
                faces.append((i-8,l-8,l,i))
    faces.extend([tuple(reversed(range(8))),tuple(range(24,32))])
    mesh(name,paint,verts,faces,uv)

for part in ('World','Body'):
    wrap('olive',-.778,.087,.094,.009,name='Enamel')
    for a,b,r,key in [(-.823,-.762,.099,'iron'),(-.79,-.755,.106,'dark'),
                      (-.721,-.696,.098,'iron'),(-.621,-.561,.0955,'band'),
                      (-.486,-.439,.099,'iron'),(.015,.083,.106,'iron'),(.074,.141,.104,'tread')]:
        wrap(key,a,b,r)
    slab('dark',-.31,-.183,-.172,.037,.103,bevel=.013)
    slab('iron',-.594,.071,.092,.032,.011)
    wrap('dark',.137,.179,.104)
    if part=='World': continue
    sweep('dark',[(-.818,.096),(-.831,.096),(-.836,.089),(-.836,.06),(-.831,.054),(-.82,.054)])
    wrap('dark',-.825,-.822,.055)
    for z in (-.812,-.765,-.716,-.485,-.445,.019,.074,.13):
        wrap('lip',z,z+.003,.1065 if z>0 or z==-.765 else .0998,.001)
    for j in range(10):
        sweep('iron',[(.137,.106),(.142,.111),(.174,.111),(.18,.106),(.18,.088),
                      (.175,.083),(.143,.083),(.137,.088),(.137,.106)],
              5,j*math.tau/10+.008,math.tau/10-.016,name='Crown')
    sweep('dark',[(.181,.083),(.187,.080),(.187,.068),(.184,.065),(.18,.065)],name='Rubber bevel')
    wrap('iron',.18,.182,.056,.0006)
    wrap('dark',.182,.183,.053,.00025)
    for j in range(6):
        t=(j+.5)*math.tau/6
        wrap('lip',.179,.181,.0022,.0005,n=8,x=.097*math.cos(t),y=.097*math.sin(t))
    # Graphic frame, recessed lettering field and four corner studs.
    for sign in (-1,1):
        slab('iron',-.389,.012,.007,.013,.047,sign*.091,.009)
        slab('lip',-.382,.005,.007,.004,.042,sign*.104,.0035)
        slab('olive',-.38,.003,.007,.003,.040,sign*.106,.002)
        for z in (-.365,-.012):
            for y in (-.018,.032):
                slab('iron',z-.005,z+.005,y,.003,.005,sign*.11,.002)
        for j in range(3):
            slab('dark',-.426+j*.02,-.414+j*.02,-.037,.006,.02,sign*.086,.003)
    mesh('Livery','badge',[(-.1094,-.024,-.346),(-.1094,-.024,-.031),
         (-.1094,.038,-.031),(-.1094,.038,-.346)],[(0,1,2,3)],[(0,0),(1,0),(1,1),(0,1)])
    slab('dark',-.362,-.273,-.053,.014,.014,-.085)
    for z in (-.343,-.31): slab('amber',z,z+.022,-.053,.004,.005,-.1,.003)
    # Rounded rectangular silhouette above the shell, small status jewel.
    for z,r,h in [(-.703,.024,.021),(-.104,.032,.023)]:
        slab('iron',z-.027,z+.026,.109,.039,.011,bevel=.006)
        sweep('iron',[(z-.011,r),(z+.011,r),(z+.014,r-.004),
            (z+.014,r-.009),(z+.01,r-.011),(z-.011,r-.011),(z-.011,r)],
            y=.142,power=.46,aspect=h/r,n=24,name='Window')
        for s in (-1,1): slab('dark',z-.011,z+.01,.12,.005,.012,s*(r-.006))
    slab('band',-.706,-.697,.134,.0022,.008)
    slab('iron',-.444,-.36,.108,.036,.017,bevel=.008)
    slab('dark',-.428,-.377,.108,.006,.011,-.037)
    slab('signal',-.42,-.385,.108,.002,.006,-.044,.001)
    slab('iron',-.45,-.432,-.126,.013,.047)
    slab('iron',-.449,-.25,-.17,.014,.008)
    slab('iron',-.307,-.18,-.265,.042,.012)
    for i in range(4): slab('iron',-.246,-.184,-.189-i*.019,.038,.004)
    slab('lip',-.399,-.109,.103,.002,.001,-.031,.001)

part='Panel'
slab('iron',-.585,-.455,-.089,.054,.018)
slab('band',-.49,-.472,-.09,.055,.006)
for part in ('Round','Flight'):
    sweep('olive',[(-.205,.001),(-.185,.031),(-.15,.047),(.118,.047),(.125,.042),(.125,.001)],n=20)
    wrap('band',-.124,-.099,.048,n=20)
    wrap('dark',-.153,-.14,.0475,n=20)
    wrap('lip',-.089,-.085,.048,.001,n=20)
    wrap('iron',.065,.13,.051,n=20)
    wrap('dark',.13,.14,.043,n=16)
    wrap('amber',.14,.143,.021,n=12)
    if part=='Round':
        for i in range(8):
            t=math.pi*i/4
            slab('iron',.01,.102,.046*math.sin(t),.004,.004,.046*math.cos(t))
# Sculpt a broader left palm around the new silhouette. Keep thumb and index separate.
with bpy.data.libraries.load(str(root/'art-source/taiga.blend'), link=False) as (_,lib):
    lib.collections=['Left','Thumb','Right','Press']
for key, source in zip(('Left','Thumb','Right','Press'),lib.collections):
    for obj in list(source.objects):
        obj.data.materials[0]=paints[obj.active_material.name.split('.')[0]]
        for v in obj.data.vertices:
            if key in ('Left','Thumb'):
                v.co.x*=1.32
                v.co.z*=1.19
                if key=='Thumb': v.co.x-=.012
            if key=='Press':
                v.co.y+=.439
                v.co.z-=.054
        obj.location={'Left':(-.121,.476,-.092),'Thumb':(-.121,.476,-.092),
                      'Right':(.082,.166,-.131),'Press':(0,0,0)}[key]
        obj.data.update()
        groups[key].objects.link(obj)
        source.objects.unlink(obj)
    bpy.data.collections.remove(source)

def bake(part):
    peers={'Thumb':['Left','Thumb'],'Left':['Left','Thumb'],'Right':['Right','Press'],'Press':['Right','Press']}
    vertices, faces=[],[]
    for name in peers.get(part,[part]):
        for obj in groups[name].objects:
            base=len(vertices)
            vertices.extend(v.co+obj.location for v in obj.data.vertices)
            faces.extend([base+i for i in f.vertices] for f in obj.data.polygons)
    return BVHTree.FromPolygons(vertices,faces)

def pack(key):
    tree=bake(key)
    buffers={}
    for obj in groups[key].objects:
        data=obj.data
        paint=obj.active_material.name.split(' ')[1]
        vertices,indices,shade=buffers.setdefault(paint,[bytearray(),bytearray(),bytearray()])
        data.calc_loop_triangles()
        lookup={}
        for tri in data.loop_triangles:
            for loop in tri.loops:
                v=data.vertices[data.loops[loop].vertex_index]
                n=data.corner_normals[loop].vector if data.polygons[tri.polygon_index].use_smooth is False else v.normal
                uv=data.uv_layers.active.data[loop].uv
                x,y,z=v.co
                packed=struct.pack('<8h',*(round(a*32000) for a in (x,z,-y,n.x,n.z,-n.y,*uv)))
                if packed not in lookup:
                    lookup[packed]=len(vertices)//16
                    vertices.extend(packed)
                    shade.append(255 if paint in ('badge','signal','amber') or key=='World' else occlusion(v.co+obj.location,n,tree))
                indices.extend(struct.pack('<H',lookup[packed]))
    print(key,sum(len(b[1])//6 for b in buffers.values()),'triangles')
    return {k:[base64.b64encode(v).decode('ascii') for v in values] for k,values in buffers.items()}

def occlusion(at,n,tree):
    u=n.orthogonal().normalized()
    w=n.cross(u)
    amount=0
    for i in range(16):
        t=i*2.39996323
        r=math.sqrt((i+.5)/16)
        d=u*(math.cos(t)*r)+w*(math.sin(t)*r)+n*math.sqrt(1-r*r)
        dist=tree.ray_cast(at+n*.0006,d,.065)[3]
        if dist is not None: amount+=(1-dist/.065)**1.4
    return round(255*max(.29,1-1.28*amount/16))

asset={k:pack(k) for k in groups}
for k in ('World','Flight','Round'):
    groups[k].hide_viewport=groups[k].hide_render=True
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art-source/grom.blend'),compress=True)
(root/'src/assets/grom.js').write_text('// Generated by scripts/build-grom.py\nForestHunter.assets.grom='+
    json.dumps(asset,separators=(',',':'))+';\n',encoding='utf8')
