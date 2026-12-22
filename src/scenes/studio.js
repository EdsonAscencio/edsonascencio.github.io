import {
  ACESFilmicToneMapping, BoxGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Mesh,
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

const falloff = () => {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 8, 64, 64, 74);
  g.addColorStop(0, "#fff"); g.addColorStop(0.55, "#d6d6d6"); g.addColorStop(1, "#3a3a3a");
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
};

export function studioLight(renderer, scene, { level = 1 } = {}) {
  const room = new Scene(), box = new BoxGeometry(), soft = falloff();
  const wall = (color, gain, size, at, map = null) => {
    const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(gain * level), map, side: DoubleSide }));
    m.scale.set(...size); m.position.set(...at); m.lookAt(0, at[1] === 0 ? 0 : 0.001, 0); room.add(m); return m;
  };
  const plain = (color, gain, size, at) => { const m = wall(color, gain, size, at); m.rotation.set(0, 0, 0); };
  plain(0xd9e4ee, 0.62, [40, 0.1, 40], [0, 17, 0]);
  plain(0x7d858b, 0.3, [40, 0.1, 40], [0, -15, 0]);
  plain(0xc3cfd9, 0.56, [0.1, 34, 40], [-20, 0, 0]);
  plain(0xaebcc8, 0.3, [0.1, 34, 40], [20, 0, 0]);
  plain(0xcdd8e0, 0.58, [40, 34, 0.1], [0, 0, 20]);
  plain(0x93a3b0, 0.26, [40, 34, 0.1], [0, 0, -20]);
  wall(0xffffff, 11, [9, 6, 0.1], [-6, 12, 6], soft);
  wall(0xffffff, 7, [2.4, 11, 0.1], [14, 5, 7], soft);
  wall(0xe6f1ff, 6, [2, 9, 0.1], [-15, 3, -5], soft);
  wall(0xffffff, 4.5, [8, 1.2, 0.1], [3, 4, 15], soft);
  wall(0x05070a, 1, [5, 9, 0.1], [9, 1, 14]);
  wall(0x05070a, 1, [5, 9, 0.1], [-13, -1, 9]);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.012, 0.1, 100, { size: 512 }).texture;
  pmrem.dispose();
  const key = new DirectionalLight(0xfffaf2, 2.1 * level);
  key.position.set(-4, 8, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.008; key.shadow.radius = 5;
  Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 20 });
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
