import {
  AdditiveBlending, BackSide, BufferAttribute, Color, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace,
  TextureLoader, Vector2, Vector3, Vector4,
} from "three";
import { clamp, damp, ease, makeRenderer, runWhileVisible } from "./studio.js";

const RAD = Math.PI / 180, FOV = 26, HALF = 2 * Math.tan((FOV / 2) * RAD);

const STOPS = [
  { in: 0, out: 0, at: [-62, -4], w: 2.36, h: 2.36, tilt: 0, head: 0 },
  { in: 0.13, out: 0.2, at: [-71, -13.5], w: 1.36, h: 1.72, tilt: 0, head: 0 },
  { in: 0.36, out: 0.44, at: [-76.93, -12.05], w: 0.0118, h: 0.0132, tilt: 54, head: 52 },
  { in: 0.61, out: 0.69, at: [-73.3, -3.75], w: 0.205, h: 0.12, tilt: 26, head: -6 },
  { in: 0.88, out: 1, at: [-73.42, -4.13], w: 0.0125, h: 0.0172, tilt: 46, head: 24 },
];

const PLACES = [
  { at: [-77.03, -12.05], on: 2 }, { at: [-76.4, -3.25], on: 3 }, { at: [-68.6, -3.42], on: 3 }, { at: [-71.6, -4.72], on: 3 },
  { at: [-73.25, -3.75], on: 4 }, { at: [-73.58, -4.5], on: 4 },
];

const geo = `
  uniform float uEx;
  vec3 onGlobe(vec2 deg, float h) {
    vec2 a = radians(deg); float r = 1.0 + h * uEx / 6371000.0;
    return r * vec3(cos(a.y) * cos(a.x), sin(a.y), -cos(a.y) * sin(a.x));
  }`;

const reliefVert = `${geo}
  uniform vec4 uBox; uniform vec3 uSpan; uniform sampler2D uHeight;
  varying vec2 vUv; varying vec3 vAt;
  void main() {
    vUv = uv; float v = texture2D(uHeight, uv).r;
    vAt = onGlobe(mix(uBox.xy, uBox.zw, uv), v * v * uSpan.y * uSpan.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
  }`;
const reliefFrag = `
  uniform sampler2D uMap; uniform float uShow; uniform float uEdge; uniform vec3 uEye; uniform float uHigh; uniform float uTime;
  varying vec2 vUv; varying vec3 vAt;
  void main() {
    vec2 q = min(vUv, 1.0 - vUv); float a = uShow * mix(1.0, smoothstep(0.0, uEdge, min(q.x, q.y)), step(0.0001, uEdge));
    if (a < 0.004) discard;
    vec3 c = texture2D(uMap, vUv).rgb, n = normalize(vAt), v = normalize(uEye - vAt), sun = normalize(vec3(-0.35, 0.62, 0.7));
    float sea = smoothstep(0.02, 0.09, c.b - c.r), face = max(dot(n, v), 0.0);
    c += sea * pow(max(dot(n, normalize(v + sun)), 0.0), 26.0) * vec3(0.1, 0.17, 0.19);
    float far = smoothstep(1.6, 7.0, distance(uEye, vAt) / uHigh);
    c = mix(c, vec3(0.3, 0.47, 0.55), far * 0.75);
    float rim = pow(1.0 - face, 3.2) * smoothstep(0.35, 1.6, uHigh);
    c = mix(c * mix(1.0, 0.45 + 0.75 * smoothstep(-0.25, 0.75, dot(n, sun)), smoothstep(0.35, 1.6, uHigh)), vec3(0.25, 0.62, 0.78), rim * 0.75);
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
  }`;

