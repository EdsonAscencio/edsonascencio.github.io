import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Line, LineBasicMaterial,
  LineLoop, LineSegments, MathUtils, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial,
  SRGBColorSpace, TextureLoader, Vector3, AdditiveBlending,
} from "three";
import { buildDrone } from "./drone.js";
import { clamp, damp, ease, makeRenderer, runWhileVisible, studioLight } from "./studio.js";

const W = 4.5, D = 4, ROWS = 4, GAP = 1.16, ALT = 1.75;
const vertex = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const photoFrag = `
  varying vec2 vUv; uniform sampler2D uMap; uniform float uScan; uniform float uFade;
  void main() {
    vec3 c = texture2D(uMap, vUv).rgb;
    float rows = ${ROWS.toFixed(1)}, y = 1.0 - vUv.y, row = floor(min(y * rows, rows - 0.001));
    float along = mod(row, 2.0) < 0.5 ? vUv.x : 1.0 - vUv.x;
    float lead = uScan * rows - row - along;
    float seen = smoothstep(-0.012, 0.012, lead);
    float line = exp(-pow(lead / 0.02, 2.0)) * step(0.001, uScan) * step(uScan, 0.999);
    float g = dot(c, vec3(0.299, 0.587, 0.114));
    vec2 q = abs(fract(vUv * vec2(18.0, 16.0)) - 0.5);
    float grid = smoothstep(0.485, 0.5, max(q.x, q.y));
    vec3 raw = mix(vec3(0.05, 0.12, 0.15), vec3(0.16, 0.29, 0.33), g) + grid * 0.07;
    vec3 col = mix(raw, c * mix(1.0, 0.62, uFade), seen) + line * vec3(0.35, 1.0, 0.86);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }`;

const layerFrag = `
  varying vec2 vUv; uniform sampler2D uMap; uniform sampler2D uMask; uniform vec3 uPick; uniform vec3 uTint;
  uniform float uMix; uniform float uGain; uniform float uShow;
  void main() {
    float m = dot(texture2D(uMask, vUv).rgb, uPick), w = max(fwidth(m), 0.02);
    float fill = smoothstep(0.5 - w, 0.5 + w, m);
    float edge = 1.0 - smoothstep(0.0, 0.16 + w, abs(m - 0.5));
    vec3 c = mix(texture2D(uMap, vUv).rgb * uGain, uTint, uMix);
    c = mix(c, mix(uTint, vec3(1.0), 0.45), edge * 0.75);
    float a = max(fill * 0.94, edge * 0.7);
    gl_FragColor = vec4(mix(uTint, c, clamp(a * 4.0, 0.0, 1.0)), max(a, 0.055) * uShow);
    #include <colorspace_fragment>
  }`;

const loadTexture = (url, srgb) => new TextureLoader().loadAsync(url).then((t) => {
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8; return t;
});

