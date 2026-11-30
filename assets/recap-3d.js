// 12월 발표 '수업 중 개인 AI 활용' 카드 세 개의 실시간 3D (three.js).
// Blender(scripts/blender/recap-3d.py)에서 내보낸 GLB의 모델·애니메이션·카메라를 그대로 쓰고,
// 곡선 관은 extras의 중심선으로 다시 만들어 앞에서부터 그립니다.
// 반복: 만들어짐(4초) → 정지(2.6초) → 작아지며 사라짐(0.7초) → 잠깐 비움(0.3초) → 다시 만들어짐.
// WebGL을 못 쓰면 이 모듈이 아무것도 바꾸지 않아 Blender 정지 그림과 라벨이 그대로 남습니다.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const FPS = 30;                     // Blender 장면의 프레임 속도
const BUILD = 4.0, HOLD = 2.6, OUT = 0.7, GAP = 0.3;
const CYCLE = BUILD + HOLD + OUT + GAP;
const STAGGER = 0.35;               // 01 → 02 → 03 시작 간격
const LABELS_AT = 3.5;              // 모델이 거의 완성된 뒤 라벨 등장
const TUBE_SEGMENTS = 160, TUBE_SIDES = 14;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOutBack = x => { const c = 1.4; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
// 색 바뀜(glTF 애니메이션에 담기지 않음)에 쓰는 사이트 색. GLB에 같은 이름 재질이 있으면 그 색을 씁니다.
const TINTS = { paper: "#fdfaf6", amber: "#f2a635", orange: "#ec6100", beige: "#d6c4ae" };
const parse = text => { try { return JSON.parse(text); } catch { return null; } };
const easeInBack = x => { const c = 1.6; return (c + 1) * x ** 3 - c * x ** 2; };

function buildTube(holder, materials) {
  const { points, radius, draw, material } = holder.userData;
  const vectors = [];
  for (let i = 0; i < points.length; i += 3) vectors.push(new THREE.Vector3(points[i], points[i + 1], points[i + 2]));
  const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vectors), TUBE_SEGMENTS, radius, TUBE_SIDES, false);
  const mesh = new THREE.Mesh(geometry, materials.get(material) || new THREE.MeshStandardMaterial({ color: 0xec6100 }));
  mesh.castShadow = true;
  holder.parent.add(mesh);
  const total = geometry.index.count, perSegment = TUBE_SIDES * 6;
  // Blender의 bevel_factor_end(SINE, 양쪽 완만) 시점을 그대로 따릅니다.
  return time => {
    const k = clamp((time * FPS + 1 - draw[0]) / draw[1]);
    const eased = 0.5 - Math.cos(Math.PI * k) / 2;
    mesh.geometry.setDrawRange(0, Math.round((total / perSegment) * eased) * perSegment);
    mesh.visible = eased > 0.002;
  };
}

