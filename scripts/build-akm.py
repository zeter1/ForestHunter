"""Blender -b --factory-startup --python scripts/build-akm.py
Forest Hunter slot 4. Stylised, solid, exterior-only artwork in view space.
The collection names are shared with weapon-visual.js. No runtime loader.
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
scene = bpy.context.scene
groups = {}
palette = {}
for key, rgb in dict(chestnut='883f24', iron='28292a', satin='35383b',
                     lip='5e5c54', black='101212', amber='dda571', glove='383723', pad='55523a', stitch='92835a').items():
    mat = bpy.data.materials.new(key)
    mat.diffuse_color = [(int(rgb[i:i+2],16)/255)**2.2 for i in (0,2,4)] + [1]
    mat.metallic = .42 if key in ('iron','satin','lip') else 0
    mat.roughness = .48
    palette[key] = mat

def local(x,y,z):
    return (x,-z,y)

def shell(name, material, rings, power=.46, sides=None, turn=False, group=None):
    """Sweep a soft rectangular or oval silhouette. Split cap normals."""
    key = group or collection
    count = sides or (8 if small else 24)
    verts, uvs, faces = [], [], []
    def curve(t):
        return math.copysign(abs(t)**power,t)
    for i,(z,y,w,h,*dx) in enumerate(rings):
        for j in range(count):
            angle = 2*math.pi*j/count
            x = curve(math.cos(angle))*w + (dx[0] if dx else 0)
            v = y + curve(math.sin(angle))*h
            verts.append(local(x,-z,v) if turn else local(x,v,z))
            uvs.append((j/count,(z-rings[0][0])/(rings[-1][0]-rings[0][0])))
            if i:
                a = i*count+j
                b = i*count+(j+1)%count
                faces.append((a-count,b-count,b,a))
    for k in (0,len(rings)-1):
        m = len(verts)
        verts.extend(verts[k*count:(k+1)*count])
        uvs.extend(uvs[k*count:(k+1)*count])
        faces.append(tuple(range(m,m+count))[::1 if k else -1])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    uv = mesh.uv_layers.new()
    for loop in mesh.loops:
        uv.data[loop.index].uv = uvs[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name,mesh)
    obj.data.materials.append(palette[material])
    groups[key].objects.link(obj)
    return obj

def trim(name,mat,x,y,a,b,w,h,p=.42,turn=False,group=None):
    bevel = min(.004,(b-a)*.15,min(w,h)*.3)
    shell(name,mat,[(a,y,w*.89,h*.89,x),(a+bevel,y,w,h,x),
                    (b-bevel,y,w,h,x),(b,y,w*.89,h*.89,x)],p,
          8 if small or min(w,h)<.015 else 16,turn,group)

for key in ('Body','Curve','Wrap','World'):
    groups[key]=bpy.data.collections.new(key)
    scene.collection.children.link(groups[key])
for small in (False,True):
    collection='World' if small else 'Body'
    shell('Front silhouette','iron',[(z,0,r,r) for z,r in
          [(-.805,.026),(-.8,.028),(-.726,.028),(-.722,.022),(-.415,.022)]],1)
    trim('Upper line','satin',0,.043,-.618,-.41,.023,.021,1)
    trim('Crown','iron',0,.028,-.647,-.59,.034,.051,.66)
    trim('Collar','iron',0,.008,-.745,-.698,.033,.036,.84)
    shell('Lower chestnut','chestnut',[(-.514,-.008,.043,.039),(-.494,-.01,.054,.047),
          (-.444,-.012,.059,.052),(-.376,-.011,.058,.048),(-.285,-.011,.055,.05),
          (-.221,-.009,.057,.046),(-.165,-.006,.052,.044)],.73)
    shell('Upper chestnut','chestnut',[(-.498,.054,.034,.018),(-.48,.055,.039,.028),
          (-.444,.057,.042,.03),(-.29,.056,.046,.032),(-.235,.055,.042,.029),
          (-.228,.054,.037,.026)],.89)
    trim('Band','iron',0,.016,-.534,-.497,.055,.065,.63)
    trim('Shoulder','iron',0,.012,-.218,-.148,.058,.067)
    trim('Side planes','iron',0,-.004,-.178,.251,.056,.057,.22)
    shell('Rounded top','satin',[(-.152,.049,.043,.028),(-.14,.052,.053,.037),
          (-.12,.052,.054,.04),(.197,.052,.054,.04),(.23,.05,.052,.037),
          (.246,.045,.045,.029)],.83)
    trim('Rear band','black',0,.001,.244,.269,.055,.058)
    shell('Carved wood','chestnut',[(.26,-.005,.047,.05),(.28,-.007,.048,.052),
          (.312,-.012,.048,.053),(.38,-.022,.048,.054),(.421,-.043,.048,.056),
          (.445,-.057,.048,.06),(.47,-.069,.05,.067),(.548,-.107,.054,.084),
          (.617,-.13,.058,.099),(.645,-.138,.059,.101)],.57)
    trim('End','black',0,-.138,.633,.661,.06,.102)
    shell('Wrap','black',[(.04,.17,.032,.038),(.07,.17,.032,.038),
          (.12,.167,.031,.034),(.182,.188,.035,.038),(.188,.19,.031,.036)],.63,turn=True)
    curve='World' if small else 'Curve'
    profile=[(.043,-.051),(.08,-.05),(.121,-.052),(.18,-.061),(.235,-.077),
             (.296,-.098),(.34,-.122),(.369,-.142)]
    shell('Swept dark accent','iron',[(z,y,.035,.065) for z,y in profile],.34,
          8 if small else 16,True,curve)
    trim('Foot','black',0,-.143,.356,.378,.039,.069,.29,True,curve)
    if small:
        continue
    for side in (-1,1):
        trim('Polished rim','lip',.054*side,.043,-.157,.231,.002,.002,.86)
        trim('Shadow','black',.055*side,.036,-.16,.237,.002,.004)
        trim('Long relief','satin',.056*side,-.013,-.106,-.006,.004,.014,.85)
        trim('Inset','black',.059*side,-.013,-.098,-.013,.002,.009,.8)
        trim('Stamped edge','satin',.056*side,.004,.143,.229,.003,.022)
        for z,y in [(-.156,.017),(-.134,-.036),(-.131,.017),(.054,.01),(.154,.018),(.208,-.008)]:
            trim('Stud','satin',.058*side,y,z-.007,z+.007,.006,.007,.94)
            trim('Glint','lip',.063*side,y+.002,z-.003,z+.003,.001,.001,.76)
        for k in (-.043,-.019,.005,.029,.048):
            shell('Flute','satin',[(z,y+k,.003,.005,side*.035)
                  for z,y in profile[1:]],.7,8,True,curve)
        for z in (-.44,-.379,-.318,-.257):
            trim('Shade','black',.042*side,.035,z-.018,z+.018,.006,.006,.57)
    for z in (-.111,.044,.145):
        trim('Raised arc','satin',0,.052,z,z+.012,.055,.041,.86)
    for z in (-.526,-.739,-.797):
        trim('Soft band','satin',0,0,z,z+.009,.035,.035,.91)
    trim('Rear cut','iron',0,.057,.211,.256,.024,.016)
    for z in (.224,.232,.24,.248):
        trim('Ridge','satin',0,.074,z,z+.004,.019,.002)
    trim('Spine','iron',0,.078,-.237,-.113,.036,.015)
    trim('Highlight','satin',0,.094,-.223,-.142,.022,.003)
    # Three pale conifers inlaid into the visible face of the wood.
    for z,size in [(.32,.54),(.341,.88),(.36,.68)]:
        trim('Trunk','amber',-.0484,z,.02,.036,.0008,.001,.5,True)
        for level in range(3):
            start=.015-.026*size+.011*size*level
            shell('Pine','amber',[(start,z,.0006,.0005,-.0484),
                  (start+.019*size,z,.00065,(.008+level*.002)*size,-.0484)],
                  .33,8,True)
    # Padded near side of the right glove. Its far half is the shared glove mesh.
    shell('Thumb and heel','glove',[(.124,-.082,.008,.01,-.042),(.145,-.079,.02,.018,-.044),
          (.173,-.079,.023,.023,-.046),(.203,-.091,.024,.033,-.043),
          (.222,-.113,.03,.044,-.035),(.242,-.126,.04,.05,-.015),
          (.267,-.138,.061,.048,.025),(.288,-.145,.052,.04,.05),
          (.299,-.148,.026,.023,.072)],.83,16,group='Wrap')
    shell('Suede','pad',[(.145,-.082,.003,.006,-.062),(.161,-.081,.005,.012,-.066),
           (.185,-.085,.005,.011,-.065),(.205,-.098,.004,.014,-.066),
           (.217,-.113,.002,.01,-.065)],.68,10,group='Wrap')
    # Follow the same rounded section as the glove, so the seam hugs the cloth.
    for j in range(6,12):
        def outline(i):
            t=math.pi*i/8
            return (.025-.061*abs(math.cos(t))**.83,
                    -.138+math.copysign(.048*abs(math.sin(t))**.83,math.sin(t)))
        x0,y0=outline(j)
        x1,y1=outline(j+1)
        for t in (.23,.73):
            x=x0+(x1-x0)*t
            y=y0+(y1-y0)*t
            trim('Stitch','stitch',x,y,.265,.269,.0015,.00125,.85,False,'Wrap')
    # Slightly worn contour lines catch the sky in the flat forest light.
    for sign in (-1,1):
        for x,y,za,zb in [(.055,.041,-.133,.209),
                           (.056,-.052,-.128,.221),(.03,.078,-.457,-.265)]:
            trim('Satin edge','lip',sign*x,y,za,zb,.0014,.001,.89)
    trim('Backplate','satin',0,.06,.24,.265,.025,.014)
    for y in (.053,.059,.065):
        trim('Line','iron',0,y,.264,.268,.019,.001)
    trim('Loop','iron',0,.014,.053,.118,.008,.008,.73,True)
    trim('Loop base','iron',0,-.113,.009,.129,.009,.007)

# Pack positions, normals and UVs for the game's existing signed-short mesh reader.
def encode(data):
    return base64.b64encode(data).decode('ascii')

asset={}
for group,collection in groups.items():
    buffers={}
    for obj in collection.objects:
        mesh=obj.data
        mesh.calc_loop_triangles()
        verts,indices=buffers.setdefault(obj.active_material.name,(bytearray(),bytearray()))
        start=len(verts)//16
        uv=[None]*len(mesh.vertices)
        for loop in mesh.loops:
            uv[loop.vertex_index]=mesh.uv_layers.active.data[loop.index].uv
        for v in mesh.vertices:
            x,y,z=v.co
            nx,ny,nz=v.normal
            values=(x,z,-y,nx,nz,-ny,*uv[v.index])
            verts.extend(struct.pack('<8h',*(round(k*32000) for k in values)))
        for tri in mesh.loop_triangles:
            indices.extend(struct.pack('<3H',*(start+i for i in tri.vertices)))
    asset[group]={k:[encode(v),encode(i)] for k,(v,i) in buffers.items()}
    print(group,sum(len(i)//6 for v,i in buffers.values()),'triangles')
groups['World'].hide_viewport=groups['World'].hide_render=True
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art-source/akm.blend'),compress=True)
(root/'src/assets/akm.js').write_text('// Generated by scripts/build-akm.py\nForestHunter.assets.akm='+
        json.dumps(asset,separators=(',',':'))+';\n',encoding='utf8')

