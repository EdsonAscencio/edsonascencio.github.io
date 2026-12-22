import {
  CanvasTexture, DirectionalLight, DoubleSide, Group, Mesh, MeshPhysicalMaterial, PerspectiveCamera, PlaneGeometry,
  RepeatWrapping, Scene, SRGBColorSpace, Vector3,
} from "three";
import { curve, randomFrom, step as smooth } from "./insect.js";
import { buildMosquito } from "./mosquito.js";
import { clamp, damp, makeRenderer, runWhileVisible, studioLight } from "./studio.js";

const VIEWS = {
  aedes: {
    path: [[-0.35, 0.05, 0, 9.6, 0.62, 0.2, 1.1], [-0.2, 0.05, 0, 7.4, 0.95, 0.42, 1], [0.35, 0.1, 0, 3.7, 1.02, 0.74, 0.86], [0.1, 0.12, 0, 3.4, 0.72, 0.92, 0.86], [-1.9, 0.05, 0, 6.6, 2.05, 0.4, 1], [-1.4, 0.05, 0, 8.6, 2.45, 0.3, 1.05]],
    marks: [{ at: [[0.05, 0.56, 0.1], true], off: [0.3, -0.2], show: [0.34, 0.6] }, { at: [[-1.55, 0.2, 0.18], true], off: [-0.22, -0.24], show: [0.64, 0.8] }, { at: [[-4.42, 0.93, 1.85], false], off: [0.02, 0.2], show: [0.86, 1.1] }],
  },
  anopheles: {
    path: [[-0.5, 0.2, 0, 10.6, 0.32, 0.1, 1.1], [-0.3, 0.1, 0, 9.0, 0.6, 0.2, 1], [1.2, -0.75, 0, 4.4, 0.62, 0.36, 0.9], [0.9, -0.5, 0, 4.4, 0.95, 0.5, 0.9], [-1.7, 1.0, 0.3, 7.6, 1.7, 0.62, 1], [-2.5, 0.2, 1.0, 9.6, 2.72, 0.2, 1]],
    marks: [{ at: [[2.2, -0.12, 0.08], true], off: [0.05, -0.3], show: [0.34, 0.6] }, { at: [[-1.7, 0.05, 0.05], "wing"], off: [0.1, -0.16], show: [0.62, 0.8] }, { at: [[-5.53, 0.64, 2.73], false], off: [0.03, -0.17], show: [0.86, 1.1] }],
  },
};

function leaf() {
  const N = 1024, c = document.createElement("canvas"), h = document.createElement("canvas"); c.width = c.height = h.width = h.height = N;
  const x = c.getContext("2d"), y = h.getContext("2d"), rnd = randomFrom(5);
  x.fillStyle = "#3f6a2c"; x.fillRect(0, 0, N, N); y.fillStyle = "#808080"; y.fillRect(0, 0, N, N);
  for (let i = 0; i < 5200; i++) { const a = rnd() * N, b = rnd() * N, r = 5 + rnd() * 11, g = rnd(); x.fillStyle = `rgba(${40 + g * 60},${84 + g * 62},${30 + g * 26},.2)`; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); y.fillStyle = `rgba(${120 + g * 90},${120 + g * 90},${120 + g * 90},.24)`; y.beginPath(); y.arc(a, b, r * 0.8, 0, 7); y.fill(); }
  const vein = (pts, w, k) => { [[x, `rgba(150,184,104,${k})`], [y, `rgba(28,28,28,${k})`]].forEach(([z, s]) => { z.strokeStyle = s; z.lineWidth = w; z.lineCap = "round"; z.beginPath(); pts.forEach((p, i) => z[i ? "lineTo" : "moveTo"](...p)); z.stroke(); }); };
  const line = (rows, n = 30) => { const f = curve(rows); return Array.from({ length: n + 1 }, (_, i) => f(i / n)); };
  for (let i = -2; i < 13; i++) for (const s of [1, -1]) {
    const b = i * 92 + 20, p = line([[b, N / 2], [b + 90, N / 2 + s * 130], [b + 230, N / 2 + s * 330], [b + 420, N / 2 + s * 540]]); vein(p, 7, 0.55); vein(p, 2.5, 0.6);
    for (let k = 3; k < 29; k += 2) { const [a, q] = p[k]; vein(line([[a, q], [a + 24, q + s * (rnd() * 22 - 30)], [a + 60 + rnd() * 24, q - s * (6 + rnd() * 26)]], 6), 1.6, 0.36); }
  }
  vein([[0, N / 2], [N, N / 2]], 24, 0.7); vein([[0, N / 2], [N, N / 2]], 9, 0.7);
  return [c, h];
}

