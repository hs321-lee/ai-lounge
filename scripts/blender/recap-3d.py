"""실습 복습 장면 3D 모델 (어텐션 · 양자화 · RAG).

Blender 4.5 LTS에서 실행합니다. 화면 라벨은 그림에 굽지 않고, 카메라 투영 좌표를
JSON으로 내보내 HTML 글자(Pretendard)로 얹습니다.

  blender -b -P scripts/blender/recap-3d.py -- --scene attention --mode still --out DIR
  blender -b -P scripts/blender/recap-3d.py -- --scene rag --mode glb --out assets/ai-specialist

mode
  preview : 마지막 프레임 저해상도 확인용
  still   : 마지막 프레임 1440×1080 투명 PNG + 라벨 좌표 JSON
  glb     : 웹 실시간 3D용 GLB(모델 + 1–FRAMES 애니메이션 + 라벨 기준점 + 곡선 경로)
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
opts = dict(zip(argv[::2], argv[1::2]))
SCENE = opts.get("--scene", "attention")
MODE = opts.get("--mode", "preview")
OUT = opts.get("--out", "/tmp/recap3d")
FRAMES = 120  # 30fps · 4초: 만들어지는 과정 → 정지
os.makedirs(OUT, exist_ok=True)

# tokens.css · lounge.css의 OKLCH 값을 sRGB로 옮긴 색입니다.
HEX = {
    "orange": "#ec6100",       # --l-orange
    "orange_text": "#b03f00",  # --l-orange-text / --story-accent
    "amber": "#f2a635",        # --l-amber
    "soft": "#ffead7",         # --l-orange-soft
    "paper": "#fdfaf6",        # --l-bg
    "cream": "#f6f1e7",        # --story-paper
    "line": "#e8e0d8",         # --l-line
    "beige": "#d6c4ae",        # 기존 도식의 비활성 막대(#c9b9a7)를 조금 밝힌 값
    "ink": "#281c15",          # --l-ink
    "muted": "#645850",        # --l-muted
}

def lin(hex_):
    hex_ = hex_.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(hex_[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)

# ---------------------------------------------------------------- scene setup
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.frame_start, scene.frame_end = 1, FRAMES
scene.render.fps = 30
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 24 if MODE == "preview" else (128 if MODE == "still" else 14)
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.02 if MODE == "still" else 0.06
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.cycles.max_bounces = 6 if MODE == "still" else 3
scene.cycles.diffuse_bounces = 3 if MODE == "still" else 2
scene.cycles.glossy_bounces = 2
scene.cycles.transmission_bounces = 0
scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
scene.render.use_persistent_data = True
FAST = MODE == "glb"  # glTF에는 피부 산란(SSS)이 없으므로 웹용은 빼고 만듭니다.
scene.render.film_transparent = True
scene.view_settings.view_transform = "Standard"  # 브랜드 색을 그대로 유지
scene.view_settings.look = "None"
scene.view_settings.exposure = 0.0
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
res = {"preview": (640, 480), "still": (1440, 1080), "glb": (1440, 1080)}[MODE]
scene.render.resolution_x, scene.render.resolution_y = res
scene.render.resolution_percentage = 100

world = bpy.data.worlds.new("warm")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = lin("#fff4e8")
world.node_tree.nodes["Background"].inputs[1].default_value = 0.55

MATS = {}
def mat(name, color, rough=0.55, coat=0.0, sss=0.0, emission=None):
    key = (name, color, rough, coat)
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.25
    if sss and not FAST:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.4, 0.2, 0.1)
        b.inputs["Subsurface Scale"].default_value = 0.08
    if emission:
        b.inputs["Emission Color"].default_value = lin(emission[0])
        b.inputs["Emission Strength"].default_value = emission[1]
    MATS[key] = m
    return m

M = {
    "orange": mat("orange", HEX["orange"], 0.32, coat=0.6, sss=0.15),
    "orange_deep": mat("orange_deep", HEX["orange_text"], 0.38, coat=0.4),
    "amber": mat("amber", HEX["amber"], 0.4, coat=0.4, sss=0.1),
    "soft": mat("soft", HEX["soft"], 0.6, sss=0.08),
    "paper": mat("paper", HEX["paper"], 0.65, sss=0.05),
    "cream": mat("cream", HEX["cream"], 0.7),
    "beige": mat("beige", HEX["beige"], 0.62),
    "ink": mat("ink", HEX["ink"], 0.5),
    "muted": mat("muted", HEX["muted"], 0.55),
    "line": mat("line", "#e2d3c2", 0.6),
}

def link(obj):
    scene.collection.objects.link(obj)
    return obj

def rounded_box(name, size, loc, material, radius=0.08, origin_bottom=True):
    """둥근 모서리 상자. origin_bottom이면 바닥 중심이 원점이라 높이 애니메이션이 쉽습니다."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z = v.co.z * size[2] + (size[2] / 2 if origin_bottom else 0)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = link(bpy.data.objects.new(name, me))
    obj.location = loc
    bev = obj.modifiers.new("bevel", "BEVEL")
    bev.width = min(radius, min(size) * 0.45)
    bev.segments = 6
    bev.limit_method = "NONE"
    bev.harden_normals = True
    obj.data.materials.append(material)
    return obj

