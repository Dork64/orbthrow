"""Generate Orbthrow duel props. Blender 5.3 -b --factory-startup -P duel_models.py
Optional -- compile [hero ...] compiles all or only the specified heroes.
"""
import math
import subprocess
import sys
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector as V

root = Path(__file__).resolve().parents[2]
game = root.parents[2] / "game"
models = root / "models/orbthrow/duel"
materials = root / "materials/orbthrow/duel"
models.mkdir(parents=True, exist_ok=True)
materials.mkdir(parents=True, exist_ok=True)
args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
compile_assets = "compile" in args
selected = set(args) - {"compile"}
palettes = {
    "queenofpain": "270f34 841749 ed266b ff7bab fff4de e8ad51",
    "faceless_void": "191538 50278b 9662f4 47ebca e6fff6 fbb962",
    "bloodseeker": "300e20 8e1120 ee2326 ff6743 fff1cf c79164",
    "drow_ranger": "101938 18427e 268ddf 59eaff f6ffff a4badf",
    "luna": "101336 323078 6151de 7fbaff f6ffff ffd27c",
}
doc = """<!-- kv3 encoding:text:version{e21c7f3c-8a33-41c5-9977-a76d3a32aa0d} format:modeldoc32:version{c5dcef98-b629-46ab-88e3-a17c005c935e} -->
{
 rootNode = {
  _class = "RootNode"
  children = [
   { _class = "RenderMeshList"
     children = [
      { _class = "RenderMeshFile"
        name = "NAME"
        filename = "models/orbthrow/duel/NAME.fbx"
        import_scale = 0.01
      },
     ]
   },
   { _class = "MaterialGroupList"
     children = [
      { _class = "DefaultMaterialGroup"
        use_global_default = true
        global_default_material = "materials/orbthrow/duel/HERO.vmat"
      },
     ]
   },
  ]
 }
}
"""
def compile_one(path):
    if not compile_assets:
        return
    target = game / "dota_addons" / root.name / (str(path.relative_to(root)) + "_c")
    proc = subprocess.run([str(game / "bin/win64/resourcecompiler.exe"), "-game",
                           str(game / "dota"), "-i", str(path), "-f"],
                          cwd=models, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    log = proc.stdout.decode(errors="replace")
    if proc.returncode or not target.exists() or target.stat().st_size < 100 or target.stat().st_mtime < path.stat().st_mtime - 2:
        raise RuntimeError(log[-1800:])
    for line in log.splitlines():
        if "warning" in line.lower() or "error" in line.lower():
            print(line[:200])
    print("compiled", target.name, target.stat().st_size)

def palette(hero):
    if selected and hero not in selected:
        return
    colors = [bytes.fromhex(c) for c in palettes[hero].split()]
    img = bpy.data.images.new(hero, width=256, height=64, alpha=False)
    pixels = []
    for y in range(64):
        for x in range(256):
            rgb = colors[min(5, x // 42)]
            pixels.extend([v / 255 * (.68 + .32 * y / 63) for v in rgb] + [1])
    img.pixels[:] = pixels
    img.filepath_raw = str(materials / (hero + ".png"))
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    path = materials / (hero + ".vmat")
    path.write_text('Layer0\n{\n    shader "hero.vfx"\n    TextureColor "materials/orbthrow/duel/' + hero + '.png"\n}\n')
    compile_one(path)

verts, faces, shades = [], [], []
Z = V((0,0,1))
def polar(a, r, z=0):
    a = math.radians(a)
    return V((r*math.cos(a),r*math.sin(a),z))

def solid(rings, color):
    n = len(rings[0])
    start = len(verts)
    def face(indices, c):
        faces.append(tuple(indices))
        shades.append(c)
    face(reversed(range(start,start+n)),color)
    for k,ring in enumerate(rings):
        verts.extend(ring)
        if k:
            for j in range(n):
                i = start + (k-1)*n
                a,b = i+j, i+(j+1)%n
                face((a,b,b+n,a+n),color)
    face(range(len(verts)-n,len(verts)),color)

def tube(points, widths, color, n=8, flat=1):
    p = list(map(V,points))
    rings = []
    side = None
    for i,pt in enumerate(p):
        axis = (p[min(i+1,len(p)-1)] - p[max(i-1,0)]).normalized()
        if side is None:
            side = Z if abs(axis.z)<.92 else V((0,1,0))
        side = (side - axis*axis.dot(side)).normalized()
        cross = axis.cross(side)
        r = widths[i] if isinstance(widths,(list,tuple)) else widths
        rings.append([pt+r*(side*t.x*flat+cross*t.y) for t in (polar(j*360/n,1) for j in range(n))])
    solid(rings,color)

def gem(center, radii, color, n=8):
    x,y,z = radii
    solid([[V(center)+V((x*p.x,y*p.y,z*h)) for p in (polar(i*360/n,s) for i in range(n))]
           for h,s in [(-1,.18),(-.52,.83),(.1,1),(.72,.68),(1,.24)]],color)

def arc(radius,z,start,end,width,color,offset=(0,0,0),tilt=0):
    steps = math.ceil(abs(end-start)/12)
    path = []
    for i in range(steps+1):
        p = polar(start+(end-start)*i/steps,radius,z)
        p.z += p.y*tilt
        path.append(p+V(offset))
    tube(path,width,color)

def save(hero,key):
    if selected and hero not in selected:
        verts.clear()
        faces.clear()
        shades.clear()
        return
    name = hero+"_"+key
    mesh = bpy.data.meshes.new(name)
    floor = min(v.z for v in verts)
    radius = max(math.hypot(v.x,v.y) for v in verts)
    scale = 62/radius
    mesh.from_pydata([((v.x*scale),(v.y*scale),(v.z-floor)*scale) for v in verts],[],faces)
    assert not mesh.validate(), name
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    uv = mesh.uv_layers.new()
    for f,c in zip(mesh.polygons,shades):
        assert f.area > 1e-6
        u = f.normal.orthogonal().normalized()
        v = f.normal.cross(u)
        coords = [mesh.vertices[i].co for i in f.vertices]
        size = max((x-f.center).length for x in coords)
        for i,x in zip(f.loop_indices,coords):
            d = (x-f.center)/size
            uv.data[i].uv = ((21+42*c+14*d.dot(u))/256,.5+.39*d.dot(v))
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.fbx(filepath=str(models/(name+".fbx")),use_selection=True,
                             axis_forward="-Y",axis_up="Z",bake_anim=False)
    print(name,len(mesh.loop_triangles),round(obj.dimensions.z,1))
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(mesh)
    path = models/(name+".vmdl")
    path.write_text(doc.replace("NAME",name).replace("HERO",hero))
    compile_one(path)
    verts.clear()
    faces.clear()
    shades.clear()

bpy.ops.object.select_all(action="DESELECT")
sides = (-1,1)
hero = "queenofpain"
palette(hero)
# Suture blade and looped thread.
tube([(-41,-23,2),(-2,0,25),(11,8,33)],[.4,13,6],3,4)
tube([(-39,-22,4),(-2,0,33),(10,8,37)],[.3,4,2],4,4)
tube([(6,5,30),(36,22,47)],5,0)
tube([(16,-11,35),(6,5,30),(-8,18,31)],[1,6,1],5)
gem((36,22,47),(8,8,8),2)
tube([(37,22,46),(47,7,32),(43,-20,19),(21,-33,14),(-6,-27,12),(-8,-9,10),
      (5,-8,8),(12,-23,6),(0,-38,3),(-29,-39,3)],2.4,2)
save(hero,"q")
# Swept razor wings.
for s in sides:
    tube([(0,-12,8),(20*s,6,36),(43*s,14,48),(60*s,2,49)],[5,7,5,.3],0)
    for i in range(4):
        x = 10+9*i
        tube([(x*s,6,23+6*i),((x+14)*s,-8,20+6*i),((x+19)*s,-31,5+7*i)],
             [5,10,.4],(1,2,3,4)[i],4,.52)
gem((0,-10,12),(8,7,12),5)
save(hero,"w")
# Ribbed corset.
gem((0,0,35),(18,16,19),4)
for i in range(4):
    r = 24+abs(1-i)*8
    for s in sides:
        tube([(0,r*.6,10+14*i),(s*r*.77,r*.43,9+14*i),(s*r,0,8+14*i),
              (s*r*.75,-r*.55,6+14*i),(s*6,-r*.68,2+14*i)],[4,6,5,4,.5],(1,2,2,3)[i],6)
tube([(0,17,1),(0,17,64)],4,5)
save(hero,"e")
# Sound plates curl up around the crest.
for i in range(-4,5):
    h = 43-abs(i)*6
    x = i*13
    tube([(x,-25,0),(x,-7,h*.72),(x,12,h),(x,27,h*.72)],
         [3,8,7,.35],3 if i==0 else 2 if abs(i)<3 else 1,5)
    tube([(x,4,0),(x,24,5),(x,32,h*.42)],[6,7,.35],3,4)
tube([(i*13,12,49-abs(i)*6) for i in range(-4,5)],3,4)
save(hero,"r")

hero = "faceless_void"
palette(hero)
# Reassembled time shards.
for i in range(8):
    a = 45*i
    tube([polar(a,17,5),polar(a+13,32,24),polar(a+33,39,42+13*(i%3))],
         [3,12,.5],1+i%3,5)
    gem(polar(a+25,46,22+i%3*8),(4,4,8),3)
gem((0,0,23),(17,17,22),4)
arc(42,19,15,305,2,5,tilt=.25)
save(hero,"q")
# Two interlocking dials, knuckles and boot.
for s in sides:
    center = V((24*s,0,23))
    arc(29,0,0,360,4,2 if s==1 else 3,center,.46*s)
    for a in range(0,360,45):
        p = polar(a,29)
        p.z += p.y*.46*s
        tube([center+p*.82,center+p*1.23],2,5,4)
for i in range(4):
    gem((-36+i*8,6,28),(4,8,7),4)
gem((-24,-4,23),(14,7,9),1)
gem((24,7,28),(9,12,5),4)
gem((24,-10,21),(7,5,4),4)
save(hero,"w")
# Gauntlet punching through a vertical rift.
tube([(0,27,30),(0,-9,32)],[13,21],1)
for i in range(4):
    x = -21+i*14
    gem((x,-17,35),(8,15,14),2)
    gem((x,-25,40),(6,9,7),3)
gem((21,-10,21),(11,18,8),5)
for s in sides:
    tube([(0,24,0),(s*33,22,17),(s*28,20,43),(0,24,67)],[1,7,6,.4],3,5)
    tube([(s*24,23,38),(s*46,7,55)],[7,.5],2,4)
save(hero,"e")
# Clock face broken into four lifted quarters.
for i in range(4):
    a = i*90
    arc(45,12+i*4,a-34,a+34,5,2)
    tube([polar(a,28,12+i*4),polar(a,45,20+i*4),polar(a,56,40+i*4)],[4,9,.5],3,4)
    for b in (-22,22):
        tube([polar(a+b,36,12+i*4),polar(a+b,49,12+i*4)],2,5)
for a,r in [(36,41),(145,27)]:
    tube([(0,0,23),polar(a,r*.7,32),polar(a,r,36)],[3,5,.5],4,4)
gem((0,0,20),(11,11,15),1)
save(hero,"r")

hero = "bloodseeker"
palette(hero)
# Double heart in a bone cage.
for s in sides:
    for x in (-7,7):
        gem((s*18+x,0,35+6*s),(12,14,13),2)
    tube([(s*18,0,34+6*s),(s*14,-2,8+6*s)],[17,.5],2,8)
    for i in range(3):
        tube([(0,15,10+i*13),(s*31,12,14+i*13),(s*43,-2,19+i*13),
              (s*31,-20,17+i*13),(s*15,-22,13+i*13)],[4,5,6,4,.4],5 if i==0 else 4)
save(hero,"q")
# Twin jaws.
for s in sides:
    arc(47,6,s*90-69,s*90+69,7,1)
    for i in range(-3,4):
        a = s*90+i*22
        tube([polar(a,47,5),polar(a,45,16),polar(a,31,25+abs(i)*5)],
             [7,6,.4],4 if abs(i)==3 else 5,6)
        gem(polar(a,50,12),(4,4,5),2)
save(hero,"w")
# Fanged hunting mask and heartbeat.
for s in sides:
    tube([(s*4,-18,20),(s*21,0,27),(s*37,24,46)],[6,17,.4],1,5)
    tube([(s*7,-13,32),(s*23,-6,39),(s*38,4,39)],[1,5,.35],3,4)
    tube([(s*17,-12,23),(s*19,-24,14),(s*12,-31,1)],[7,5,.3],4)
    tube([(s*8,0,39),(s*22,20,60)],[6,.4],2,4)
tube([(-51,-25,32),(-20,-25,32),(-9,-25,40),(0,-25,21),(8,-25,51),
      (17,-25,32),(51,-25,32)],1.9,3,5)
save(hero,"e")
# Blood siphon.
gem((0,0,25),(23,23,24),0)
for i in range(5):
    a = i*72
    tube([polar(a,10,3),polar(a+28,25,17),polar(a+55,24,35),polar(a+93,7,51)],
         [2,8,7,.4],2 if i%2 else 1)
    gem(polar(a+35,32,17),(5,5,7),3)
for i in range(3):
    gem((-27-i*12,0,17-i*4),(11-i*2,9-i*2,10-i*2),2)
save(hero,"r")

hero = "drow_ranger"
palette(hero)
# Three inward-leaning ice jaws.
for i in range(3):
    a = 90+i*120
    h = 70 if i==0 else 51
    tube([polar(a,36,0),polar(a,40,13),polar(a,31,h*.68)],[11,16,10],2,6)
    tube([polar(a,31,h*.68),polar(a,15,h)],[10,.4],4,6)
    for s in sides:
        tube([polar(a+s*15,38,1),polar(a+s*26,44,26)],[8,.3],3,5)
save(hero,"q")
# Fan of overlapping ice feathers.
arc(41,8,7,173,5,1)
for i in range(-4,5):
    a = 90+i*20
    h = 65-abs(i)*9
    tube([polar(a,32,1),polar(a,43,h*.5),polar(a+9,49,h)],
         [4,10,.4],2+i%2,4)
    tube([polar(a,29,1),polar(a,35,h*.45),polar(a+9,49,h)],[2,2,.25],4,4)
save(hero,"w")
# Folding bow with converging arrowheads.
for s in sides:
    for i in range(2):
        tube([(0,-17,12),(s*20,-8,17+i*9),(s*(47+i*9),-20,21+i*12),
              (s*(44+i*9),-34,28+i*14)],[4,6,4,.4],1+i,5)
    tube([(s*53,-34,42),(0,-39,18)],1.2,5)
for i in range(-1,2):
    tube([(i*40,-29,22),(i*17,20,25)],[2,3],3)
    tube([(i*20,14,25),(i*15,23,26),(i*4,46,28)],[3,10,.4],4,4,.5)
save(hero,"e")
# Split scope with sliding rails.
for s in sides:
    arc(34,24,90*s-66,90*s+66,4,3,tilt=.46)
    tube([(s*12,0,24),(s*48,0,24)],[2,5],1,4)
    for y in sides:
        tube([(s*49,y*19,24+y*9),(s*39,y*16,24+y*7),(s*35,0,24)],[2,6,4],5,5)
    tube([(0,s*32,24+s*15),(0,s*14,24+s*6)],[4,.3],4,4)
gem((0,0,24),(6,6,8),4)
save(hero,"r")

hero = "luna"
palette(hero)
# Silver pin through a dark shadow.
gem((0,-7,4),(25,42,4),0)
tube([(0,-14,0),(0,-10,25),(0,8,89)],[.4,6,4],4,6)
tube([(-33,13,108),(-28,9,83),(-16,6,70),(0,5,66),(16,6,70),(28,9,83),(33,13,108)],
     [.4,7,10,12,10,7,.4],3,5)
gem((0,3,69),(9,8,11),5)
save(hero,"q")
# Three-tooth rotary blade.
arc(28,16,0,360,7,1)
arc(19,16,0,360,3,5)
for i in range(3):
    a = i*120
    tube([polar(a-35,20,16),polar(a,35,18),polar(a+34,48,20),polar(a+58,55,26)],
         [5,14,8,.35],4,5,.55)
    tube([polar(a,24,23),polar(a+31,40,27),polar(a+45,48,28)],[4,5,.3],3,4)
save(hero,"w")
# Glaive with tapered wake, travelling along +X.
for s in sides:
    tube([(-11,s*37,31),(15,s*29,25),(29,s*16,22),(31,0,19)],
         [.3,7,10,11],4,5)
    tube([(17,s*25,22),(-12,s*17,15),(-51,s*8,6)],[5,4,.3],2,5)
tube([(33,0,17),(-17,0,10),(-61,0,1)],[7,4,.35],3,6)
gem((21,0,23),(12,12,10),5)
save(hero,"e")
# Spectral cat in a low leap. Open ribs leave the silhouette airy.
tube([(-27,0,24),(-15,0,29),(2,0,26),(16,0,28),(25,0,34)],[10,12,8,13,8],1)
gem((31,0,34),(12,12,11),2)
gem((40,0,31),(7,8,5),3)
for s in sides:
    tube([(26,s*7,39),(23,s*11,50)],[5,.3],3,4)
    tube([(35,s*10,39),(40,s*6,36)],[2,.8],5,4)
    tube([(14,s*8,26),(21,s*12,16),(44,s*14,9)],[7,5,3],2)
    gem((44,s*14,8),(7,5,4),3)
    tube([(-22,s*7,25),(-12,s*10,15),(-33,s*12,8),(-40,s*12,3)],[8,6,4,3],2)
    for i in range(3):
        tube([(14-i*8,0,40-i*2),(11-i*8,s*13,32-i*2),(6-i*8,s*10,23-i*2)],[2,3,.4],3)
tube([(-25,0,26),(-42,2,33),(-51,6,47),(-45,12,56),(-36,13,54)],[5,4,3,2,.4],2)
save(hero,"r")