async function createCard(stage, index, environment, loader, reduce) {
  // data-loop="cycle": 만들어짐·정지 없이 장면 전체가 끊김 없이 계속 도는 카드(7장 퀀트 순환)
  const cycle = stage.dataset.loop === "cycle";
  const stillFrame = Number(stage.dataset.stillFrame) || 0;
  const gltf = await loader.loadAsync(stage.dataset.glb);
  if (!stage.isConnected) return null;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.domElement.className = "recap-canvas";
  renderer.domElement.setAttribute("aria-hidden", "true");

  const scene = new THREE.Scene();
  scene.environment = environment;
  scene.environmentIntensity = 0.8;
  const root = gltf.scene;
  scene.add(root);
  const camera = gltf.cameras[0];
  camera.updateMatrixWorld(true);

  // Blender 조명 배치(키·채움·테두리)를 three.js 좌표(Y 위)로 옮겼습니다.
  const key = new THREE.DirectionalLight(0xfff1e2, 2.4);
  key.position.set(-6, 9, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);   // 넓게 번지는 그림자라 512로도 같은 모습(픽셀 차이 0.3% 미만)이고 블러 비용은 1/4입니다.
  key.shadow.radius = 9;
  key.shadow.blurSamples = 8;
  key.shadow.bias = -0.0004;
  // 순환 장면은 판이 바깥쪽에 있어 그림자 범위를 넓힙니다(범위 끝 경계선이 바닥에 비치지 않도록).
  const span = cycle ? 13 : 8;
  Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 40 });
  scene.add(key, new THREE.HemisphereLight(0xfff4e8, 0xe8d6c2, 1.3));
  const rim = new THREE.DirectionalLight(0xffd2ad, 0.8);
  rim.position.set(2, 6, -8);
  scene.add(rim);
  // 그림자 받는 바닥(보이지 않음). 바닥을 그림자 범위 안(4장 16×16, 순환 20×20)으로 두어, 범위 끝 경계선이 바닥에 비치지 않게 합니다.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(cycle ? 20 : 16, cycle ? 20 : 16), new THREE.ShadowMaterial({ color: 0x4a2a14, opacity: 0.2 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const materials = new Map();
  root.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;  // 그림자는 바닥만 받습니다(모델끼리 받으면 VSM 번짐이 생김).
    materials.set(node.material.name, node.material);
  });
  const tubes = [];
  root.traverse(node => { if (node.userData?.points) tubes.push(node); });
  const drawers = tubes.map(holder => buildTube(holder, materials));
  // extras.tint: [[프레임, 재질 이름], ...] 사이를 부드럽게 오가는 색. 재질은 노드마다 복제합니다.
  const colorOf = name => materials.get(name)?.color.clone() || new THREE.Color(TINTS[name] || "#ffffff");
  const tinted = [];
  root.traverse(node => {
    const keys = node.userData?.tint && parse(node.userData.tint);
    if (!keys?.length) return;
    const meshes = node.isMesh ? [node] : node.children.filter(child => child.isMesh);
    meshes.forEach(mesh => { mesh.material = mesh.material.clone(); });
    tinted.push({ meshes, keys: keys.map(([at, name]) => [at, colorOf(name)]) });
  });
  const paint = frameNo => tinted.forEach(({ meshes, keys }) => {
    const i = keys.findIndex(([at]) => at > frameNo);
    const color = i === 0 ? keys[0][1] : i < 0 ? keys[keys.length - 1][1]
      : keys[i - 1][1].clone().lerp(keys[i][1], (frameNo - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]));
    meshes.forEach(mesh => mesh.material.color.copy(color));
  });

  // 재생 상태(일시정지·종료)에 기대지 않고, 매 프레임 각 클립의 시각을 직접 지정합니다.
  // (LoopOnce는 끝에 닿으면 멈춰서, 반복할 때 처음 상태에 고정되기 때문입니다.)
  const mixer = new THREE.AnimationMixer(root);
  const actions = gltf.animations.map(clip => mixer.clipAction(clip).play());
  const end = Math.max(...gltf.animations.map(clip => clip.duration));
  const seek = time => {
    for (const action of actions) action.time = Math.min(time, action.getClip().duration - 1e-4);
    mixer.update(0);
  };

  const anchors = new Map();
  root.traverse(node => { if (node.name.startsWith("anchor_")) anchors.set(node.name.slice(7), node); });
  const labels = [...stage.querySelectorAll(".recap-label[data-anchor]")].map(element => {
    const anchor = anchors.get(element.dataset.anchor);
    return { element, anchor, active: (anchor?.userData?.active && parse(anchor.userData.active)) || [] };
  });
  const projected = new THREE.Vector3();

  stage.prepend(renderer.domElement);
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();

  // 장면 시각 하나로 모델·관·라벨·사라짐을 모두 정합니다.
  const pose = (time, labelsOn, scale = 1) => {
    seek(time);
    drawers.forEach(draw => draw(time));
    const frameNo = time * FPS + 1;
    if (tinted.length) paint(frameNo);
    root.scale.setScalar(Math.max(scale, 0.0001));
    root.updateMatrixWorld(true);
    labels.forEach(({ element, anchor, active }, order) => {
      if (anchor) {
        projected.setFromMatrixPosition(anchor.matrixWorld).project(camera);
        element.style.setProperty("--x", `${(projected.x + 1) * 50}%`);
        element.style.setProperty("--y", `${(1 - projected.y) * 50}%`);
      }
      element.classList.toggle("is-shown", labelsOn && (reduce || cycle || time >= LABELS_AT + order * 0.08));
      if (active.length) element.classList.toggle("is-active", labelsOn && !reduce && active.some(([a, b]) => frameNo >= a && frameNo <= b));
    });
    renderer.render(scene, camera);
  };

  let lastPhase = "";
  return {
    stage,
    offset: index * STAGGER,
    resize,
    visible: false,
    start: 0,
    still() { pose(cycle ? (stillFrame - 1) / FPS : end + 1, true); },
    // 정지 구간(완성 후 멈춤·빈 구간)은 화면이 같으므로 한 번만 그리고 건너뜁니다. 보이는 모습은 그대로입니다.
    frame(clock) {
      if (cycle) {
        // 처음 0.7초 동안 장면이 살짝 넘치며 커지고, 그 뒤로는 두 바퀴 길이를 끊김 없이 반복합니다.
        const length = Math.round(end * FPS + 1) / FPS;
        return pose(clock % length, clock > 0.35, clock < 0.7 ? easeOutBack(clamp(clock / 0.7)) : 1);
      }
      const t = clock - index * STAGGER;
      const c = t < 0 ? -1 : t % CYCLE;
      const phase = c < 0 ? "wait" : c < BUILD ? "build" : c < BUILD + HOLD ? "hold" : c < BUILD + HOLD + OUT ? "out" : "gap";
      if ((phase === "hold" || phase === "wait" || phase === "gap") && phase === lastPhase) return;
      lastPhase = phase;
      if (phase === "wait") return pose(0, false);
      if (phase === "build") return pose(c, c >= LABELS_AT);
      if (phase === "hold") return pose(end + 1, true);
      if (phase === "out") return pose(end + 1, false, 1 - easeInBack(clamp((c - BUILD - HOLD) / OUT)));
      return pose(0, false, 0);
    },
    restart() { lastPhase = ""; },
    warm() { renderer.compile(scene, camera); },
    dispose() {
      renderer.domElement.remove();
      renderer.dispose();
      root.traverse(node => { if (node.isMesh) node.geometry.dispose(); });
    },
  };
}