def sphere(name, radius, loc, material):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=loc, segments=64, ring_count=32)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(material)
    return obj

def cylinder(name, radius, depth, loc, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=loc, rotation=rot, vertices=64)
    obj = bpy.context.active_object
    obj.name = name
    bev = obj.modifiers.new("bevel", "BEVEL")
    bev.width = min(0.03, depth * 0.3)
    bev.segments = 4
    bev.harden_normals = True
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(material)
    return obj

def cone(name, r, depth, loc, material, direction):
    bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=0, depth=depth, location=loc, vertices=48)
    obj = bpy.context.active_object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(direction).normalized())
    bpy.ops.object.shade_smooth()
    obj.data.materials.append(material)
    return obj

def tube(name, points, radius, material, handles=None):
    """베지어 곡선 관. points는 (x, y, z) 목록, 각 점에 자동 핸들을 씁니다."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 8
    cu.use_fill_caps = True
    cu.resolution_u = 32
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(points) - 1)
    for bp, co in zip(sp.bezier_points, points):
        bp.co = co
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    obj = link(bpy.data.objects.new(name, cu))
    obj.data.materials.append(material)
    return obj

def text3d(name, body, loc, size, material, extrude=0.04, rot=(math.radians(90), 0, 0)):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.size = size
    cu.extrude = extrude
    cu.bevel_depth = 0.01
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    obj = link(bpy.data.objects.new(name, cu))
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(material)
    return obj

# ------------------------------------------------------------ keyframe helpers
def key(target, path, frame, value, interp="BEZIER", easing="AUTO", index=-1):
    setattr(target, path, value)
    target.keyframe_insert(path, frame=frame, index=index)
    ad = target.animation_data
    if ad and ad.action:
        for fc in ad.action.fcurves:
            if fc.data_path == path:
                for kp in fc.keyframe_points:
                    if abs(kp.co.x - frame) < 0.01:
                        kp.interpolation = interp
                        kp.easing = easing

def pop(obj, start, length=14, final=None):
    """0에서 살짝 넘쳤다가 제자리로: 블렌더의 BACK 보간."""
    final = tuple(final or obj.scale)
    key(obj, "scale", start, (0.0001,) * 3, "BACK", "EASE_OUT")
    key(obj, "scale", start + length, final, "BEZIER")

def grow_z(obj, start, length, final_z):
    key(obj, "scale", start, (1, 1, 0.0001), "BACK", "EASE_OUT")
    key(obj, "scale", start + length, (1, 1, final_z), "BEZIER")

def draw(curve_obj, start, length):
    # 웹에서는 같은 시점에 관을 앞에서부터 그립니다(GLB의 extras로 전달).
    curve_obj["draw"] = [start, length]
    cu = curve_obj.data
    key(cu, "bevel_factor_end", start, 0.0, "SINE", "EASE_IN_OUT")
    key(cu, "bevel_factor_end", start + length, 1.0, "SINE")

def move(obj, frames_values, interp="BEZIER"):
    for f, v in frames_values:
        key(obj, "location", f, v, interp)

# ---------------------------------------------------------------- floor/light
def floor_and_lights(target, cam_loc, lens=50, key_loc=(-6, -6, 9), ortho=None):
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.name = "floor"
    fl.is_shadow_catcher = True

    def area(name, loc, energy, size, color):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.size = size
        ld.color = lin(color)[:3]
        ob = link(bpy.data.objects.new(name, ld))
        ob.location = loc
        ob.rotation_mode = "QUATERNION"
        ob.rotation_quaternion = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")
        return ob

    area("key", key_loc, 1400, 6, "#fff1e2")
    area("fill", (8, -4, 4), 380, 8, "#ffe6d0")
    area("rim", (2, 8, 6), 650, 5, "#ffd2ad")

    cd = bpy.data.cameras.new("cam")
    cd.lens = lens
    if ortho:
        cd.type = "ORTHO"
        cd.ortho_scale = ortho
    cam = link(bpy.data.objects.new("cam", cd))
    cam.location = cam_loc
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (Vector(target) - Vector(cam_loc)).to_track_quat("-Z", "Y")
    scene.camera = cam
    cd.dof.use_dof = False
    return cam

LABELS = {}
def label(name, co):
    LABELS[name] = co

# ============================================================== 1. 어텐션
def build_attention():
    # 문장 "고양이가 창가에서 잠들었다"에서 '잠들었다'(질의)가 앞 단어들을 얼마나 참고하는지.
    weights = [0.62, 0.14, 0.24]  # 설명용 예시 값 · 합계 1
    xs = [-2.5, 0.0, 2.5]
    query = Vector((0.0, 2.6, 4.3))
    sentence = rounded_box("sentence", (7.6, 1.9, 0.14), (0, 0, 0), M["cream"], 0.08)
    pop(sentence, 1, 14)
    for i, (x, w) in enumerate(zip(xs, weights)):
        tile = rounded_box(f"tile{i}", (2.1, 1.45, 0.2), (x, 0, 0.14), M["paper"], 0.1)
        pop(tile, 4 + i * 4, 14)
        h = 3.4 * w
        mat_ = M["orange"] if i == 0 else (M["amber"] if i == 2 else M["beige"])
        pillar = rounded_box(f"pillar{i}", (0.9, 0.9, 1.0), (x, 0.0, 0.34), mat_, 0.14)
        grow_z(pillar, 46 + i * 6, 26, h)
        top = Vector((x, 0.0, 0.34 + h + 0.05))
        # 질의 구에서 각 막대 꼭대기로 내려오는 관심 곡선. 굵기가 곧 비중입니다.
        mid = Vector((x * 0.55, 1.2, max(query.z, top.z) + 0.55))
        arc = tube(f"arc{i}", [query + Vector((x * 0.08, -0.3, -0.25)), mid, top], 0.02 + 0.12 * w,
                   M["orange"] if i == 0 else (M["amber"] if i == 2 else M["beige"]))
        draw(arc, 28 + i * 5, 24)
        label(f"word{i}", (x, -0.95, 0.2))
    q = sphere("query", 0.62, query, M["orange_deep"])
    move(q, [(10, query + Vector((0, 0, 2.4))), (30, query)])
    pop(q, 10, 16)
    ring = tube("ring", [query + Vector((0.85 * math.cos(t), 0.85 * math.sin(t), -0.05)) for t in [k * math.pi / 4 for k in range(8)]], 0.035, M["amber"])
    ring.data.splines[0].use_cyclic_u = True
    pop(ring, 22, 12)
    label("query", (query.x, query.y, query.z + 0.9))
    return floor_and_lights(target=(-0.25, 0.7, 1.95), cam_loc=(2.3, -12.2, 7.0), lens=45)

# ============================================================== 2. 양자화
def build_quantization():
    L, H = 4.8, 2.4            # 실수 0.0→1.0 이 x 길이 L, 높이 H에 대응
    x0 = -L / 2
    ramp_y, step_y = 1.35, -0.95
    me = bpy.data.meshes.new("ramp")
    w = 1.1
    verts = [(x0, ramp_y - w / 2, 0), (x0 + L, ramp_y - w / 2, 0), (x0 + L, ramp_y + w / 2, 0), (x0, ramp_y + w / 2, 0),
             (x0 + L, ramp_y - w / 2, H), (x0 + L, ramp_y + w / 2, H)]
    faces = [(0, 1, 2, 3), (0, 4, 1), (3, 2, 5), (1, 4, 5, 2), (0, 3, 5, 4)]
    me.from_pydata(verts, [], faces)
    me.update()
    ramp = link(bpy.data.objects.new("ramp", me))
    bev = ramp.modifiers.new("bevel", "BEVEL")
    bev.width, bev.segments, bev.harden_normals = 0.05, 5, True
    for p in me.polygons:
        p.use_smooth = True
    ramp.data.materials.append(M["beige"])
    grow_z(ramp, 1, 20, 1.0)
    steps = [(0.0, 0.25, 0), (0.25, 0.75, 1), (0.75, 1.0, 2)]
    for i, (a, b, qv) in enumerate(steps):
        width = L * (b - a) - 0.1
        h = max(0.12, H * qv / 2)
        st = rounded_box(f"step{i}", (width, 1.15, 1.0), (x0 + L * (a + b) / 2, step_y, 0), M["orange"], 0.08)
        grow_z(st, 30 + i * 6, 22, h)
        label(f"step{i}", (x0 + L * (a + b) / 2, step_y - 0.6, h * 0.5))
    values = [0.0, 0.5, 1.0]  # 기존 도식의 예시: 스케일 0.5, 영점 0 → 정수 0, 1, 2
    r = 0.21
    for i, v in enumerate(values):
        qv = round(v / 0.5 + 1e-9)
        start = Vector((x0 + L * v + (0.25 if v == 0 else (-0.25 if v == 1 else 0)), ramp_y, H * max(v, 0.05) + r))
        if v == 0:
            start.z = r + 0.02
        end_h = max(0.12, H * qv / 2)
        end = Vector((start.x, step_y, end_h + r))
        ball = sphere(f"ball{i}", r, start, M["ink"])
        pop(ball, 18 + i * 3, 12)
        t0 = 58 + i * 10
        apex = (start + end) / 2 + Vector((0, 0, 1.0))
        move(ball, [(t0, start), (t0 + 9, apex), (t0 + 18, end)], "SINE")
        # 원래 실수 자리를 작은 점으로 남겨 "어디에서 어디로" 옮겼는지 보이게 합니다.
        ghost = sphere(f"ghost{i}", 0.1, start - Vector((0, 0, r - 0.04)), M["muted"])
        pop(ghost, t0 + 2, 8)
        label(f"real{i}", tuple(start + Vector((0, 0, 0.5))))
    # 줄 이름은 각 줄의 왼쪽 끝 밖에, '÷ 0.5'는 가운데 구슬이 떨어지는 길 오른쪽에 둡니다.
    label("ramp", (x0 - 1.0, ramp_y, 0.35))
    label("int", (x0 - 1.0, step_y, 0.25))
    label("div", (x0 + L * 0.5 + 1.75, (ramp_y + step_y) / 2, H * 0.5 + 0.35))
    return floor_and_lights(target=(0.1, 0.25, 0.95), cam_loc=(-3.6, -10.4, 8.4), lens=45)

# ============================================================== 3. RAG
def arrow(name, points, material, start, length=20, radius=0.06):
    """곡선 화살표: 관이 다 그려진 뒤 끝 방향 그대로 원뿔 머리가 튀어나옵니다."""
    pts = [Vector(p) for p in points]
    direction = (pts[-1] - pts[-2]).normalized()
    body = tube(name, [tuple(p) for p in pts[:-1]] + [tuple(pts[-1] - direction * 0.2)], radius, material)
    draw(body, start, length)
    head = cone(name + "_head", radius * 2.8, 0.38, pts[-1], material, direction)
    pop(head, start + length - 3, 8)
    return body

def build_rag():
    qloc = Vector((-3.75, 0.0, 1.35))
    bubble = sphere("question", 0.9, qloc, M["orange"])
    tail = cone("tail", 0.3, 0.55, qloc + Vector((0.45, -0.1, -0.85)), M["orange"], (0.45, 0, -1))
    mark = text3d("qmark", "?", qloc + Vector((0.12, -0.86, 0.0)), 1.05, M["paper"], 0.05,
                  rot=(math.radians(90), 0, math.radians(10)))
    for o in (bubble, tail, mark):
        pop(o, 1, 16)
    picks = {1, 4}
    xs = [-1.3 + i * 0.52 for i in range(6)]
    tray = rounded_box("tray", (3.5, 1.7, 0.2), (0.0, 0.0, 0.0), M["beige"], 0.08)
    pop(tray, 12, 14)
    for i, x in enumerate(xs):
        chosen = i in picks
        card = rounded_box(f"doc{i}", (0.13, 1.3, 1.6), (x, 0.0, 0.2), M["amber"] if chosen else M["paper"], 0.05)
        pop(card, 16 + i * 3, 12)
        for j in range(3):
            ln = rounded_box(f"doc{i}_l{j}", (0.03, 0.85 - j * 0.2, 0.08), (0, 0, 0),
                             M["orange_deep"] if chosen else M["line"], 0.015)
            ln.parent = card
            ln.location = (-0.075, -0.1 + j * 0.1, 1.2 - j * 0.3)
        if chosen:
            move(card, [(44 + i * 2, (x, 0, 0.2)), (62 + i * 2, (x, -0.45, 1.25))], "BACK")
    aloc = Vector((3.6, 0.2, 0.0))
    ans = rounded_box("answer", (1.9, 0.18, 2.35), aloc, M["paper"], 0.1)
    ans.rotation_euler = (0, 0, math.radians(-14))
    pop(ans, 82, 16)
    for j, ln in enumerate((1.25, 1.05, 1.3, 0.75)):
        bar = rounded_box(f"ans_l{j}", (ln, 0.06, 0.11), (0, 0, 0), M["line"], 0.03)
        bar.parent = ans
        bar.location = (-0.2 - (1.3 - ln) / 2, -0.1, 1.45 - j * 0.28)
    for k in range(2):
        cite = rounded_box(f"cite{k}", (0.4, 0.07, 0.2), (0, 0, 0), M["amber"], 0.05)
        cite.parent = ans
        cite.location = (-0.55 + k * 0.5, -0.1, 0.3)
    badge = cylinder("badge", 0.34, 0.12, (0, 0, 0), M["orange_deep"], rot=(math.radians(90), 0, 0))
    badge.parent = ans
    badge.location = (0.62, -0.14, 1.98)
    chk = bpy.data.curves.new("check", "CURVE")
    chk.dimensions = "3D"
    chk.bevel_depth = 0.045
    chk.bevel_resolution = 6
    chk.use_fill_caps = True
    sp = chk.splines.new("POLY")
    sp.points.add(2)
    for pt, co in zip(sp.points, [(-0.15, 0, 0.0), (-0.04, 0, -0.12), (0.17, 0, 0.13)]):
        pt.co = (*co, 1)
    check = link(bpy.data.objects.new("check", chk))
    check.data.materials.append(M["paper"])
    check.parent = ans
    check.location = (0.62, -0.23, 1.98)
    pop(badge, 98, 12)
    pop(check, 102, 10)
    arrow("arrow1", [(-2.7, -0.3, 1.75), (-2.15, -0.55, 2.55), (-1.55, -0.35, 2.15)], M["orange_deep"], 18)
    arrow("arrow2", [(1.35, -0.45, 2.45), (2.0, -0.7, 3.05), (2.55, -0.45, 2.45)], M["orange_deep"], 66)
    label("question", (qloc.x, qloc.y, qloc.z + 1.45))
    label("shelf", (0.0, -1.0, -0.05))
    label("answer", (aloc.x, aloc.y, aloc.z + 2.95))
    return floor_and_lights(target=(0, 0, 1.3), cam_loc=(1.4, -12.6, 6.0), lens=47)

# ============================================================== 4. 퀀트 순환(7장)
# 공이 둥근 길을 한 바퀴 돌 때마다: ① 가운데 탑에 새 알고리즘 블록(주황)이 올라가고
# ② 오른쪽 판의 시장 흐름 선이 바뀌고 ③ 방금 올린 블록의 색이 빠지며 흔들립니다.
# 탑 높이를 유지하려고 맨 아래 블록이 바닥으로 눌려 사라지고 위 블록이 한 칸씩 내려옵니다.
# 두 바퀴(시장 선 A→B→A)가 끝나면 첫 장면과 같아져 끊김 없이 반복됩니다.
# 색 바뀜은 glTF 애니메이션에 담기지 않아 extras("tint": [[프레임, 재질 이름], ...])로 넘깁니다.
MARKET_LAP = 180                     # 한 바퀴 6초
MARKET_STILL = 104                   # 정지 그림: 새 블록이 아직 주황이고 시장 선이 바뀐 직후
STATIONS = {"s1": 130, "s2": 10, "s3": -110}   # 각 정류장의 각도(도), 공은 시계 방향으로 돕니다
STATION_FRAME = {"s1": 10, "s2": 70, "s3": 130}

def tint(obj, keys):
    obj["tint"] = json.dumps(keys)

def build_market():
    center = Vector((0.0, 0.35, 0.0))
    R = 2.75
    # 둥근 길: 납작한 도넛
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=0.24, major_segments=128, minor_segments=24, location=center)
    track = bpy.context.active_object
    track.name = "track"
    track.scale = (1, 1, 0.34)
    track.location.z = 0.08
    bpy.ops.object.shade_smooth()
    track.data.materials.append(M["beige"])

    def at(angle, radius=R, z=0.0):
        a = math.radians(angle)
        return center + Vector((radius * math.cos(a), radius * math.sin(a), z))

    for name, angle in STATIONS.items():
        pad = cylinder(f"pad_{name}", 0.44, 0.2, at(angle, z=0.1), M["paper"])
        f = STATION_FRAME[name]
        keys = []
        for lap in (0, MARKET_LAP):
            for df, s in ((-8, 1.0), (0, 1.0), (6, 1.18), (20, 1.0)):
                key(pad, "scale", f + lap + df, (s, s, 1.0 + (s - 1) * 2))
            keys += [[f + lap - 6, "paper"], [f + lap, "amber"], [f + lap + 26, "paper"]]
        tint(pad, keys)

    # 공: 한 바퀴 동안 시계 방향으로 일정하게 돌고, 정류장 위에서 살짝 뜹니다.
    ball = sphere("ball", 0.25, at(150, z=0.42), M["orange_deep"])
    for f in range(0, MARKET_LAP * 2 + 1, 2):
        angle = 150 - 360 * f / MARKET_LAP
        bump = max(math.exp(-(((angle - a + 180) % 360 - 180) / 11) ** 2) for a in STATIONS.values())
        key(ball, "location", f + 1, at(angle, z=0.42 + 0.14 * bump), "LINEAR")

    # 가운데 탑: 처음 세 블록(색 빠진 예전 전략) + 바퀴마다 새 블록 하나
    SIZE, STEP = (1.25, 1.25, 0.4), 0.44
    tower = []   # [object, level]
    for level in range(3):
        b = rounded_box(f"block{level}", SIZE, center + Vector((0, 0, level * STEP)), M["beige"], 0.09)
        tower.append([b, level])
    for lap_no, lap in enumerate((0, MARKET_LAP)):
        n = rounded_box(f"fresh{lap_no}", SIZE, center + Vector((0, 0, 3 * STEP)), M["orange"], 0.09)
        pop(n, lap + STATION_FRAME["s1"] + 2, 14)
        f3 = lap + STATION_FRAME["s3"]
        tint(n, [[f3, "orange"], [f3 + 16, "beige"]])
        for df, deg in ((0, 0), (8, 7), (18, -3), (26, 0)):
            key(n, "rotation_euler", f3 + df, (0, math.radians(deg), 0))
        tower.append([n, 3])
        # 맨 아래 블록이 바닥으로 눌려 사라지고, 나머지가 한 칸씩 내려옵니다.
        s0, s1 = f3 + 22, f3 + 44
        bottom = min(tower, key=lambda item: item[1])
        key(bottom[0], "scale", s0, (1, 1, 1), "SINE", "EASE_IN_OUT")
        key(bottom[0], "scale", s1, (1, 1, 0.0001), "CONSTANT")
        tower.remove(bottom)
        for item in tower:
            obj, level = item
            key(obj, "location", s0, center + Vector((0, 0, level * STEP)), "SINE", "EASE_IN_OUT")
            key(obj, "location", s1, center + Vector((0, 0, (level - 1) * STEP)), "SINE")
            item[1] = level - 1

    # 시장 흐름 판: 오른쪽 정류장 바깥에 서서 카메라를 봅니다. 선은 모양 키로 A→B→A.
    board_at = at(STATIONS["s2"], R + 1.45)
    facing = math.radians(18)
    board = rounded_box("board", (2.3, 0.12, 1.7), board_at + Vector((0, 0, 0.12)), M["paper"], 0.08)
    board.rotation_euler = (math.radians(-6), 0, facing)
    foot = rounded_box("board_foot", (1.4, 0.6, 0.12), board_at, M["beige"], 0.05)
    foot.rotation_euler = (0, 0, facing)
    pop(board, 1, 1)  # 정지 키 하나(움직이지 않음): 내보내기 시 변환이 고정되도록
    u = Vector((math.cos(facing), math.sin(facing), 0))
    n_ = Vector((-math.sin(facing), math.cos(facing), 0)) * -1
    up = Vector((0, 0, 1))
    tilt = math.radians(-6)
    w = (up * math.cos(tilt) + n_ * -math.sin(tilt)).normalized()
    base = board_at + Vector((0, 0, 0.12)) + n_ * 0.09
    # 판 안쪽의 옅은 가로줄(눈금)
    for j in range(3):
        g = rounded_box(f"grid{j}", (1.9, 0.02, 0.025), base + w * (0.45 + j * 0.4), M["line"], 0.01)
        g.rotation_euler = board.rotation_euler
    xs = [-0.92 + 1.84 * i / 59 for i in range(60)]
    shapes = {
        # A: 꾸준히 오르는 흐름, B: 꺾여 내려가는 흐름(주가 선처럼 잔물결을 섞음)
        "A": [0.4 + 0.75 * (x + 0.92) / 1.84 + 0.06 * math.sin(x * 11.0) + 0.035 * math.sin(x * 29.0 + 0.7) for x in xs],
        "B": [0.85 + 0.35 * math.sin((x + 0.92) * 2.2) - 0.55 * ((x + 0.92) / 1.84) ** 2 + 0.06 * math.sin(x * 13.0 + 1.1) + 0.035 * math.sin(x * 31.0) for x in xs],
    }
    SIDES, RAD = 10, 0.055
    def ring_points(ys):
        pts = []
        for i, (x, y) in enumerate(zip(xs, ys)):
            p = base + u * x + w * y
            j0, j1 = max(i - 1, 0), min(i + 1, len(xs) - 1)
            t = ((u * xs[j1] + w * ys[j1]) - (u * xs[j0] + w * ys[j0])).normalized()
            a = t.cross(n_).normalized()
            for k in range(SIDES):
                ang = 2 * math.pi * k / SIDES
                pts.append(p + (a * math.cos(ang) + n_ * math.sin(ang)) * RAD)
        return pts
    me = bpy.data.meshes.new("market_line")
    verts = ring_points(shapes["A"])
    faces = []
    for i in range(len(xs) - 1):
        for k in range(SIDES):
            a, b = i * SIDES + k, i * SIDES + (k + 1) % SIDES
            faces.append((a, b, b + SIDES, a + SIDES))
    me.from_pydata([tuple(v) for v in verts], [], faces)
    for p in me.polygons:
        p.use_smooth = True
    line = link(bpy.data.objects.new("market_line", me))
    line.data.materials.append(M["orange_deep"])
    line.shape_key_add(name="Basis")
    sk = line.shape_key_add(name="B")
    for v, co in zip(sk.data, ring_points(shapes["B"])):
        v.co = co
    f2 = STATION_FRAME["s2"]
    for f, v in ((f2 + 2, 0.0), (f2 + 26, 1.0), (MARKET_LAP + f2 + 2, 1.0), (MARKET_LAP + f2 + 26, 0.0)):
        sk.value = v
        sk.keyframe_insert("value", frame=f)
    for fc in line.data.shape_keys.animation_data.action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation, kp.easing = "SINE", "EASE_IN_OUT"

    label("s1", tuple(at(STATIONS["s1"], R + 0.15, 1.05)))
    label("s2", tuple(board_at + Vector((0, 0, 2.3))))
    label("s3", tuple(at(STATIONS["s3"], R + 0.35, -0.2)))
    label("tower", tuple(center + Vector((0, 0, 2.25))))
    label("loop", tuple(at(-40, R + 0.55, -0.1)))
    active = {name: [[STATION_FRAME[name] + lap - 4, STATION_FRAME[name] + lap + 40] for lap in (0, MARKET_LAP)] for name in STATIONS}
    return floor_and_lights(target=(0.95, 0.6, 0.4), cam_loc=(1.6, -10.6, 5.2), lens=42), active

# ============================================================== 5. 코드 지도(코드 브레인 인사이트)
# 실제 코드가 아닌 구조 예시입니다. 가운데 '바꿀 파일'에서 import하는 파일을 거꾸로 따라가
# hop마다 영향 범위가 퍼지고(What), 같은 노드에 커밋·PR·설계 문서 카드가 이어집니다(Why).
# 노드 수·연결은 고정 시드로 정해 매번 같은 그림이 나옵니다.
def build_codebrain():
    import random
    rnd = random.Random(20261031)
    center = rounded_box("changed", (0.62, 0.62, 0.95), (0, 0, 0), M["orange"], 0.12)
    pop(center, 1, 16)
    rings = [(1.75, 7, M["orange_deep"], 0.55), (3.05, 12, M["amber"], 0.4), (4.3, 17, M["beige"], 0.28)]
    prev = [(0.0, Vector((0, 0, 0)))]
    for hop, (r, count, material, h) in enumerate(rings, start=1):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=0.012, major_segments=160, minor_segments=8)
        guide = bpy.context.active_object
        guide.name = f"ring{hop}"
        guide.data.materials.append(M["line"])
        pop(guide, 6 + hop * 14, 14)
        cur = []
        for i in range(count):
            a = 2 * math.pi * (i + 0.5 * (hop % 2)) / count + rnd.uniform(-0.08, 0.08)
            p = Vector((r * math.cos(a), r * math.sin(a), 0))
            missing = hop == 3 and i == 4
            node = rounded_box(f"h{hop}n{i}", (0.34, 0.34, h), p, M["muted"] if missing else material, 0.07)
            pop(node, 12 + hop * 14 + i, 10)
            # 가장 가까운 각도의 이전 hop 노드와 잇습니다(BFS 트리).
            pa, pp = min(prev, key=lambda q: abs(math.atan2(math.sin(q[0] - a), math.cos(q[0] - a))))
            mid = (p + pp) / 2 + Vector((0, 0, 0.35 + 0.1 * hop))
            edge = tube(f"e{hop}_{i}", [tuple(pp + Vector((0, 0, 0.18))), tuple(mid), tuple(p + Vector((0, 0, 0.18)))],
                        0.028, M["orange_deep"] if hop == 1 else M["muted"] if missing else M["line"])
            draw(edge, 8 + hop * 14 + i, 10)
            if missing:
                label("unresolved", tuple(p + Vector((0, 0, h + 0.3))))  # 못 찾은 연결도 기록(짙은 노드)
            cur.append((a, p))
        prev = cur
        label(f"hop{hop}", (r * math.cos(math.radians(-62)), r * math.sin(math.radians(-62)) - 0.25, 0.02))
    # Why: 같은 Symbol ID에 이어진 커밋·PR·설계 문서
    base = Vector((6.4, 0.9, 0.0))
    kinds = [M["orange_deep"], M["amber"], M["amber"]]
    for k, tag in enumerate(kinds):
        loc = base + Vector((k * 0.55, k * 0.75, 0))
        card = rounded_box(f"why{k}", (1.55, 0.12, 1.95), loc, M["paper"], 0.08)
        card.rotation_euler = (0, 0, math.radians(-12))
        pop(card, 84 + k * 5, 14)
        chip = rounded_box(f"why{k}_tag", (0.5, 0.05, 0.18), (0, 0, 0), tag, 0.05)
        chip.parent = card
        chip.location = (-0.38, -0.08, 1.6)
        for j, ln in enumerate((1.1, 0.9, 1.15, 0.6)):
            bar = rounded_box(f"why{k}_l{j}", (ln, 0.04, 0.09), (0, 0, 0), M["line"], 0.03)
            bar.parent = card
            bar.location = (-0.12 - (1.15 - ln) / 2, -0.08, 1.22 - j * 0.26)
    arrow("symbol_link", [(0.3, -0.1, 1.05), (2.6, -0.6, 2.9), (4.9, 0.2, 2.2), (5.55, 0.6, 1.35)], M["orange_deep"], 74, 18, 0.05)
    label("changed", (0, 0, 1.55))
    label("why", tuple(base + Vector((0.55, 0.75, 2.45))))
    label("link", (2.75, -0.6, 3.25))
    return floor_and_lights(target=(1.7, 0.4, 0.4), cam_loc=(1.7, -12.4, 8.6), lens=38)

if SCENE == "market":
    FRAMES = MARKET_LAP * 2
    scene.frame_end = FRAMES
cam = {"attention": build_attention, "quantization": build_quantization, "rag": build_rag, "market": build_market, "codebrain": build_codebrain}[SCENE]()
ACTIVE = {}
if isinstance(cam, tuple):
    cam, ACTIVE = cam
STILL_FRAME = MARKET_STILL if SCENE == "market" else FRAMES
scene.render.threads_mode = "AUTO"

# ------------------------------------------------------------- render/export
if MODE in ("preview", "still"):
    scene.frame_set(STILL_FRAME)
    bpy.context.view_layer.update()
    projected = {}
    for name, co in LABELS.items():
        p = world_to_camera_view(scene, cam, Vector(co))
        projected[name] = {"x": round(p.x * 100, 2), "y": round((1 - p.y) * 100, 2)}
    with open(os.path.join(OUT, f"{SCENE}-labels.json"), "w") as fh:
        json.dump(projected, fh, ensure_ascii=False, indent=1)
    scene.render.filepath = os.path.join(OUT, f"{SCENE}-{MODE}.png")
    bpy.ops.render.render(write_still=True)
else:
    # 웹용 GLB: 그림자 바닥·조명은 three.js가 맡으므로 빼고, 곡선·글자는 메시로 바꿉니다.
    scene.frame_set(FRAMES)
    for ob in [o for o in scene.objects if o.type == "LIGHT" or o.name == "floor"]:
        bpy.data.objects.remove(ob, do_unlink=True)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for ob in [o for o in scene.objects if o.type == "CURVE" and "draw" in o.keys()]:
        # 그려지는 관: 중심선 좌표와 굵기·재질만 남기고 웹에서 TubeGeometry로 다시 만듭니다.
        depth = ob.data.bevel_depth
        ob.data.bevel_depth = 0
        ob.data.bevel_factor_end = 1.0
        bpy.context.view_layer.update()
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me = ev.to_mesh()
        pts = [tuple(round(c, 4) for c in (ob.matrix_world @ v.co)) for v in me.vertices]
        ev.to_mesh_clear()
        holder = bpy.data.objects.new(f"tube_{ob.name}", None)
        scene.collection.objects.link(holder)
        # Blender(Z 위) → glTF(Y 위): (x, z, -y)
        holder["points"] = [c for x, y, z in pts for c in (x, z, -y)]
        holder["radius"] = depth
        holder["draw"] = list(ob["draw"])
        holder["material"] = ob.data.materials[0].name
        bpy.data.objects.remove(ob, do_unlink=True)
    for ob in [o for o in scene.objects if o.type in ("CURVE", "FONT")]:
        if ob.data.shape_keys:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.convert(target="MESH")
    for name, co in LABELS.items():
        anchor = bpy.data.objects.new(f"anchor_{name}", None)
        anchor.location = co
        if name in ACTIVE:
            anchor["active"] = json.dumps(ACTIVE[name])
        scene.collection.objects.link(anchor)
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT, f"recap-3d-{SCENE}.glb"), export_format="GLB",
        export_apply=True, export_extras=True, export_cameras=True, export_lights=False,
        export_yup=True, export_animations=True, export_animation_mode="SCENE",
        export_force_sampling=True, export_frame_range=True, export_optimize_animation_size=True,
        export_texcoords=False, export_normals=True)
