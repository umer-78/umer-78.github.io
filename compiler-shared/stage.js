// The 3D stage both compiler demos draw into: a renderer at the screen's full
// sharpness (up to twice the CSS pixels, so 4K on a 4K screen), a soft glow,
// a camera you can turn and zoom, and a pointer that names what it is over.
// three.js comes from the CDN the page's Content-Security-Policy allows.
const CDN = 'https://cdn.jsdelivr.net/npm/three@0.186.1';

export async function loadThree() {
  const [THREE, { OrbitControls }, { RoomEnvironment }, { EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
    import(`${CDN}/+esm`),
    import(`${CDN}/examples/jsm/controls/OrbitControls.js/+esm`),
    import(`${CDN}/examples/jsm/environments/RoomEnvironment.js/+esm`),
    import(`${CDN}/examples/jsm/postprocessing/EffectComposer.js/+esm`),
    import(`${CDN}/examples/jsm/postprocessing/RenderPass.js/+esm`),
    import(`${CDN}/examples/jsm/postprocessing/UnrealBloomPass.js/+esm`),
    import(`${CDN}/examples/jsm/postprocessing/OutputPass.js/+esm`),
  ]);
  return { THREE, OrbitControls, RoomEnvironment, EffectComposer, RenderPass, UnrealBloomPass, OutputPass };
}

/**
 * A stage in `host` (an element holding a <canvas>). `pickables()` returns the
 * meshes the pointer can name; `onHover(hit)` gets { object, instanceId } or null.
 */
export async function createStage(host, { pickables = () => [], onHover = () => {}, onClick = () => {} } = {}) {
  const lib = await loadThree();
  const { THREE } = lib;
  const canvas = host.querySelector('canvas');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0a0d12, 40, 140);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new lib.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x10131a, 0.7));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(12, 24, 14);
  scene.add(key);
  const pink = new THREE.PointLight(0xff79c6, 60, 0, 1.6);
  const cyan = new THREE.PointLight(0x6cd4ff, 60, 0, 1.6);
  scene.add(pink, cyan);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 600);
  const controls = new lib.OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = !still;
  controls.autoRotateSpeed = 0.55;
  controls.maxPolarAngle = Math.PI * 0.49;

  const composer = new lib.EffectComposer(renderer);
  composer.addPass(new lib.RenderPass(scene, camera));
  const bloom = new lib.UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.78);
  composer.addPass(bloom);
  composer.addPass(new lib.OutputPass());

  let dirty = true;
  const mark = () => { dirty = true; };
  controls.addEventListener('change', mark);
  // a touch on the view stops the slow turn for a while, so it stays where it was put
  let resumeAt = 0;
  controls.addEventListener('start', () => { controls.autoRotate = false; });
  controls.addEventListener('end', () => { resumeAt = performance.now() + 9000; });

  function resize() {
    const w = host.clientWidth || 600, h = host.clientHeight || 400;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    mark();
  }
  new ResizeObserver(resize).observe(host);
  resize();

  /** Frames the camera on a box, from a raised three-quarter view. */
  function fit(box, { tilt = 0.85, turn = 0.6, pad = 1.08 } = {}) {
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z) * 0.5 * pad;
    const dist = r / Math.sin((camera.fov * Math.PI) / 360) * 0.9;
    camera.position.set(centre.x + Math.sin(turn) * Math.cos(tilt) * dist, centre.y + Math.sin(tilt) * dist * 0.75, centre.z + Math.cos(turn) * Math.cos(tilt) * dist);
    controls.target.copy(centre);
    controls.minDistance = r * 0.25;
    controls.maxDistance = dist * 2.4;
    controls.update();
    pink.position.set(centre.x - r, centre.y + r * 0.6, centre.z + r * 0.3);
    cyan.position.set(centre.x + r, centre.y + r * 0.5, centre.z - r * 0.4);
    pink.intensity = cyan.intensity = Math.max(30, r * r * 0.9);
    mark();
  }

  // the pointer: what it is over, and a click on it
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pointer = null;
  canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); pointer = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; mark(); });
  canvas.addEventListener('pointerleave', () => { pointer = null; onHover(null); mark(); });
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('click', (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const hit = hitAt(e);
    if (hit) onClick(hit);
  });
  function hitAt(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(pickables(), false)[0];
    return h ? { object: h.object, instanceId: h.instanceId, point: h.point } : null;
  }

  const project = (v) => { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * (host.clientWidth || 1), y: (-p.y * 0.5 + 0.5) * (host.clientHeight || 1) }; };

  let onFrame = null;
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!controls.autoRotate && !still && resumeAt && now > resumeAt) { controls.autoRotate = true; resumeAt = 0; }
    const moving = controls.update(dt) || controls.autoRotate;
    if (onFrame && onFrame(now / 1000, dt)) dirty = true;
    if (!dirty && !moving) return;
    dirty = false;
    if (pointer) {
      ndc.set((pointer.x / pointer.w) * 2 - 1, -(pointer.y / pointer.h) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const h = ray.intersectObjects(pickables(), false)[0];
      onHover(h ? { object: h.object, instanceId: h.instanceId, point: h.point } : null);
    }
    composer.render();
  }
  requestAnimationFrame(loop);

  return { THREE, scene, camera, renderer, controls, fit, project, mark, set onFrame(f) { onFrame = f; } };
}
