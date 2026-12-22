import {
  ACESFilmicToneMapping, BoxGeometry, Color, DirectionalLight, DoubleSide, Mesh,
  MeshBasicMaterial, PCFShadowMap, PMREMGenerator, Scene, WebGLRenderer,
} from "three";

export function makeRenderer(host, { maxPixels = 2.6e6 } = {}) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);
  const fit = (w, h) => {
    renderer.setPixelRatio(Math.min(clamp(devicePixelRatio || 1, 1.5, 2), Math.max(1, Math.sqrt(maxPixels / (w * h)))));
    renderer.setSize(w, h, false);
  };
  return { renderer, fit };
}

export function studioLight(renderer, scene, { sky = 0xdfe8f2, ground = 0x8d9499, level = 1 } = {}) {
  const room = new Scene();
  const box = new BoxGeometry();
  const lamp = (color, gain, sx, sy, sz, x, y, z) => {
    const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(gain), side: DoubleSide }));
    m.scale.set(sx, sy, sz); m.position.set(x, y, z); room.add(m);
  };
  lamp(sky, 0.55 * level, 40, 0.1, 40, 0, 16, 0);
  lamp(ground, 0.32 * level, 40, 0.1, 40, 0, -14, 0);
  lamp(0xb9c6d2, 0.42 * level, 0.1, 30, 40, -20, 0, 0);
  lamp(0xb9c6d2, 0.36 * level, 0.1, 30, 40, 20, 0, 0);
  lamp(0xc6d2dc, 0.42 * level, 40, 30, 0.1, 0, 0, 20);
  lamp(0x9fb0bd, 0.32 * level, 40, 30, 0.1, 0, 0, -20);
  lamp(0xffffff, 9 * level, 11, 0.2, 6, -4, 12, 5);
  lamp(0xffffff, 5 * level, 0.2, 9, 3, 14, 4, 6);
  lamp(0xeaf4ff, 4 * level, 0.2, 7, 2, -15, 2, -4);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.025).texture;
  pmrem.dispose();
  const key = new DirectionalLight(0xffffff, 1.9 * level);
  key.position.set(-3.5, 8, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012; key.shadow.radius = 4;
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 20 });
  scene.add(key, key.target);
  return key;
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const damp = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

export function runWhileVisible(host, frame) {
  let id = 0, last = 0, seen = false;
  const loop = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
    frame(dt, now / 1000); id = requestAnimationFrame(loop);
  };
  const sync = () => {
    const on = seen && !document.hidden;
    if (on && !id) { last = performance.now(); id = requestAnimationFrame(loop); }
    if (!on && id) { cancelAnimationFrame(id); id = 0; }
  };
  new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; sync(); }, { rootMargin: "80px" }).observe(host);
  document.addEventListener("visibilitychange", sync);
}