export async function mountScan(host, { still, step }) {
  const [map, mask] = await Promise.all([loadTexture("/img/scan/photo.jpg", true), loadTexture("/img/scan/mask.webp", false)]);
  const { renderer, fit } = makeRenderer(host, { maxPixels: 2e6 });
  const scene = new Scene(), camera = new PerspectiveCamera(24, 1, 1, 80);
  const key = studioLight(renderer, scene, { level: 1.05 });
  const world = new Group(); world.rotation.y = -0.6; scene.add(world);

  const flat = new PlaneGeometry(W, D).rotateX(-Math.PI / 2);
  const ground = new Mesh(flat, new ShaderMaterial({ vertexShader: vertex, fragmentShader: photoFrag, uniforms: { uMap: { value: map }, uScan: { value: 0 }, uFade: { value: 0 } } }));
  world.add(ground);

  const rim = new BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new Vector3(x * W / 2, 0, z * D / 2)));
  const layers = [
    { pick: [1, 0, 0], tint: 0x2f95f0, mix: 0.68, gain: 1.2 },
    { pick: [0, 1, 0], tint: 0x22b893, mix: 0.2, gain: 1.12 },
    { pick: [0, 0, 1], tint: 0xf2f6f8, mix: 0.12, gain: 1.05 },
  ].map(({ pick, tint, mix, gain }, i) => {
    const mat = new ShaderMaterial({
      vertexShader: vertex, fragmentShader: layerFrag, transparent: true, depthWrite: false, side: DoubleSide,
      uniforms: { uMap: { value: map }, uMask: { value: mask }, uPick: { value: new Vector3(...pick) }, uTint: { value: new Color(tint) }, uMix: { value: mix }, uGain: { value: gain }, uShow: { value: 0 } },
    });
    const plane = new Mesh(flat, mat); plane.renderOrder = 10 + i * 2; world.add(plane);
    const edge = new LineLoop(rim, new LineBasicMaterial({ color: tint, transparent: true, opacity: 0, depthWrite: false })); edge.renderOrder = 11 + i * 2; plane.add(edge);
    return { plane, mat, edge: edge.material };
  });

  const posts = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: 0xbfe6e0, transparent: true, opacity: 0, depthWrite: false }));
  posts.geometry.setAttribute("position", new Float32BufferAttribute([[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([x, z]) => [x * W / 2, 0, z * D / 2, x * W / 2, 1, z * D / 2]), 3));
  world.add(posts);

  const route = [];
  for (let r = 0; r < ROWS; r++) for (let i = 0; i <= 24; i++) {
    const a = i / 24, x = (r % 2 ? 1 - a : a) - 0.5;
    route.push(new Vector3(x * W, 0.012, ((r + 0.5) / ROWS - 0.5) * D));
  }
  const track = new Line(new BufferGeometry().setFromPoints(route), new LineBasicMaterial({ color: 0x8ff5df, transparent: true, opacity: 0.75, depthWrite: false }));
  track.renderOrder = 2; world.add(track);

  const beamGeo = new BufferGeometry();
  const beamPos = new Float32BufferAttribute(new Array(36).fill(0), 3), beamFade = new Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0], 1);
  beamGeo.setAttribute("position", beamPos); beamGeo.setAttribute("aFade", beamFade);
  const beamMat = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uShow: { value: 0 } },
    vertexShader: `attribute float aFade; varying float vF; void main() { vF = aFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float vF; uniform float uShow; void main() { gl_FragColor = vec4(0.36, 0.95, 0.82, (0.06 + 0.34 * vF * vF) * uShow); }`,
  });
  const beam = new Mesh(beamGeo, beamMat); beam.renderOrder = 4; beam.frustumCulled = false; world.add(beam);

  const drone = buildDrone(), rig = new Group(); rig.add(drone.root); rig.scale.setScalar(0.4); world.add(rig);
  drone.cam.rotation.x = 1.25;
  key.position.set(-3, 9, 4);

  const tags = [...host.querySelectorAll("[data-tag]")];
  const size = { w: 1, h: 1, tags: [] };
  const layout = () => {
    size.w = host.clientWidth; size.h = host.clientHeight;
    if (!size.w || !size.h) return;
    size.tags = tags.map((tag) => tag.offsetWidth);
    fit(size.w, size.h); camera.aspect = size.w / size.h; camera.updateProjectionMatrix();
  };

  const now = { p: 0, x: 0, z: 0, y: ALT, bank: 0, pitch: 0, yaw: 0 };
  const v = new Vector3(), look = new Vector3();
  const goal = () => {
    const r = step.getBoundingClientRect(), vh = innerHeight;
    return clamp((vh * 0.35 - r.top) / (r.height - vh * 0.85));
  };

  const pose = (p, t, dt) => {
    const portrait = clamp((1.25 - camera.aspect) / 0.45), gap = MathUtils.lerp(0.8, GAP, portrait);
    const scan = clamp((p - 0.02) / 0.46), split = ease(clamp((p - 0.5) / 0.42));
    ground.material.uniforms.uScan.value = scan; ground.material.uniforms.uFade.value = split;
    const at = Math.min(scan * ROWS, ROWS - 1e-4), row = Math.floor(at), along = at - row, dir = row % 2 ? -1 : 1;
    const lane = (row + 0.5) / ROWS - 0.5, next = clamp((along - 0.9) / 0.1) * 0.5 - clamp((0.1 - along) / 0.1) * 0.5;
    const shift = (row === 0 && next < 0) || (row === ROWS - 1 && next > 0) ? 0 : next / ROWS;
    const tx = MathUtils.lerp((dir > 0 ? along - 0.5 : 0.5 - along) * W, 0.15, split), tz = MathUtils.lerp((lane + shift) * D, 0, split);
    const px = now.x, pz = now.z;
    now.x = damp(now.x, tx, 9, dt); now.z = damp(now.z, tz, 9, dt);
    const vx = (now.x - px) / Math.max(dt, 0.004), vz = (now.z - pz) / Math.max(dt, 0.004);
    now.bank = damp(now.bank, clamp(-vx * 0.07, -0.32, 0.32), 5, dt); now.pitch = damp(now.pitch, clamp(vz * 0.07, -0.26, 0.26), 5, dt);
    now.yaw = damp(now.yaw, split * 0.5, 4, dt);
    const lift = split * gap * 3;
    rig.position.set(now.x + Math.sin(t * 0.8) * 0.02, ALT + lift + split * 0.1 + Math.sin(t * 1.3) * 0.03, now.z);
    rig.rotation.set(now.pitch, now.yaw + 0.25, now.bank);
    drone.cam.rotation.x = MathUtils.lerp(1.25, 0.15, split);

    const on = clamp(p / 0.03) * (1 - clamp((p - 0.47) / 0.06));
    beamMat.uniforms.uShow.value = on; beam.visible = on > 0.01;
    if (beam.visible) {
      const s = D / ROWS / 2, x = clamp(now.x, -W / 2, W / 2), z = now.z, q = [[-0.12, -s], [0.12, -s], [0.12, s], [-0.12, s]];
      const top = [rig.position.x, rig.position.y - 0.1, rig.position.z + 0.3];
      for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; beamPos.setXYZ(i * 3, ...top); beamPos.setXYZ(i * 3 + 1, x + a[0], 0.015, z + a[1]); beamPos.setXYZ(i * 3 + 2, x + b[0], 0.015, z + b[1]); }
      beamPos.needsUpdate = true;
    }
    track.geometry.setDrawRange(0, Math.max(0, Math.ceil(scan * route.length))); track.material.opacity = 0.75 * (1 - split);

    layers.forEach(({ plane, mat, edge }, i) => {
      const f = ease(clamp((p - 0.5 - i * 0.045) / 0.34));
      plane.position.y = 0.02 + i * 0.004 + f * gap * (i + 1);
      mat.uniforms.uShow.value = clamp((p - 0.485) / 0.05); edge.opacity = 0.5 * f; plane.visible = p > 0.485;
    });
    posts.scale.y = Math.max(0.001, layers[2].plane.position.y); posts.material.opacity = 0.22 * split;

    const far = MathUtils.lerp(14.6, 19.2, portrait) + split * 2.2;
    const el = MathUtils.lerp(0.72, 0.5, split), az = Math.sin(t * 0.18) * 0.035 + split * 0.12;
    look.set((portrait - 1) * 1.1, MathUtils.lerp(0.75, MathUtils.lerp(1.45, 2.2, portrait), split) - (1 - portrait) * 0.25, 0);
    camera.position.set(look.x + Math.sin(az) * Math.cos(el) * far, look.y + Math.sin(el) * far, Math.cos(az) * Math.cos(el) * far); camera.lookAt(look);

    tags.forEach((tag, i) => {
      const y = i ? layers[i - 1].plane.position.y : 0;
      v.set(-W / 2, y, D / 2); world.localToWorld(v); v.project(camera);
      const show = clamp((p - 0.66 - i * 0.05) / 0.08);
      tag.style.transform = `translate3d(${Math.max(14 + size.tags[i] * 0.24, (v.x + 1) / 2 * size.w).toFixed(1)}px, ${((1 - v.y) / 2 * size.h).toFixed(1)}px, 0) translate(-24%, -50%)`;
      tag.style.opacity = show.toFixed(3);
    });
  };

  layout();
  const figure = host.closest("figure");
  host.classList.add("live"); figure.classList.add("has-scene");
  if (still) {
    const once = () => { layout(); for (let i = 0; i < 60; i++) pose(1, 0, 0.05); world.updateMatrixWorld(); renderer.render(scene, camera); };
    once(); new ResizeObserver(once).observe(host); return;
  }
  new ResizeObserver(layout).observe(host);
  now.p = goal();
  runWhileVisible(step, (dt, t) => {
    now.p = damp(now.p, goal(), 6, dt); pose(now.p, t, dt); drone.tick(dt);
    renderer.render(scene, camera);
  });
}