// 브라우저가 한가할 때까지 기다립니다(지원하지 않으면 다음 프레임).
const idle = () => new Promise(done => ("requestIdleCallback" in window ? requestIdleCallback(() => done(), { timeout: 400 }) : requestAnimationFrame(() => done())));

export function mountRecap3D(container) {
  const stages = [...container.querySelectorAll(".recap-stage[data-glb]")];
  if (!stages.length) return () => {};
  const probe = document.createElement("canvas");
  if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) return () => {};
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  let cards = [], frame = 0, disposed = false, observer, sizeObserver;

  // 카드마다 보이는지·시작 시각을 따로 둡니다(4장 세 카드와 7장 순환 카드가 서로 다른 장에 있음).
  const tick = now => {
    frame = 0;
    if (disposed || reduce.matches) return;
    const live = cards.filter(card => card.visible);
    live.forEach(card => card.frame((now - card.start) / 1000));
    if (live.length) frame = requestAnimationFrame(tick);
  };
  const show = card => {
    card.visible = true;
    if (reduce.matches) { card.still(); return; }
    card.restart();
    card.start = performance.now();
    if (!frame) frame = requestAnimationFrame(tick);
  };

  (async () => {
    const helper = new THREE.WebGLRenderer({ alpha: true });
    const pmrem = new THREE.PMREMGenerator(helper);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    helper.dispose();
    const loader = new GLTFLoader();
    // 카드를 한꺼번에 만들지 않고, 한 장씩 만든 뒤 쉬는 틈(idle)에 셰이더를 미리 컴파일합니다.
    for (const [index, stage] of stages.entries()) {
      await idle();
      if (disposed) break;
      const card = await createCard(stage, index, environment, loader, reduce.matches).catch(() => null);
      if (!card) continue;
      await idle();
      card.warm();
      card.frame(0);
      card.stage.classList.add("is-live");
      cards.push(card);
    }
    if (disposed) { cards.forEach(card => card.dispose()); return; }
    sizeObserver = new ResizeObserver(() => cards.forEach(card => { card.resize(); card.restart(); if (reduce.matches) card.still(); }));
    stages.forEach(stage => sizeObserver.observe(stage));
    // 슬라이드에 들어올 때마다 처음부터 다시 시작하고, 화면 밖 카드는 그리지 않습니다.
    const byStage = new Map(cards.map(card => [card.stage, card]));
    observer = new IntersectionObserver(entries => entries.forEach(entry => {
      const card = byStage.get(entry.target);
      if (!card) return;
      if (entry.isIntersecting && !card.visible) show(card);
      else if (!entry.isIntersecting) card.visible = false;
    }), { threshold: 0.4 });
    stages.forEach(stage => observer.observe(stage));
  })().catch(() => {});

  return () => {
    disposed = true;
    if (frame) cancelAnimationFrame(frame);
    observer?.disconnect();
    sizeObserver?.disconnect();
    cards.forEach(card => card.dispose());
  };
}