function plank() {
  const N = 1024, c = document.createElement("canvas"), h = document.createElement("canvas"); c.width = c.height = h.width = h.height = N;
  const x = c.getContext("2d"), y = h.getContext("2d"), rnd = randomFrom(9);
  x.fillStyle = "#7b6147"; x.fillRect(0, 0, N, N); y.fillStyle = "#8a8a8a"; y.fillRect(0, 0, N, N);
  for (let i = 0; i < 2600; i++) {
    const b = rnd() * N, a = rnd() * N - 200, l = 120 + rnd() * 620, g = rnd(), wob = 5 * Math.sin(b * 0.02), w = 0.8 + rnd() * 3.4;
    [[x, g < 0.5 ? `rgba(46,32,22,${0.1 + rnd() * 0.24})` : `rgba(186,158,122,${0.08 + rnd() * 0.2})`], [y, g < 0.5 ? `rgba(20,20,20,${0.14 + rnd() * 0.3})` : `rgba(230,230,230,${0.08 + rnd() * 0.16})`]].forEach(([z, s]) => { z.strokeStyle = s; z.lineWidth = w; z.beginPath(); z.moveTo(a, b); z.bezierCurveTo(a + l * 0.3, b + wob, a + l * 0.7, b - wob, a + l, b + wob * 0.4); z.stroke(); });
  }
  for (let i = 0; i < 26; i++) { const a = rnd() * N, b = rnd() * N, l = 60 + rnd() * 260; [[x, "rgba(24,16,11,.75)"], [y, "rgba(0,0,0,.9)"]].forEach(([z, s]) => { z.strokeStyle = s; z.lineWidth = 1.5 + rnd() * 3; z.beginPath(); z.moveTo(a, b); z.lineTo(a + l * 0.5, b + rnd() * 5 - 2); z.lineTo(a + l, b + rnd() * 6 - 3); z.stroke(); }); }
  return [c, h];
}