const airVert = `varying vec3 vN; varying vec3 vP; void main() { vN = normalize(position); vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const airFrag = `
  varying vec3 vN; varying vec3 vP; uniform vec3 uEye; uniform float uShow;
  void main() {
    float e = length(cross(uEye, normalize(vP - uEye)));
    float g = exp(-max(e - 1.0, 0.0) * 26.0) * step(0.985, e);
    gl_FragColor = vec4(vec3(0.24, 0.6, 0.78) * g * uShow * 0.8, g);
  }`;

const lineVert = `${geo}
  attribute vec3 aA; attribute vec3 aB; attribute vec2 aT; uniform vec2 uRes; uniform float uWide; uniform float uSink;
  varying float vT; varying float vSide;
  void main() {
    vec4 a = projectionMatrix * modelViewMatrix * vec4(onGlobe(aA.xy, aA.z * uSink), 1.0), b = projectionMatrix * modelViewMatrix * vec4(onGlobe(aB.xy, aB.z * uSink), 1.0);
    vec2 pa = a.xy / a.w * uRes, pb = b.xy / b.w * uRes, d = pb - pa; d = length(d) > 0.0001 ? normalize(d) : vec2(1.0, 0.0);
    float wide = uWide + 1.5; vec4 p = mix(a, b, position.x);
    p.xy += (vec2(-d.y, d.x) * position.y * wide + d * (position.x * 2.0 - 1.0) * wide * 0.4) / uRes * p.w;
    vT = mix(aT.x, aT.y, position.x); vSide = position.y * wide; gl_Position = p;
    if (a.w < 0.0 || b.w < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const lineFrag = `
  uniform vec3 uColor; uniform float uShow; uniform float uDraw; uniform float uWide; uniform float uTime; uniform float uFlow;
  varying float vT; varying float vSide;
  void main() {
    float on = step(vT, uDraw), k = 1.0 - smoothstep(uWide * 0.5 - 0.5, uWide * 0.5 + 1.0, abs(vSide));
    float run = smoothstep(0.72, 1.0, fract(vT * 7.0 - uTime * 0.32)) * uFlow;
    float a = k * on * uShow * mix(1.0, 0.72 + 0.28 * run, step(0.001, uFlow));
    if (a < 0.004) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), run * 0.85), a);
    #include <colorspace_fragment>
  }`;

const dotVert = `${geo}
  attribute vec3 aAt; attribute float aWait; uniform vec2 uRes; uniform float uSize; uniform float uIn; uniform vec3 uEye;
  varying vec2 vQ; varying float vIn; varying float vFace;
  void main() {
    vec3 at = onGlobe(aAt.xy, aAt.z); vec4 p = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
    vIn = clamp((uIn * 1.35 - aWait) / 0.35, 0.0, 1.0); vFace = smoothstep(0.04, 0.2, dot(normalize(at), normalize(uEye - at)));
    vQ = position.xy; p.xy += position.xy * uSize / uRes * p.w; gl_Position = p;
  }`;
const dotFrag = `
  uniform float uShow; varying vec2 vQ; varying float vIn; varying float vFace;
  void main() {
    float r = length(vQ), pop = vIn * (2.0 - vIn), core = 1.0 - smoothstep(0.2, 0.28, r / max(pop, 0.01)), halo = exp(-r * r * 7.0) * 0.5 * pop;
    float ring = (1.0 - smoothstep(0.0, 0.08, abs(r - vIn * 0.95))) * (1.0 - vIn) * 0.8;
    float a = max(core, max(halo, ring)) * uShow * vFace * step(0.001, vIn);
    if (a < 0.004) discard;
    gl_FragColor = vec4(mix(vec3(0.36, 0.95, 0.82), vec3(1.0), core), a);
    #include <colorspace_fragment>
  }`;

const load = (url, srgb) => new TextureLoader().loadAsync(url).then((t) => {
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = srgb ? 8 : 1; return t;
});
const globe = (lon, lat, r = 1, out = new Vector3()) => {
  const a = lon * RAD, b = lat * RAD; return out.set(Math.cos(b) * Math.cos(a), Math.sin(b), -Math.cos(b) * Math.sin(a)).multiplyScalar(r);
};

function flight(a, b, da, db) {
  const kx = Math.cos(((a.at[1] + b.at[1]) / 2) * RAD), dx = (b.at[0] - a.at[0]) * kx * RAD, dy = (b.at[1] - a.at[1]) * RAD, u1 = Math.hypot(dx, dy), rho = 1.25, r2 = rho * rho;
  if (u1 < 1e-5) return (s) => ({ far: da * (db / da) ** s, go: s });
  const b0 = (db * db - da * da + r2 * r2 * u1 * u1) / (2 * da * r2 * u1), b1 = (db * db - da * da - r2 * r2 * u1 * u1) / (2 * db * r2 * u1);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), S = (Math.log(Math.sqrt(b1 * b1 + 1) - b1) - r0) / rho;
  return (s) => ({ far: (da * Math.cosh(r0)) / Math.cosh(rho * s * S + r0), go: ((da / (r2 * u1)) * (Math.cosh(r0) * Math.tanh(rho * s * S + r0) - Math.sinh(r0))) });
}

export async function mountAtlas(host, { still, step }) {
  const names = ["globe", "latam", "west", "lima", "road"];
  const [data, ...tex] = await Promise.all([
    fetch("/geo/map.json").then((r) => r.json()),
    ...names.map((n) => load(`/geo/${n}.webp`, true)), ...names.map((n) => load(`/geo/${n}_h.webp`)),
  ]);
  const { renderer, fit } = makeRenderer(host, { maxPixels: 2e6 });
  renderer.shadowMap.enabled = false;
  const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 0.01, 20);
  const u = { uEx: { value: 12 }, uEye: { value: new Vector3() }, uHigh: { value: 4 }, uTime: { value: 0 }, uRes: { value: new Vector2(1, 1) } };
  const small = matchMedia("(max-width: 820px)").matches;

  const land = names.map((n, i) => {
    const m = data.meta[n], [w, h] = m.grid, cut = small ? 0.62 : 1;
    const mesh = new Mesh(new PlaneGeometry(1, 1, Math.round((w - 1) * cut), Math.round((h - 1) * cut)), new ShaderMaterial({
      vertexShader: reliefVert, fragmentShader: reliefFrag, transparent: i > 0,
      uniforms: { ...u, uMap: { value: tex[i] }, uHeight: { value: tex[i + 5] }, uBox: { value: new Vector4(...m.box) }, uSpan: { value: new Vector3(m.lo, m.hi - m.lo, n === "road" ? 9 : 1) }, uShow: { value: 1 }, uEdge: { value: i ? [0, 0.05, 0.1, 0.16, 0.16][i] : 0 } },
    }));
    mesh.frustumCulled = false; mesh.renderOrder = i;
    if (i) mesh.onBeforeRender = (r) => r.clearDepth();
    scene.add(mesh); return mesh;
  });
  const air = new Mesh(new SphereGeometry(1.16, 96, 64), new ShaderMaterial({ vertexShader: airVert, fragmentShader: airFrag, transparent: true, depthWrite: false, side: BackSide, blending: AdditiveBlending, uniforms: { ...u, uShow: { value: 1 } } }));
  air.renderOrder = -1; scene.add(air);

  const quad = (box, set) => {
    const g = new InstancedBufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(box), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    Object.entries(set).forEach(([k, [v, n]]) => g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(v), n)));
    return g;
  };
  const line = (paths, q, { color, wide, flow = 0, sink = 1 }) => {
    const a = [], b = [], t = [];
    paths.forEach((p) => {
      const run = [0]; for (let i = 1; i < p.length; i++) run.push(run[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
      for (let i = 1; i < p.length; i++) { a.push(p[i - 1][0] / q, p[i - 1][1] / q, p[i - 1][2]); b.push(p[i][0] / q, p[i][1] / q, p[i][2]); t.push(run[i - 1] / run.at(-1), run[i] / run.at(-1)); }
    });
    const m = new Mesh(quad([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0], { aA: [a, 3], aB: [b, 3], aT: [t, 2] }), new ShaderMaterial({
      vertexShader: lineVert, fragmentShader: lineFrag, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { ...u, uColor: { value: new Color(color) }, uWide: { value: wide }, uShow: { value: 0 }, uDraw: { value: 1 }, uFlow: { value: flow }, uSink: { value: sink } },
    }));
    m.frustumCulled = false; m.renderOrder = 10; scene.add(m); return m;
  };
  const rest = line(data.borders.filter((b) => !b.on).map((b) => b.p), 100, { color: 0xdfeee9, wide: 1 });
  const eight = line(data.borders.filter((b) => b.on).map((b) => b.p), 100, { color: 0x9ff3df, wide: 1.7 });
  const lima = line(data.lima, 1e4, { color: 0xd8fff4, wide: 1.6 });
  const rivers = line(data.rivers, 1e3, { color: 0x74f0d6, wide: 4, flow: 1 });
  const road = line([data.road], 1e4, { color: 0x74f0d6, wide: 4, flow: 1, sink: 0 });
  const roadEdge = line([data.road], 1e4, { color: 0x06231f, wide: 7.5, sink: 0 }); roadEdge.renderOrder = 9;

  const dots = (list, size) => {
    const order = list.map((d, i) => [d[1], i]).sort((a, b) => b[0] - a[0]), wait = []; order.forEach(([, i], k) => { wait[i] = k / list.length; });
    const m = new Mesh(quad([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], { aAt: [list.flat(), 3], aWait: [wait, 1] }), new ShaderMaterial({
      vertexShader: dotVert, fragmentShader: dotFrag, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { ...u, uSize: { value: size }, uIn: { value: 0 }, uShow: { value: 0 } },
    }));
    m.frustumCulled = false; m.renderOrder = 12; scene.add(m); return m;
  };
  const cities = dots(data.dots.map(([x, y, h]) => [x / 100, y / 100, h]), 11);
  const ends = dots(PLACES.filter((p) => p.on === 4).map((p) => [...p.at, 0]), 17);

  const tags = [...host.querySelectorAll("[data-tag]")], size = { w: 1, h: 1, tags: [] };
  let legs = [];
  const layout = () => {
    size.w = host.clientWidth; size.h = host.clientHeight;
    if (!size.w || !size.h) return;
    size.tags = tags.map((t) => t.offsetWidth);
    fit(size.w, size.h); camera.aspect = size.w / size.h;
    renderer.getDrawingBufferSize(u.uRes.value); const px = u.uRes.value.x / size.w;
    STOPS.forEach((s) => { s.far = Math.max(s.h / HALF, s.w / (HALF * camera.aspect)); });
    legs = STOPS.slice(1).map((s, i) => flight(STOPS[i], s, STOPS[i].far, s.far));
    [[rest, 1], [eight, 1.7], [lima, 1.5], [rivers, 3.6], [road, 3.6], [roadEdge, 7]].forEach(([m, w]) => { m.material.uniforms.uWide.value = w * px; });
    const k = clamp(Math.min(size.w, size.h) / 560, 0.62, 1);
    cities.material.uniforms.uSize.value = 11 * px * k; ends.material.uniforms.uSize.value = 17 * px;
  };

  const now = { p: 0, stop: -1 }, up = new Vector3(), east = new Vector3(), north = new Vector3(), fwd = new Vector3(), at = new Vector3(), v = new Vector3(), v2 = new Vector3();
  const near = (p, i, a = 0.09) => clamp(1 - Math.max(STOPS[i].in - p, p - STOPS[i].out, 0) / a);
  const goal = () => { const r = step.getBoundingClientRect(), vh = innerHeight; return clamp((vh * 0.3 - r.top) / (r.height - vh * 0.75)); };

  const pose = (p, t) => {
    let i = 0; while (i < STOPS.length - 2 && p > STOPS[i + 1].out) i++;
    const a = STOPS[i], b = STOPS[i + 1], raw = clamp((p - a.out) / (b.in - a.out)), s = i ? ease(raw) : 1 - (1 - raw) ** 2, f = legs[i](s), turn = ease(clamp((raw - 0.35) / 0.65)), hold = clamp((p - b.in) / Math.max(b.out - b.in, 0.01));
    const lon = a.at[0] + (b.at[0] - a.at[0]) * f.go, lat = a.at[1] + (b.at[1] - a.at[1]) * f.go, far = f.far * (1 - hold * 0.06);
    const tilt = (a.tilt + (b.tilt - a.tilt) * turn) * RAD, head = (a.head + (b.head - a.head) * turn + (i ? hold * 5 + Math.sin(t * 0.16) * 0.8 : 0)) * RAD;
    globe(lon, lat, 1, up); east.set(-Math.sin(lon * RAD), 0, -Math.cos(lon * RAD)); north.crossVectors(up, east).normalize();
    fwd.copy(north).multiplyScalar(Math.cos(head)).addScaledVector(east, Math.sin(head));
    at.copy(up); camera.position.copy(at).addScaledVector(up, Math.cos(tilt) * far).addScaledVector(fwd, -Math.sin(tilt) * far);
    camera.up.copy(fwd).multiplyScalar(Math.cos(tilt)).addScaledVector(up, Math.sin(tilt));
    camera.near = far * 0.08; camera.far = far + 2.4; camera.updateProjectionMatrix(); camera.lookAt(at); camera.updateMatrixWorld();

    const z = Math.log10(far), high = camera.position.length() - 1;
    u.uEye.value.copy(camera.position); u.uHigh.value = high; u.uTime.value = t;
    u.uEx.value = z > -0.35 ? 9 + clamp((z + 0.35) / 0.95) * 5 : 1.7 + clamp((z + 1.55) / 1.2) * 7.3;
    const show = (m, k) => { m.material.uniforms.uShow.value = k; m.visible = k > 0.004; };
    show(land[1], 1); show(land[2], clamp((0.25 - z) / 0.45)); show(land[3], lat < -8 ? clamp((-0.75 - z) / 0.35) : 0); show(land[4], lat > -8 ? clamp((-0.75 - z) / 0.35) : 0);
    show(air, clamp((z + 0.2) / 0.5));
    show(rest, 0.3 * clamp((z - 0.05) / 0.3)); show(eight, 0.85 * clamp((z - 0.05) / 0.3) * clamp(p / 0.05));
    show(cities, clamp((z - 0.02) / 0.22)); cities.material.uniforms.uIn.value = clamp((p - 0.015) / 0.13);
    show(lima, 0.8 * near(p, 2, 0.05)); lima.material.uniforms.uDraw.value = 1;
    show(rivers, near(p, 3)); rivers.material.uniforms.uDraw.value = ease(clamp((p - 0.53) / 0.11));
    const drawn = ease(clamp((p - 0.79) / 0.13)), k = near(p, 4, 0.08);
    show(road, k); show(roadEdge, 0.55 * k); road.material.uniforms.uDraw.value = roadEdge.material.uniforms.uDraw.value = drawn;
    show(ends, k); ends.material.uniforms.uIn.value = clamp((p - 0.8) / 0.12);

    tags.forEach((tag, j) => {
      const q = PLACES[j]; globe(...q.at, 1, v); v.project(camera);
      const x = clamp((v.x + 1) / 2 * size.w, size.tags[j] / 2 + 12, size.w - size.tags[j] / 2 - 12), y = (1 - v.y) / 2 * size.h;
      tag.style.transform = `translate3d(${x.toFixed(1)}px, ${(y - 14).toFixed(1)}px, 0) translate(-50%, -100%)`;
      tag.style.opacity = clamp(near(p, q.on, 0.05) * 1.4 - 0.4).toFixed(3);
    });
    const cur = p < 0.27 ? 0 : p < 0.52 ? 1 : p < 0.78 ? 2 : 3;
    if (cur !== now.stop) { now.stop = cur; step.querySelectorAll("[data-stop]").forEach((el, j) => el.classList.toggle("at", j === cur)); }
  };

  layout();
  if (!still) [0.4, 0.95, 0.65].forEach((p) => { pose(p, 0); renderer.render(scene, camera); });
  host.classList.add("live"); host.closest("figure").classList.add("has-scene");
  if (still) {
    const once = () => { layout(); pose(0.18, 0); renderer.render(scene, camera); };
    once(); new ResizeObserver(once).observe(host); return;
  }
  step.classList.add("tour");
  new ResizeObserver(layout).observe(host);
  now.p = goal();
  runWhileVisible(step, (dt, t) => { now.p = damp(now.p, goal(), 5, dt); pose(now.p, t); renderer.render(scene, camera); });
}
