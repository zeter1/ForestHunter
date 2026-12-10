"""QA-only sleeve UV repair; never overwrites production assets.
Blender --background --factory-startup --threads 1 --python-exit-code 1 --python scripts/prototype-view-sleeve-uv.py
"""
from pathlib import Path
import bpy
import json
import math
from collections import Counter
from hashlib import sha256

root = Path(__file__).resolve().parents[1]
src = root / 'art-source/field-sleeve.blend'
old_export = root / 'src/assets/view-sleeve.js'
out = root / 'qa-output/view-sleeve-uv-candidate-20261209'
out.mkdir(parents=True, exist_ok=True)
def digest(p):
    return sha256(p.read_bytes()).hexdigest()
original_hashes = {str(p.relative_to(root)): digest(p) for p in (src, old_export)}
bpy.ops.wm.open_mainfile(filepath=str(src))
objects = [o for o in bpy.context.scene.objects if o.type == 'MESH']
assert len(objects) == 1, 'Unexpected source topology'
m = objects[0].data
uv = m.uv_layers.active
assert uv is not None
caps = [p for p in m.polygons if len(p.vertices) > 4]
assert len(caps) == 2 and all(len(p.vertices) == 24 for p in caps)
# Preserve surface UVs exactly: original fabric is a tiled material, not
# a unique baked atlas. Planar cap islands intentionally reuse that tile.
# Unique atlas packing is a future task if baked texture maps are introduced.
for poly in caps:
    xs = [m.vertices[i].co.x for i in poly.vertices]
    zs = [m.vertices[i].co.z for i in poly.vertices]
    cx, cz = (min(xs)+max(xs))/2, (min(zs)+max(zs))/2
    scale = .9/max(max(xs)-min(xs), max(zs)-min(zs))
    for li in poly.loop_indices:
        v = m.vertices[m.loops[li].vertex_index].co
        uv.data[li].uv = (.5+(v.x-cx)*scale, .5+(v.z-cz)*scale)
m.update()
m.calc_loop_triangles()
positions, normals, uvs = [], [], []
def three(v):
    return (v.x,v.z,-v.y)
for tri in m.loop_triangles:
    for li in tri.loops:
        positions.extend(round(x,6) for x in three(m.vertices[m.loops[li].vertex_index].co))
        normals.extend(round(x,6) for x in three(m.corner_normals[li].vector))
        uvs.extend(round(x,6) for x in uv.data[li].uv)
data = dict(position=positions, normal=normals, uv=uvs)
source_data = json.loads(old_export.read_text(encoding='utf-8').split('ForestHunter.assets.viewSleeve=',1)[1].rstrip(';\n\r'))
assert positions == source_data['position'], 'Source geometry differs from current export'
assert normals == source_data['normal'], 'Source normals differ from current export'
def uv_degenerate(values):
    return sum(abs((values[i+2]-values[i])*(values[i+5]-values[i+1]) -
                   (values[i+4]-values[i])*(values[i+3]-values[i+1])) < 1e-10
               for i in range(0,len(values),6))
cap_faces = {p.index for p in caps}
side_equal = all(uvs[i*6:i*6+6] == source_data['uv'][i*6:i*6+6]
                 for i,t in enumerate(m.loop_triangles) if t.polygon_index not in cap_faces)
edge_counts = Counter(tuple(sorted((p.vertices[i],p.vertices[(i+1)%len(p.vertices)])))
                      for p in m.polygons for i in range(len(p.vertices)))
report = dict(triangles=len(m.loop_triangles), vertices=len(m.vertices),
              polygons=len(m.polygons), boundary_edges=sum(v==1 for v in edge_counts.values()),
              nonmanifold_edges=sum(v!=2 for v in edge_counts.values()),
              degenerate_uv_before=uv_degenerate(source_data['uv']),
              degenerate_uv_after=uv_degenerate(uvs), side_uv_identical=side_equal,
              positions_identical=True, normals_identical=True,
              tiled_cap_overlap_intentional=True, source_hashes=original_hashes)
assert report['degenerate_uv_after'] == 0 and side_equal
assert report['nonmanifold_edges'] == 0
assert all(math.isfinite(x) for a in data.values() for x in a)
assert all(0 <= x <= 1 for x in uvs)
assert len(m.loop_triangles)==1004
(out/'view-sleeve-candidate.js').write_text('// QA-only candidate; not loaded by index.html.\n(globalThis.ForestHunter??={}).assets??={};\nForestHunter.assets.viewSleeve='+json.dumps(data,separators=(',',':'))+';\n',encoding='utf-8')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'field-sleeve-uv-candidate.blend'))
assert all(digest(root/p)==h for p,h in original_hashes.items())
report['source_unchanged'] = True
(out/'audit.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report))