function perch(kind) {
  const [c, h] = kind === "aedes" ? leaf() : plank(), map = new CanvasTexture(c), bump = new CanvasTexture(h);
  map.colorSpace = SRGBColorSpace; [map, bump].forEach((t) => { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; });
  const size = 26, g = new PlaneGeometry(size, size, 90, 90).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getZ(i); p.setY(i, kind === "aedes" ? -0.012 * b * b - 0.004 * a * a + 0.05 * Math.sin(a * 0.9 + Math.abs(b) * 0.7) * smooth(3, 7, Math.hypot(a, b)) : -0.02 * Math.max(0, Math.abs(b) - 5) ** 2); }
  g.computeVertexNormals();
  const m = new MeshPhysicalMaterial({ color: kind === "aedes" ? 0x8fa07c : 0x8f8377, map, bumpMap: bump, bumpScale: kind === "aedes" ? 2.2 : 3.4, roughness: kind === "aedes" ? 0.72 : 0.9, specularIntensity: 0.35, transparent: true, side: DoubleSide, envMapIntensity: 0.32 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vFlat;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFlat = position.xz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vFlat;").replace("#include <map_fragment>", `float away = length(vFlat * vec2(0.82, 1.0));
      vec4 seen = texture2D(map, vMapUv, clamp((away - 3.5) * 0.9, 0.0, 6.0)); diffuseColor *= seen; diffuseColor.a *= 1.0 - smoothstep(6.5, 12.0, away);`);
  };
  const mesh = new Mesh(g, m); mesh.receiveShadow = true; mesh.renderOrder = -1; return mesh;
}

export async function mountMacro(host, { kind, step, still }) {
  const V = VIEWS[kind], small = matchMedia("(max-width: 820px)").matches, { renderer, fit } = makeRenderer(host, { maxPixels: small ? 1.1e6 : 2.1e6 });
  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 0.5, 60), key = studioLight(renderer, scene, { level: 1 });
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 30 }); key.position.set(3.5, 11, 5.5); key.shadow.normalBias = 0.01; key.shadow.bias = -0.0006; key.shadow.radius = 3.2; key.intensity = 2.6;
  const rim = new DirectionalLight(0xcfe8ff, 1.5); rim.position.set(-6, 4, -7); scene.add(rim);
  const bug = await buildMosquito(kind, { dense: small ? 0.55 : 1 }), stage = new Group(); stage.add(bug.root); scene.add(stage);
  const ground = perch(kind); ground.position.y = bug.floor - 0.035; stage.add(ground);

  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"); svg.setAttribute("aria-hidden", "true"); svg.classList.add("leads"); host.appendChild(svg);
  const tags = [...host.querySelectorAll("[data-tag]")], points = bug.anchor(V.marks.map((q) => q.at));
  const leads = tags.map(() => { const l = document.createElementNS(ns, "line"), d = document.createElementNS(ns, "circle"); d.setAttribute("r", "2.6"); svg.append(l, d); return [l, d]; });
  const size = { w: 1, h: 1, tags: [] }, path = curve(V.path), now = { p: 0 }, v = new Vector3(), look = new Vector3();
  const layout = () => { size.w = host.clientWidth; size.h = host.clientHeight; if (!size.w || !size.h) return; size.tags = tags.map((t) => [t.offsetWidth, t.offsetHeight]); fit(size.w, size.h); camera.aspect = size.w / size.h; camera.updateProjectionMatrix(); };
  const goal = () => { const r = step.getBoundingClientRect(), vh = innerHeight; return clamp((vh * 0.3 - r.top) / (r.height - vh * 0.8)); };
  const pose = (p, t) => {
    const [x, y, z, far, az, el, wide] = path(p), k = far * Math.max(1, (wide * 1.02) / Math.min(camera.aspect, 1.15)), a = az + (still ? 0 : Math.sin(t * 0.21) * 0.035);
    look.set(x, y, z); camera.position.set(x + Math.cos(a) * Math.cos(el) * k, y + Math.sin(el) * k, z + Math.sin(a) * Math.cos(el) * k); camera.lookAt(look); camera.updateMatrixWorld(); bug.tick(still ? 0 : t);
    V.marks.forEach((q, i) => {
      v.copy(points[i]).project(camera); const on = clamp((p - q.show[0]) / 0.06) * clamp((q.show[1] - p) / 0.06), ax = (v.x + 1) / 2 * size.w, ay = (1 - v.y) / 2 * size.h, [tw, th] = size.tags[i];
      const bx = clamp(ax + q.off[0] * size.w, tw / 2 + 12, size.w - tw / 2 - 12), by = clamp(ay + q.off[1] * size.h, small ? 70 : 100, size.h - (small ? 60 : 88)), [l, d] = leads[i];
      tags[i].style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0) translate(-50%, -50%)`; tags[i].style.opacity = on.toFixed(3);
      [["x1", ax], ["y1", ay], ["x2", bx], ["y2", by + Math.sign(ay - by) * th / 2]].forEach(([n, m]) => l.setAttribute(n, m.toFixed(1))); d.setAttribute("cx", ax.toFixed(1)); d.setAttribute("cy", ay.toFixed(1)); l.style.opacity = d.style.opacity = on.toFixed(3);
    });
  };
  layout(); pose(0.5, 0); await renderer.compileAsync(scene, camera); renderer.render(scene, camera);
  const figure = host.closest("figure"); figure.classList.add("has-scene");
  if (still) { const once = () => { layout(); pose(0.12, 0); renderer.render(scene, camera); }; once(); host.classList.add("live"); figure.classList.add("soft"); dispatchEvent(new Event("scenechange")); new ResizeObserver(once).observe(host); return; }
  new ResizeObserver(layout).observe(host); now.p = goal();
  runWhileVisible(step, (dt, t) => {
    const g = goal(), on = g > 0.015; if (on !== host.classList.contains("live")) { host.classList.toggle("live", on); figure.classList.toggle("soft", on); dispatchEvent(new Event("scenechange")); }
    now.p = damp(now.p, g, 4.5, dt); pose(now.p, t); if (on || now.p > 0.01) renderer.render(scene, camera);
  });
}
