import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Line,
  LineBasicMaterial, LineLoop, LineSegments, MathUtils, Mesh, PerspectiveCamera, PlaneGeometry,
  Scene, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector3,
} from "three";
import { loadDrone } from "./drone.js";
import { clamp, damp, ease, makeRenderer, runWhileVisible, studioLight } from "./studio.js";
import { buildVillage } from "./village.js";

const W = 4.5, D = 4, ROWS = 4, GAP = 1.16, ALT = 1.8, TALL = 0.36, BASE = 0.3;

const common = `
  uniform sampler2D uHeight; uniform float uScan; uniform float uFlat;
  float leadAt(vec2 uv) {
    float rows = ${ROWS.toFixed(1)}, y = 1.0 - uv.y, row = floor(min(y * rows, rows - 0.001));
    return uScan * rows - row - (mod(row, 2.0) < 0.5 ? uv.x : 1.0 - uv.x);
  }
  float growAt(vec2 uv) { float g = smoothstep(0.0, 0.42, leadAt(uv)); return g * (1.0 + 0.16 * sin(g * 3.14159)) * (1.0 - uFlat); }
  float tall(vec2 uv) { return texture2D(uHeight, uv).r * ${TALL.toFixed(3)}; }`;

const terrainVert = `${common}
  varying vec2 vUv; varying vec3 vAt; varying float vGrow;
  void main() {
    vUv = uv; vGrow = growAt(uv);
    vec3 p = position; p.y += tall(uv) * vGrow; vAt = p;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;

const lit = `
  uniform sampler2D uMap; uniform sampler2D uMask; uniform sampler2D uShade; uniform vec3 uEye; uniform vec3 uDrone; uniform float uTime;
  const vec3 SUN = vec3(-0.46, 0.76, 0.46);
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  vec3 slope(vec2 uv, float k) {
    vec2 e = vec2(1.6 / 1152.0, 1.6 / 1024.0);
    float dx = (tall(uv + vec2(e.x, 0)) - tall(uv - vec2(e.x, 0))) / (2.0 * e.x * ${W.toFixed(2)});
    float dz = -(tall(uv + vec2(0, e.y)) - tall(uv - vec2(0, e.y))) / (2.0 * e.y * ${D.toFixed(2)});
    return normalize(vec3(-dx * k, 1.0, -dz * k));
  }
  vec3 ripple(vec2 p) {
    float t = uTime * 0.35, e = 0.02; vec2 q = p * 9.0;
    float a = noise(q + t) + 0.5 * noise(q * 2.3 - t * 1.4), b = noise(q + vec2(e * 9.0, 0) + t) + 0.5 * noise((q + vec2(e * 9.0, 0)) * 2.3 - t * 1.4), c = noise(q + vec2(0, e * 9.0) + t) + 0.5 * noise((q + vec2(0, e * 9.0)) * 2.3 - t * 1.4);
    return normalize(vec3((a - b) * 0.09, 1.0, (a - c) * 0.09) * vec3(1.0, 1.0, 1.0));
  }
  vec3 wet(vec3 base, vec3 at, float gain) {
    vec3 v = normalize(uEye - at), n = ripple(at.xz), r = reflect(-v, n), h = normalize(v + normalize(SUN));
    float f = 0.06 + 0.94 * pow(1.0 - max(dot(v, n), 0.0), 3.2);
    vec3 sky = mix(vec3(0.44, 0.58, 0.68), vec3(0.9, 0.96, 1.0), smoothstep(0.1, 0.95, r.y + (noise(r.xz * 3.0 + uTime * 0.03) - 0.5) * 0.7));
    return mix(base, sky, clamp(f * gain, 0.0, 0.85)) + pow(max(dot(n, h), 0.0), 420.0) * 1.1;
  }
  float under(vec3 at) {
    vec2 d = at.xz - uDrone.xy; float r = length(d);
    return 1.0 - uDrone.z * (0.42 * exp(-r * r * 9.0) + 0.16 * exp(-r * r * 2.6));
  }`;

const groundFrag = `${common} ${lit}
  varying vec2 vUv; varying vec3 vAt; varying float vGrow; uniform float uDim;
  void main() {
    vec3 photo = texture2D(uMap, vUv).rgb;
    float lead = leadAt(vUv), seen = smoothstep(-0.01, 0.01, lead), g = clamp(vGrow, 0.0, 1.0);
    vec3 n = slope(vUv, vGrow);
    float sun = max(dot(n, normalize(SUN)), 0.0);
    vec3 c = photo * mix(1.0, 0.5 + 0.72 * sun, g) * mix(1.0, texture2D(uShade, vUv).r, g);
    float w = smoothstep(0.42, 0.6, texture2D(uMask, vUv).r);
    c = mix(c, wet(photo * vec3(0.72, 0.8, 0.86), vAt, 1.15), w * seen * (1.0 - uFlat));
    c *= under(vAt) * mix(1.0, 0.66, uDim);
    float grey = dot(photo, vec3(0.299, 0.587, 0.114));
    vec2 q = abs(fract(vUv * vec2(27.0, 24.0)) - 0.5);
    vec3 raw = mix(vec3(0.045, 0.115, 0.145), vec3(0.13, 0.25, 0.29), grey) + smoothstep(0.47, 0.5, max(q.x, q.y)) * 0.055;
    vec2 cell = vUv * vec2(230.0, 204.0);
    float point = smoothstep(0.42, 0.2, length(fract(cell) - 0.5)) * step(0.35, hash(floor(cell)));
    c = mix(c, mix(photo * 1.25, vec3(0.62, 1.0, 0.9), 0.5), point * exp(-max(lead, 0.0) * 9.0) * step(uScan, 0.999) * 0.9);
    c = mix(raw * under(vAt), c, seen) + exp(-pow(lead / 0.014, 2.0)) * step(0.001, uScan) * step(uScan, 0.999) * vec3(0.4, 1.0, 0.86);
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

const sideVert = `${common}
  attribute float aTop; varying vec2 vUv; varying float vY; varying float vLid; varying float vSeen;
  void main() {
    vUv = uv; vLid = tall(uv) * growAt(uv); vSeen = smoothstep(-0.01, 0.01, leadAt(uv));
    vec3 p = position; p.y = aTop > 0.5 ? vLid : ${(-BASE).toFixed(3)}; vY = p.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;
const sideFrag = `${common} ${lit}
  varying vec2 vUv; varying float vY; varying float vLid; varying float vSeen; uniform float uFace;
  void main() {
    float along = (vUv.x + vUv.y) * 40.0, wob = (noise(vec2(along, 1.0)) - 0.5) * 0.03, y = vY + wob;
    vec3 soil = mix(vec3(0.052, 0.036, 0.026), vec3(0.17, 0.105, 0.062), smoothstep(-0.05, -0.1, y));
    soil = mix(soil, vec3(0.28, 0.17, 0.095), smoothstep(-0.15, -0.21, y));
    soil *= 0.72 + 0.5 * noise(vec2(along * 3.0, y * 130.0)) * (0.6 + 0.6 * noise(vec2(along * 9.0, y * 300.0)));
    float w = smoothstep(0.45, 0.6, texture2D(uMask, vUv).r);
    soil = mix(soil, mix(vec3(0.05, 0.13, 0.17), vec3(0.2, 0.36, 0.42), smoothstep(-0.09, 0.0, vY)), w * smoothstep(-0.1, -0.085, y));
    vec3 leaf = texture2D(uMap, vUv).rgb * (0.22 + 0.5 * smoothstep(0.0, ${TALL.toFixed(2)}, vY));
    vec3 c = mix(soil, leaf, smoothstep(0.004, 0.02, vY - 0.03));
    c = mix(vec3(0.03, 0.075, 0.095), c, max(vSeen, 0.0)) * uFace;
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

const canopyFrag = `${common} ${lit}
  varying vec2 vUv; varying vec3 vAt; varying float vGrow; uniform float uShow;
  void main() {
    float m = texture2D(uMask, vUv).g;
    if (m < 0.5 || uShow < 0.01) discard;
    vec3 photo = texture2D(uMap, vUv).rgb, n = slope(vUv, 1.0);
    vec3 c = photo * (0.52 + 0.78 * max(dot(n, normalize(SUN)), 0.0)) * texture2D(uShade, vUv).r;
    if (!gl_FrontFacing) c = photo * vec3(0.2, 0.26, 0.2);
    c = mix(c, vec3(0.62, 0.98, 0.82), (1.0 - smoothstep(0.5, 0.62, m)) * 0.5);
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

const flatVert = `varying vec2 vUv; varying vec3 vAt; void main() { vUv = uv; vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const waterFrag = `${common} ${lit}
  varying vec2 vUv; varying vec3 vAt; uniform float uShow; uniform float uDeep;
  void main() {
    float m = texture2D(uMask, vUv).r, w = max(fwidth(m), 0.02), fill = smoothstep(0.5 - w, 0.5 + w, m);
    vec3 body = mix(texture2D(uMap, vUv).rgb, vec3(0.035, 0.24, 0.5), 0.72);
    vec3 c = mix(wet(body, vAt, 1.0), vec3(0.02, 0.12, 0.27), uDeep);
    c = mix(c, vec3(0.72, 0.9, 1.0), (1.0 - smoothstep(0.0, 0.12 + w, abs(m - 0.5))) * 0.75 * (1.0 - uDeep));
    gl_FragColor = vec4(c, fill * mix(0.95, 0.8, uDeep) * uShow);
    #include <colorspace_fragment>
  }`;

const load = (url, srgb) => new TextureLoader().loadAsync(url).then((t) => {
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8; return t;
});

export async function mountScan(host, { still, step }) {
  const [map, mask, height, shade, drone] = await Promise.all([
    load("/img/scan/photo.jpg", true), load("/img/scan/mask.webp"), load("/img/scan/height.webp"), load("/img/scan/shade.webp"), loadDrone(),
  ]);
  const { renderer, fit } = makeRenderer(host, { maxPixels: 2e6 });
  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 1, 80);
  const key = studioLight(renderer, scene, { level: 1.05 });
  Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4 });
  const world = new Group(); world.rotation.y = -0.6; scene.add(world);

  const u = {
    uMap: { value: map }, uMask: { value: mask }, uHeight: { value: height }, uShade: { value: shade }, uScan: { value: 0 }, uFlat: { value: 0 },
    uDim: { value: 0 }, uEye: { value: new Vector3() }, uDrone: { value: new Vector3() }, uTime: { value: 0 },
  };
  const small = matchMedia("(max-width: 820px)").matches, nx = small ? 230 : 380, nz = small ? 204 : 338;
  const sheet = new PlaneGeometry(W, D, nx, nz).rotateX(-Math.PI / 2), flat = new PlaneGeometry(W, D).rotateX(-Math.PI / 2);
  const ground = new Mesh(sheet, new ShaderMaterial({ vertexShader: terrainVert, fragmentShader: groundFrag, uniforms: u }));
  world.add(ground);

  [[0, 0, 1, 0, 1.0], [1, 0, 1, 1, 0.72], [1, 1, 0, 1, 0.55], [0, 1, 0, 0, 0.82]].forEach(([u0, v0, u1, v1, face]) => {
    const pos = [], uv = [], top = [], idx = [], n = nx;
    for (let i = 0; i <= n; i++) {
      const a = u0 + (u1 - u0) * (i / n), b = v0 + (v1 - v0) * (i / n);
      for (const t of [1, 0]) { pos.push((a - 0.5) * W, 0, (0.5 - b) * D); uv.push(a, b); top.push(t); }
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new Float32BufferAttribute(uv, 2)); g.setAttribute("aTop", new Float32BufferAttribute(top, 1)); g.setIndex(idx);
    const m = new Mesh(g, new ShaderMaterial({ vertexShader: sideVert, fragmentShader: sideFrag, side: DoubleSide, uniforms: { ...u, uFace: { value: face } } }));
    m.frustumCulled = false; world.add(m);
  });

  const show = [0, 1, 2].map(() => ({ value: 0 }));
  const planes = [0, 1, 2].map(() => { const g = new Group(); world.add(g); return g; });
  const sheetOf = (deep, y) => { const m = new Mesh(flat, new ShaderMaterial({ vertexShader: flatVert, fragmentShader: waterFrag, transparent: true, depthWrite: false, side: DoubleSide, uniforms: { ...u, uShow: show[0], uDeep: { value: deep } } })); m.position.y = y; m.renderOrder = deep ? 9 : 10; return m; };
  planes[0].add(sheetOf(1, -0.035), sheetOf(0, 0));
  const canopy = new Mesh(sheet, new ShaderMaterial({ vertexShader: terrainVert, fragmentShader: canopyFrag, side: DoubleSide, uniforms: { ...u, uFlat: { value: 0 }, uShow: show[1] } }));
  planes[1].add(canopy);
  const village = buildVillage(map, W, D); planes[2].add(village);

  const rim = new BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new Vector3(x * W / 2, 0, z * D / 2)));
  const rims = [0x6db8ff, 0x5ee0b8, 0xf2f6f8].map((tint, i) => {
    const line = new LineLoop(rim, new LineBasicMaterial({ color: new Color(tint), transparent: true, opacity: 0, depthWrite: false })); line.renderOrder = 12; planes[i].add(line);
    return line.material;
  });
  const posts = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: 0xbfe6e0, transparent: true, opacity: 0, depthWrite: false }));
  posts.geometry.setAttribute("position", new Float32BufferAttribute([[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([x, z]) => [x * W / 2, 0, z * D / 2, x * W / 2, 1, z * D / 2]), 3));
  posts.renderOrder = 12; world.add(posts);

  const route = [];
  for (let r = 0; r < ROWS; r++) for (let i = 0; i <= 24; i++) route.push(new Vector3(((r % 2 ? 1 - i / 24 : i / 24) - 0.5) * W, ALT - 0.12, ((r + 0.5) / ROWS - 0.5) * D));
  const track = new Line(new BufferGeometry().setFromPoints(route), new LineBasicMaterial({ color: 0x8ff5df, transparent: true, opacity: 0, depthWrite: false }));
  track.renderOrder = 3; world.add(track);

  const beamGeo = new BufferGeometry(), beamPos = new Float32BufferAttribute(new Array(36).fill(0), 3);
  beamGeo.setAttribute("position", beamPos); beamGeo.setAttribute("aFade", new Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 1));
  const beamMat = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uShow: { value: 0 } },
    vertexShader: `attribute float aFade; varying float vF; void main() { vF = aFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float vF; uniform float uShow; void main() { gl_FragColor = vec4(0.36, 0.95, 0.82, (0.05 + 0.26 * vF * vF) * uShow); }`,
  });
  const beam = new Mesh(beamGeo, beamMat); beam.renderOrder = 14; beam.frustumCulled = false; world.add(beam);

  const rig = new Group(); rig.add(drone.root); rig.scale.setScalar(0.45); world.add(rig);
  key.position.set(-4, 9, 4.5);

  const tags = [...host.querySelectorAll("[data-tag]")], size = { w: 1, h: 1, tags: [] };
  const layout = () => {
    size.w = host.clientWidth; size.h = host.clientHeight;
    if (!size.w || !size.h) return;
    size.tags = tags.map((tag) => tag.offsetWidth);
    fit(size.w, size.h); camera.aspect = size.w / size.h; camera.updateProjectionMatrix();
  };

  const now = { p: 0, x: 0, z: 0, bank: 0, pitch: 0, yaw: 0 }, v = new Vector3(), look = new Vector3(), lens = new Vector3();
  const goal = () => {
    const r = step.getBoundingClientRect(), vh = innerHeight;
    return clamp((vh * 0.35 - r.top) / (r.height - vh * 0.85));
  };

  const pose = (p, t, dt) => {
    const portrait = clamp((1.25 - camera.aspect) / 0.45), gap = MathUtils.lerp(0.82, GAP, portrait);
    const scan = clamp((p - 0.02) / 0.46), split = ease(clamp((p - 0.52) / 0.42)), parted = p > 0.515;
    const wide = scan * (1 + 0.45 / ROWS);
    u.uScan.value = wide; u.uTime.value = t; u.uFlat.value = parted ? clamp(0.6 + split * 2) : 0; u.uDim.value = split;

    const at = Math.min(wide * ROWS, ROWS - 1e-4), row = Math.floor(at), along = at - row, dir = row % 2 ? -1 : 1;
    const next = clamp((along - 0.9) / 0.1) * 0.5 - clamp((0.1 - along) / 0.1) * 0.5;
    const shift = (row === 0 && next < 0) || (row === ROWS - 1 && next > 0) ? 0 : next / ROWS;
    const home = Math.max(split, ease(clamp((wide - 0.97) / 0.12)));
    const tx = MathUtils.lerp((dir > 0 ? along - 0.5 : 0.5 - along) * W * 0.94, 0.15, home), tz = MathUtils.lerp(((row + 0.5) / ROWS - 0.5 + shift) * D, 0, home);
    const px = now.x, pz = now.z, k = Math.max(dt, 0.004);
    now.x = damp(now.x, tx, 9, dt); now.z = damp(now.z, tz, 9, dt);
    now.bank = damp(now.bank, clamp(-(now.x - px) / k * 0.07, -0.3, 0.3), 5, dt); now.pitch = damp(now.pitch, clamp((now.z - pz) / k * 0.07, -0.24, 0.24), 5, dt);
    now.yaw = damp(now.yaw, split * 0.5, 4, dt);
    const lift = split * gap * 3;
    rig.position.set(now.x + Math.sin(t * 0.8) * 0.02, ALT + lift + split * 0.05 + Math.sin(t * 1.3) * 0.03, now.z);
    rig.rotation.set(now.pitch, now.yaw + 0.25, now.bank); drone.cam.rotation.x = MathUtils.lerp(1.2, 0.12, split);
    u.uDrone.value.set(now.x + 0.35, now.z - 0.3, 1 - split);

    const on = clamp(p / 0.03) * (1 - clamp((scan - 0.985) / 0.015));
    beamMat.uniforms.uShow.value = on; beam.visible = on > 0.01;
    if (beam.visible) {
      const s = D / ROWS / 2, x = clamp(now.x, -W / 2, W / 2), z = now.z, q = [[-0.1, -s], [0.1, -s], [0.1, s], [-0.1, s]];
      rig.updateMatrixWorld(true); lens.set(0, 0, 0); drone.cam.localToWorld(lens); world.worldToLocal(lens);
      for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; beamPos.setXYZ(i * 3, lens.x, lens.y, lens.z); beamPos.setXYZ(i * 3 + 1, x + a[0], 0.06, z + a[1]); beamPos.setXYZ(i * 3 + 2, x + b[0], 0.06, z + b[1]); }
      beamPos.needsUpdate = true;
    }
    track.geometry.setDrawRange(0, Math.max(0, Math.ceil(clamp(wide) * route.length))); track.material.opacity = 0.32 * on;

    planes.forEach((plane, i) => {
      const f = ease(clamp((p - 0.52 - i * 0.045) / 0.34));
      plane.position.y = 0.004 + f * gap * (i + 1); rims[i].opacity = 0.42 * f; show[i].value = parted ? 1 : 0;
      if (i < 2) plane.visible = parted;
    });
    village.children.forEach((unit) => {
      const [a, b] = unit.userData.at, r = Math.min(ROWS - 1, Math.floor(b * ROWS)), lead = wide * ROWS - r - (r % 2 ? 1 - a : a), g = MathUtils.smoothstep(lead, 0.02, 0.42);
      unit.visible = g > 0.01; unit.scale.y = Math.max(0.01, g * (1 + 0.2 * Math.sin(g * Math.PI)));
    });
    posts.scale.y = Math.max(0.001, planes[2].position.y); posts.material.opacity = 0.2 * split;

    const far = MathUtils.lerp(14.2, 18, portrait) + split * MathUtils.lerp(2.6, 3.6, portrait), el = MathUtils.lerp(0.62, 0.47, split), az = Math.sin(t * 0.18) * 0.04 - 0.1 + scan * 0.16 + split * 0.1;
    look.set((portrait - 1) * 1.1, MathUtils.lerp(0.7, MathUtils.lerp(1.45, 2.2, portrait), split) - (1 - portrait) * 0.25, 0);
    camera.position.set(look.x + Math.sin(az) * Math.cos(el) * far, look.y + Math.sin(el) * far, Math.cos(az) * Math.cos(el) * far); camera.lookAt(look);
    world.updateMatrixWorld(); world.worldToLocal(u.uEye.value.copy(camera.position));

    tags.forEach((tag, i) => {
      v.set(-W / 2, i ? planes[i - 1].position.y : 0, D / 2); world.localToWorld(v); v.project(camera);
      tag.style.transform = `translate3d(${Math.max(14 + size.tags[i] * 0.7, (v.x + 1) / 2 * size.w).toFixed(1)}px, ${((1 - v.y) / 2 * size.h).toFixed(1)}px, 0) translate(-70%, -50%)`;
      tag.style.opacity = clamp((p - 0.68 - i * 0.05) / 0.08).toFixed(3);
    });
  };

  layout();
  if (!still) { pose(0.75, 0, 0.016); renderer.render(scene, camera); }
  const figure = host.closest("figure");
  host.classList.add("live"); figure.classList.add("has-scene");
  if (still) {
    const once = () => { layout(); for (let i = 0; i < 60; i++) pose(1, 0, 0.05); renderer.render(scene, camera); };
    once(); new ResizeObserver(once).observe(host); return;
  }
  new ResizeObserver(layout).observe(host);
  now.p = goal();
  runWhileVisible(step, (dt, t) => {
    now.p = damp(now.p, goal(), 6, dt); pose(now.p, t, dt); drone.tick(dt);
    renderer.render(scene, camera);
  });
}
