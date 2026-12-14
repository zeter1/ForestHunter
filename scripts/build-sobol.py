"""Blender -b --factory-startup --python scripts/build-sobol.py
Forest Hunter Sobol, slot 1. Stylised, solid, exterior-only artwork in view space.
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
for key, rgb in dict(olive='51542f', iron='28292a', satin='35383b',
                     lip='bf8352', black='101212', amber='ffad34', cloth='404520', glove='302d29', pad='675832', stitch='c89757').items():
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
    angular=name in ('Sable charcoal','Lichen')
    count = 8 if angular else sides or (8 if small else 24)
    verts, uvs, faces = [], [], []
    def curve(t):
        return math.copysign(abs(t)**power,t)
    for i,(z,y,w,h,*dx) in enumerate(rings):
        for j in range(count):
            angle = 2*math.pi*j/count
            x = curve(math.cos(angle))*w + (dx[0] if dx else 0)
            v = y + curve(math.sin(angle))*h
            if angular:
                u,t=[(1,.55),(.65,1),(-.65,1),(-1,.55),(-1,-.82),(-.86,-1),(.86,-1),(1,-.82)][j]
                x,v=w*u,y+h*t
            verts.append(local(x,-z,v) if turn else local(x,v,z))
            uvs.append((j/count,(z-rings[0][0])/(rings[-1][0]-rings[0][0])))
            if i:
                a = i*count+j
                b = i*count+(j+1)%count
                faces.append((a-count,b-count,b,a))
    for k in (0,len(rings)-1):
        m = len(verts)
        verts.extend(verts[k*count:(k+1)*count])
        uvs.extend((.5+.48*math.cos(j*2*math.pi/count),.5+.48*math.sin(j*2*math.pi/count))
                   for j in range(count))
        faces.append(tuple(range(m,m+count))[::1 if k else -1])
    if angular:
        # Crisp facets and hard corner normals for the illustrated silhouette.
        coords,tex,polys=[],[],[]
        for face in faces:
            polys.append(tuple(range(len(coords),len(coords)+len(face))))
            coords.extend(verts[i] for i in face)
            # A continuous island for the contour map, independent of the bevels.
            if name=='Sable charcoal' and len(face)==4:
                side=face[0]%count in (3,7)
                for i in face:
                    x,depth,height=verts[i]
                    tex.append(((.265-depth)/.378,(height+.024)/.06 if side else .98))
            else:
                tex.extend(uvs[i] for i in face)
        verts,uvs,faces=coords,tex,polys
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

for key in ('Body','Crown','Insert','Right','Left','Cuff','Sleeve','World'):
    groups[key]=bpy.data.collections.new(key)
    scene.collection.children.link(groups[key])

def foil(label,points,weight,sign):
    """Flat, hand-lettered foil. Keep the two sides readable independently."""
    verts,faces=[],[]
    for (z,y),(z1,y1) in zip(points,points[1:]):
        k=weight*.5/math.hypot(y1-y,z1-z)
        dz,dy=(y-y1)*k,(z1-z)*k
        start=len(verts)
        for u,v in [(z+dz,y+dy),(z-dz,y-dy),(z1-dz,y1-dy),(z1+dz,y1+dy)]:
            verts.append(local(sign*.04436,v,u if sign<0 else -.066-u))
        faces.append(tuple(range(start,start+4)))
    mesh=bpy.data.meshes.new(label)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    mesh.uv_layers.new()
    obj=bpy.data.objects.new(label,mesh)
    mesh.materials.append(palette['lip'])
    groups[collection].objects.link(obj)

def signature(sign):
    foil('Copper peaks',[(-.106,-.014),(-.084,.011),(-.060,-.014)],.0024,sign)
    foil('Copper saddle',[(-.078,-.014),(-.060,.003),(-.047,-.014)],.0021,sign)
    foil('Horizon',[(-.081,.002),(-.068,.002)],.00093,sign)
    # СОБОЛЬ, drawn as open paths in the same style as the double peak.
    arc=[(5,9),(4,10),(1,10),(0,9),(0,1),(1,0),(4,0),(5,1)]
    oval=arc+[(5,9)]
    bowl=[(0,5),(4,5),(5,4),(5,1),(4,0),(0,0)]
    for i,points in enumerate([arc,oval,[(5,10),(0,10)]+bowl+[(0,5)],
                               oval,[(0,0),(1,1),(1,10),(5,10),(5,0)],
                               [(0,10)]+bowl+[(0,5)]]):
        foil('Соболь • %d'%i,[(-.042+.0094*i+.00115*u,-.014+.0012*v) for u,v in points],.00122,sign)

# Decorative, closed silhouettes only. All positions are in the game's art space.
for small in (False,True):
    collection='World' if small else 'Crown'
    shell('Sable charcoal','iron',[
        (-.265,.010,.038,.034),(-.254,.011,.044,.040),
        (-.176,.011,.044,.040),(-.173,.010,.044,.039),
        (-.083,.010,.044,.039),(-.080,.011,.044,.040),
        (.098,.011,.044,.040),(.113,.010,.039,.037)],.32)
    trim('Recess','black',0,.009,.111,.117,.033,.026)
    trim('Inset','iron',0,.008,.116,.119,.025,.019)
    trim('Obsidian','black',0,.008,.118,.121,.024,.018)
    trim('Crest','black',0,.051,.048,.079,.028,.007)
    trim('Amber stroke','amber',0,.056,.079,.081,.009,.003)
    trim('Amber crest','black',0,.057,-.203,-.178,.008,.011)
    trim('Amber','amber',0,.063,-.178,-.176,.005,.004)
    for sign in (-1,1):
        trim('Ear','black',sign*.020,.057,.057,.083,.01,.010)
        trim('Copper pinstripe','lip',sign*.044,-.0205,-.250,.095,.00095,.0011)
        if small:
            continue
        signature(sign)
        for z in (-.236,-.220,-.204,.031,.048,.065,.082):
            shell('Diagonal fluting','black',[
                (-.032,z-.009,.002,.003,.043*sign),
                (-.028,z-.008,.003,.005,.044*sign),
                (.013,z+.007,.003,.005,.044*sign),
                (.016,z+.008,.002,.003,.043*sign)],.48,8,True)
        for a,b in [(-.253,-.176),(-.08,.098)]:
            trim('Satin edge','satin',sign*.044,.033,a,b,.00065,.00065)
            trim('Bevel wear','satin',sign*.0285,.051,a,b,.00062,.00062)
        for z in (-.241,-.213,-.19,-.068,.021,.081):
            trim('Patina','satin',sign*.044,.031,z,z+.003+abs(z)*.013,.00075,.00048)
        for z in (-.17,-.078,-.032):
            trim('Button','iron',sign*.041,-.044,z,z+.012,.004,.009)
        for i in range(4):
            trim('Detail','black',sign*.035,-.054,-.218+i*.012,-.212+i*.012,.003,.004)
    if not small:
        for z in (-.175,-.082):
            trim('Worn edge','satin',0,.051,z-.001,z+.001,.028,.0009)
        trim('Dorsal inset','iron',0,.039,-.172,-.084,.028,.003)
        trim('Dorsal field','black',0,.052,.086,.098,.018,.001)
    collection='World' if small else 'Body'
    shell('Lichen','olive',[(-.25,-.042,.031,.013),(-.237,-.043,.038,.015),
        (-.11,-.046,.042,.019),(-.063,-.050,.043,.023),
        (.097,-.050,.043,.023),(.11,-.048,.038,.019),(.116,-.042,.033,.011)],.38)
    shell('Palm inset','black',[(.049,.057,.033,.045),(.083,.059,.038,.053),
        (.157,.076,.035,.048),(.214,.082,.038,.049)],.52,turn=True)
    shell('Loop','olive',[(-.134,-.102,.009,.006),(-.119,-.119,.010,.007),
        (-.083,-.122,.011,.007),(.022,-.119,.011,.007)],.55)
    trim('Bridge','olive',0,-.131,.056,.107,.011,.007,turn=True)
    if not small:
        for i in range(7):
            trim('Grip texture','black',0,.073,.105+i*.011,.108+i*.011,.037,.045,.58,True)
    collection='World' if small else 'Insert'
    trim('Base','black',0,-.215,.029,.139,.041,.011)
    trim('Binding','lip',0,-.209,.033,.136,.0415,.0014)
    if not small:
        trim('Removable prop','iron',0,.073,.086,.215,.026,.034,.48,True)
        for i in range(4):
            trim('Inset band','black',0,.073,.107+i*.018,.115+i*.018,.028,.034,.55,True)

# Continuous leather finger sweeps, palm gusset and stitched suede overlays.
from mathutils import Vector
def finger(name,points,r,mat='glove',count=10):
    pts=[Vector(p) for p in points]
    verts,faces,uvs=[],[],[]
    normal=Vector((0,1,0))
    for i,pt in enumerate(pts):
        tangent=(pts[min(len(pts)-1,i+1)]-pts[max(0,i-1)]).normalized()
        side=tangent.cross(normal).normalized()
        normal=side.cross(tangent).normalized()
        radius=r*([.83,1,.96,.91,.85,.77,.35][i] if len(pts)==7 else 1)
        for j in range(count):
            angle=2*math.pi*j/count
            verts.append(local(*(pt+radius*(normal*math.cos(angle)+side*math.sin(angle)))))
            uvs.append((j/count,i/len(pts)))
            if i:
                a=i*count+j
                b=i*count+(j+1)%count
                faces.append((a-count,b-count,b,a))
    faces.append(tuple(reversed(range(count))))
    faces.append(tuple(range(len(verts)-count,len(verts))))
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    uv=mesh.uv_layers.new()
    for loop in mesh.loops:
        uv.data[loop.index].uv=uvs[loop.vertex_index]
    for poly in mesh.polygons:
        poly.use_smooth=True
    obj=bpy.data.objects.new(name,mesh)
    obj.data.materials.append(palette[mat])
    groups[collection].objects.link(obj)

small=False
for sign,collection in [(1,'Right'),(-1,'Left')]:
    if sign==1:
        # One continuous thumb-to-wrist contour. Saddle and seams ride on its surface.
        palm=[(-.135,-.006,.003,.004,-.089),(-.129,-.002,.015,.013,-.089),
              (-.108,.006,.022,.021,-.087),(-.085,.018,.024,.023,-.086),
              (-.061,.024,.027,.026,-.085),(-.039,.025,.031,.027,-.083),
              (-.015,.022,.036,.033,-.078),(.001,.018,.044,.043,-.067),
              (.022,.012,.047,.045,-.051),(.044,.002,.040,.041,-.029),
              (.056,-.011,.043,.039,-.018),(.064,-.026,.036,.035,-.005),
              (.069,-.041,.025,.023,-.001)]
        palm=[(z,y+.014*min(1,max(0,(z+.1)/.11)),w*.94,h*.94,x) for z,y,w,h,x in palm]
        for i in (5,3):
            z,y,w,h,x=palm[i]
            palm[i:i+1]=[(z-.004,y-.001,w,h,x),(z,y,w*.92,h*.91,x),(z+.004,y+.001,w,h,x)]
        shell('Thumb and heel','glove',palm,.78,32)
        shell('Web and palm','glove',[(-.123,-.01,.012,.022,.021),
              (-.098,-.018,.021,.047,.022),(-.052,-.021,.025,.057,.024),
              (-.014,-.017,.036,.063,.021),(.003,-.014,.051,.062,.007),
              (.019,.000,.058,.065,-.008),(.035,-.002,.057,.059,-.017),
              (.053,-.007,.045,.047,-.012),(.065,-.013,.034,.033,-.006)],.85,24)
        shell('Thenar seam panel','glove',[(-.048,-.008,.005,.012,-.071),
              (-.036,-.018,.009,.031,-.072),(-.023,-.026,.010,.048,-.071),
              (-.007,-.023,.014,.055,-.069),(.011,-.019,.021,.055,-.063),
              (.032,-.014,.034,.05,-.046),(.047,-.011,.036,.037,-.027)],.82,24)
        finger('Inside welt',[(-.077,-.063,-.019),(-.081,-.041,-.027),
              (-.082,-.022,-.032),(-.083,-.012,-.043)],.0014,'glove',7)
        finger('Dorsal seam',[(-.066,.047,.01),(-.06,.049,.023),(-.052,.043,.035),
                (-.044,.032,.048),(-.042,.016,.057)],.0015,'glove',7)
        # Stitching turns up over the knuckle, towards the cuff.
        ridge=[(-.103,.001,-.127),(-.109,.011,-.109),(-.111,.016,-.097),
               (-.111,.016,-.084),(-.112,.016,-.067)]
        finger('Thumb seam',ridge,.0014,'glove',6)
        for a,b in zip(ridge,ridge[1:]):
            for k in (.02,.55):
                finger('Thread',[Vector(a).lerp(Vector(b),t)-Vector((.001,0,0))
                      for t in (k,k+.28)],.00058,'stitch',5)
        patch=[]
        for i,(z,y,w,h,x) in enumerate(palm[3:13]):
            ht=[.004,.007,.010,.013,.015,.016,.017,.019,.020,.018][i]
            patch.append((z,y+.001,.009,ht,x-w+.005))
        patch.extend([(.027,.025,.010,.018,-.089),(.031,.024,.009,.012,-.084),
                      (.033,.023,.008,.003,-.081)])
        shell('Saddle suede','pad',patch,.67,24)
        for edge in (-1,1):
            line=[(x-.008,y+edge*h*.86,z) for z,y,w,h,x in patch]
            finger('Welt',line,.0018,'glove',6)
            for a,b in zip(line,line[1:]):
                steps=max(1,round((Vector(a)-Vector(b)).length/.007))
                for k in range(steps):
                    finger('Stitch',[Vector(a).lerp(Vector(b),t)-Vector((.0022,edge*.0015,0))
                            for t in (k/steps,(k+.60)/steps)],.00084,'stitch',5)
        # The three digits turn from the far palm around the front. Flattened
        # inner faces, different distal lengths and a shallow crease at each fold.
        for i,(y,f,end,r) in enumerate([(-.023,-.147,-.064,.0215),
                (-.06,-.137,-.061,.0205),(-.089,-.123,-.066,.0164)]):
            finger('Knuckle',[(.018,y+.004,-.048),(.022,y+.002,f+.052),
                (.02,y,f+.023),(.009,y,f+.009),(-.019,y,f+.004),
                (-.048,y,f+.004),(-.069,y,f+.012)],r*1.04,count=16)
            rings=[]
            for t,x,a,b,h in [(0,-.045,.24,.31,0),(.04,-.055,.65,.7,0),
                     (.13,-.064,.98,.98,.01),(.26,-.074,1,1,.04),
                     (.41,-.079,.94,.96,.04),(.46,-.08,.88,.90,.05),
                     (.51,-.08,.94,.95,.05),(.70,-.081,.96,.94,0),
                     (.84,-.081,.93,.91,-.06),(.92,-.081,.79,.77,-.10),
                     (.98,-.08,.46,.42,-.14),(1,-.079,.10,.1,-.15)]:
                rings.append((f+(end-f)*t,y+r*h+.004*t*(i-1),r*a,r*b,x))
            rings=[(z,cy,w*.95,h*.95,x) for z,cy,w,h,x in rings]
            shell('Wrapped digit','glove',rings,.86,20)
            line=[(x-w*.77,cy-h*.72,z) for z,cy,w,h,x in rings[3:-1]]
            finger('Piped edge',line,.0011,'glove',6)
            for a,b in zip(line,line[1:]):
                finger('Thread',[Vector(a).lerp(Vector(b),t)-Vector((.001,0,0))
                    for t in (.1,.51)],.00043,'stitch',5)
        shell('Wrist transition','glove',[(.028,.002,.042,.041,-.028),
            (.045,-.006,.043,.039,-.019),(.060,-.013,.036,.036,-.007),
            (.066,-.022,.028,.025,-.007)],.94,24)
        # Rebase the palm so its pivot coincides with the narrower wrist below the cuff.
        for obj in groups['Right'].objects:
            for v in obj.data.vertices:
                # Tailor the back to the cuff, leaving the seam over the thumb clear.
                x,z,y=v.co
                t=min(1,max(0,(-z-.018)/.05))
                v.co=Vector((x*(1-.09*t),z+.017*t,y+.003*t))+Vector(local(.019,-.041,.009))
            obj.data.update()
        continue
    shell('Palm','glove',[(-.044,.01,.024,.021),(-.030,.013,.037,.033),
        (.008,.012,.041,.039),(.04,.016,.037,.036),(.067,.020,.038,.036),
        (.078,.022,.031,.032)],.78,20,True)
    trim('Cuff','glove',0,.019,.052,.075,.042,.04,.86,True)
    trim('Binding','pad',0,.019,.052,.057,.043,.041,.86,True)
    shell('Suede','pad',[(-.023,.041,.015,.006),(-.008,.046,.026,.008),
        (.027,.048,.029,.008),(.046,.047,.021,.005)],.68,16,True)
    for edge in (-1,1):
        for j in range(7):
            y=.011-j*.008
            finger('Stitch',[(edge*.021,y,.052),(edge*.021,y-.004,.052)],.0011,'stitch',5)
    for i in range(4):
        y=.041-.025*i
        f=-.063+i*.003
        finger('Curled finger',[(sign*.008,y,.006),(sign*.023,y,-.035),
            (sign*.018,y-.003,f+.023),(-sign*.004,y-.005,f),
            (-sign*.061,y-.006,f+.001),(-sign*.078,y-.008,f+.021),
            (-sign*.078,y-.01,f+.051)],.015-i*.0007)
    finger('Thumb',[(.001,.003,.026),(-sign*.021,.014,.032),(-sign*.046,.022,.034),
        (-sign*.067,.024,.016),(-sign*.081,.026,-.008),(-sign*.084,.024,-.045),
        (-sign*.084,.020,-.061)],.019,'pad')
    finger('Thumb welt',[(-sign*.032,.02,.046),(-sign*.053,.026,.046),
        (-sign*.077,.03,.021),(-sign*.096,.03,-.014)],.002,'glove')

collection='Cuff'
shell('Field strap','glove',[(-.013,0,.048,.048),(-.005,0,.056,.055),(.009,0,.058,.056),
      (.026,0,.060,.058),(.03,0,.057,.055)],1,40)
for z in (-.002,.023):
    trim('Rolled welt','glove',0,0,z,z+.003,.061,.061,1)
    for j in range(52):
        a=j*2*math.pi/52
        finger('Topstitch',[(.060*math.cos(t),.059*math.sin(t),z-.002) for t in (a,a+.070)],.00083,'stitch',5)

# A ribbed field jacket, gathered in asymmetric folds behind the strap.
collection='Sleeve'
rings=[(.0,.044),(.019,.05),(.028,.053),(.034,.059),(.039,.065),(.045,.072),
       (.049,.073),(.054,.070),(.059,.060),(.064,.058),(.071,.07),(.082,.076),
       (.099,.072),(.109,.065),(.115,.064),(.132,.072),(.145,.076),(.155,.073),
       (.164,.069),(.177,.077),(.19,.082),(.206,.079),(.224,.073),(.237,.079),
       (.257,.087),(.287,.089),(.31,.09),(.327,.09)]
cloth=shell('Gathered canvas','cloth',[(z,0,w,w) for z,w in rings],1,36)
for v in cloth.data.vertices:
    x,y,z=v.co
    a=math.atan2(z,x)
    t=-y/.327
    mix=min(1,max(0,(t-.07)*12),max(0,(1-t)*6))
    wave=math.sin(2*a+12*t)+.64*math.cos(3*a-8*t)
    bulge=1+mix*(.052*wave+.027*math.cos(6*a+11*t)+.014*math.cos(9*a-16*t))
    v.co=Vector((x*bulge,y+.011*wave*mix,z*bulge))
cloth.data.update()

# Pack positions, normals and UVs for the game's existing signed-short mesh reader.
def encode(data):
    return base64.b64encode(data).decode('ascii')

# Ambient contact is baked offline into the existing optional colour stream.
# Only adjacent fixed surfaces contribute. The moving insert is excluded.
from mathutils.bvhtree import BVHTree
def ambient(group):
    verts,faces=[],[]
    for name in (['Right','Body'] if group=='Right' else [group]):
        off=Vector(local(.012,-.086,.122)) if name=='Right' else Vector()
        for obj in groups[name].objects:
            start=len(verts)
            verts.extend(v.co+off for v in obj.data.vertices)
            faces.extend(tuple(start+i for i in p.vertices) for p in obj.data.polygons)
    tree=BVHTree.FromPolygons(verts,faces)
    off=Vector(local(.012,-.086,.122)) if group=='Right' else Vector()
    dirs=[]
    for j in range(32):
        a=j*2.39996323
        t=(j+.5)/32
        dirs.append(Vector((math.sqrt(t)*math.cos(a),math.sqrt(t)*math.sin(a),math.sqrt(1-t))))
    def contact(v):
        n=v.normal.normalized()
        origin=v.co+off+n*.0006
        rot=Vector((0,0,1)).rotation_difference(n)
        total=0
        for direction in dirs:
            d=tree.ray_cast(origin,rot@direction,.039)[3]
            if d is not None:
                total+=1-d/.039
        return round(255*max(.18,1-total/32)**1.37)
    return contact

asset={}
for group,collection in groups.items():
    buffers={}
    shade={}
    contact=ambient(group) if group in ('Right','Left','Sleeve','Cuff') else None
    for obj in collection.objects:
        mesh=obj.data
        mesh.calc_loop_triangles()
        verts,indices=buffers.setdefault(obj.active_material.name,(bytearray(),bytearray()))
        start=len(verts)//16
        if contact:
            shade.setdefault(obj.active_material.name,bytearray()).extend(contact(v) for v in mesh.vertices)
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
    for key,data in shade.items():
        asset[group][key].append(encode(data))
    print(group,sum(len(i)//6 for v,i in buffers.values()),'triangles')
# Pose the editable preview after packing. Game animation uses local mesh data.
for key in ('World','Left'):
    groups[key].hide_viewport=groups[key].hide_render=True
for obj in groups['Right'].objects:
    obj.location=local(.012,-.086,.122)
for obj in [*groups['Cuff'].objects,*groups['Sleeve'].objects]:
    obj.location=local(.018,-.151,.146) if obj.users_collection[0].name=='Cuff' else local(.012,-.144,.141)
    obj.rotation_mode='QUATERNION'
    obj.rotation_quaternion=Vector(local(0,0,1)).rotation_difference(Vector(local(.5,-.6,.38)).normalized())
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active
            space.shading.color_type='MATERIAL'
            space.overlay.show_overlays=False
            space.region_3d.view_distance=.69
            space.region_3d.view_location=local(0,-.071,-.042)
            space.region_3d.view_rotation=Vector((.85,.64,-.25)).to_track_quat('-Z','Y')

bpy.ops.wm.save_as_mainfile(filepath=str(root/'art-source/sobol.blend'),compress=True)
(root/'src/assets/sobol.js').write_text('// Generated by scripts/build-sobol.py\nForestHunter.assets.sobol='+
        json.dumps(asset,separators=(',',':'))+';\n',encoding='utf8')

