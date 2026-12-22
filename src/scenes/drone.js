import {
  BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry,
  DoubleSide, Group, LatheGeometry, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, SRGBColorSpace,
  Vector2, Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const UP = new Vector3(0, 1, 0);

function sweep(rows, { rings = 48, seg = 48, from = 0, to = 1, inflate = 0 } = {}) {
  const path = new CatmullRomCurve3(rows.map((r) => new Vector3(r[0], r[1], r[2])));
  const size = new CatmullRomCurve3(rows.map((r) => new Vector3(r[3], r[4], r[5] ?? 3)));
  const pos = [], uv = [], idx = [];
  const p = new Vector3(), d = new Vector3(), t = new Vector3(), s = new Vector3(), u = new Vector3();
  for (let i = 0; i <= rings; i++) {
    const f = from + (to - from) * (i / rings);
    path.getPoint(f, p); size.getPoint(f, d); path.getTangent(f, t);
    s.crossVectors(UP, t).normalize(); u.crossVectors(t, s).normalize();
    const w = Math.max(0.001, d.x) + inflate, h = Math.max(0.001, d.y) + inflate, e = 2 / Math.max(2, d.z);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
      const x = w * Math.sign(c) * Math.abs(c) ** e, y = h * Math.sign(n) * Math.abs(n) ** e;
      pos.push(p.x + s.x * x + u.x * y, p.y + s.y * x + u.y * y, p.z + s.z * x + u.z * y);
      uv.push((k / seg) * 4, f * 4);
    }
  }
  for (let i = 0; i < rings; i++) for (let k = 0; k < seg; k++) {
    const a = i * (seg + 1) + k, b = a + seg + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal, v = new Vector3(), q = new Vector3();
  for (let i = 0; i <= rings; i++) {
    const a = i * (seg + 1), b = a + seg;
    v.fromBufferAttribute(nrm, a).add(q.fromBufferAttribute(nrm, b)).normalize();
    nrm.setXYZ(a, v.x, v.y, v.z); nrm.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

function grain() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const x = c.getContext("2d"), im = x.createImageData(256, 256);
  let seed = 7;
  for (let i = 0; i < im.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = 118 + (seed % 38);
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(3, 3);
  return t;
}

function propBlur() {
  const n = 512, c = document.createElement("canvas"); c.width = c.height = n;
  const x = c.getContext("2d"), im = x.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = (i + 0.5) / n * 2 - 1, dy = (j + 0.5) / n * 2 - 1, r = Math.hypot(dx, dy);
    if (r > 1) continue;
    const turn = ((Math.atan2(dy, dx) / Math.PI) % 1 + 1) % 1;
    const smear = Math.exp(-turn * 3.4) * Math.min(1, turn * 26) + 0.16;
    const span = Math.min(1, Math.max(0, (r - 0.1) / 0.12)) * Math.min(1, (1 - r) / 0.03);
    const rim = 0.8 + 0.55 * Math.exp(-(((r - 0.965) / 0.022) ** 2));
    const o = (j * n + i) * 4, light = r > 0.93 ? 150 : 42 + 26 * r;
    im.data[o] = light; im.data[o + 1] = light + 3; im.data[o + 2] = light + 7;
    im.data[o + 3] = Math.min(255, 255 * smear * span * rim * (0.72 - 0.26 * r));
  }
  x.putImageData(im, 0, 0);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function blade() {
  const pos = [], idx = [], rings = 26, seg = 14;
  for (let i = 0; i <= rings; i++) {
    const f = i / rings, r = 0.08 + 1.06 * f;
    const chord = (0.052 + 0.075 * Math.sin(Math.PI * Math.min(1, f * 1.15 + 0.08))) * (1 - 0.55 * f ** 5);
    const twist = 0.42 - 0.3 * f, back = -0.06 * f * f, thick = 0.011 * (1 - 0.6 * f);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, z = Math.cos(a) * chord, y = Math.sin(a) * thick;
      pos.push(r, y * Math.cos(twist) + z * Math.sin(twist) + 0.02 * f, z * Math.cos(twist) - y * Math.sin(twist) + back);
    }
  }
  for (let i = 0; i < rings; i++) for (let k = 0; k < seg; k++) {
    const a = i * (seg + 1) + k, b = a + seg + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function buildDrone() {
  const noise = grain();
  const shell = new MeshPhysicalMaterial({ color: 0x62686d, roughness: 0.42, metalness: 0.28, bumpMap: noise, bumpScale: 0.35, clearcoat: 0.22, clearcoatRoughness: 0.42 });
  const lid = new MeshPhysicalMaterial({ color: 0x757c81, roughness: 0.42, metalness: 0.3, bumpMap: noise, bumpScale: 0.3, clearcoat: 0.25, clearcoatRoughness: 0.4 });
  const dark = new MeshStandardMaterial({ color: 0x26292d, roughness: 0.62, metalness: 0.15, bumpMap: noise, bumpScale: 0.3 });
  const seam = new MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.9 });
  const gloss = new MeshPhysicalMaterial({ color: 0x08090b, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 });
  const glass = new MeshPhysicalMaterial({ color: 0x071222, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.9, iridescenceIOR: 1.7, envMapIntensity: 1.7 });
  const alloy = new MeshStandardMaterial({ color: 0xb4babf, roughness: 0.26, metalness: 0.95 });
  const bladeMat = new MeshStandardMaterial({ color: 0x1d2023, roughness: 0.42, transparent: true, opacity: 0.5, side: DoubleSide });
  const blurMat = new MeshBasicMaterial({ map: propBlur(), transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false });

  const root = new Group();
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = root) => {
    const m = new Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };

  const hull = [
    [0, 0.0, -1.14, 0.05, 0.04, 2.4], [0, 0.0, -1.11, 0.24, 0.17, 2.8], [0, 0.0, -1.0, 0.35, 0.25, 3.2],
    [0, 0.0, -0.6, 0.41, 0.3, 3.5], [0, 0.0, -0.1, 0.43, 0.31, 3.5], [0, 0.02, 0.4, 0.41, 0.29, 3.4],
    [0, 0.07, 0.78, 0.36, 0.23, 3.2], [0, 0.11, 1.02, 0.3, 0.165, 3.0], [0, 0.12, 1.13, 0.22, 0.1, 2.6], [0, 0.12, 1.16, 0.05, 0.03, 2.4],
  ];
  add(sweep(hull, { rings: 110, seg: 72 }), shell);
  [0.243, 0.66].forEach((t) => add(sweep(hull, { rings: 2, seg: 72, from: t, to: t + 0.0045, inflate: 0.0025 }), seam));

  const cap = [
    [0, 0.2, -1.08, 0.12, 0.05, 2.6], [0, 0.21, -1.04, 0.24, 0.14, 3], [0, 0.22, -0.85, 0.29, 0.17, 3.6],
    [0, 0.225, -0.3, 0.31, 0.175, 3.8], [0, 0.225, 0.2, 0.3, 0.165, 3.6], [0, 0.22, 0.36, 0.25, 0.13, 3.2], [0, 0.2, 0.42, 0.12, 0.05, 2.6],
  ];
  add(sweep(cap, { rings: 70, seg: 56 }), lid);
  add(sweep(cap, { rings: 2, seg: 56, from: 0.36, to: 0.364, inflate: 0.002 }), seam);
  add(new CylinderGeometry(0.052, 0.055, 0.02, 40), dark, 0, 0.402, -0.52);
  add(new CylinderGeometry(0.036, 0.036, 0.024, 40), alloy, 0, 0.402, -0.52);
  const dot = new MeshBasicMaterial({ color: 0xc9f7ea });
  for (let i = 0; i < 4; i++) add(new SphereGeometry(0.009, 12, 8), dot, -0.045 + i * 0.03, 0.398, -0.38);

  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const v = add(new RoundedBoxGeometry(0.03, 0.12, 0.022, 3, 0.009), seam, s * 0.418, 0.03, -0.62 + i * 0.05);
      v.rotation.x = 0.35;
    }
    const eye = add(new CylinderGeometry(0.05, 0.05, 0.05, 36), seam, s * 0.155, 0.15, 1.155);
    eye.rotation.x = Math.PI / 2;
    add(new SphereGeometry(0.034, 28, 18), glass, s * 0.155, 0.15, 1.165);
    const back = add(new CylinderGeometry(0.04, 0.04, 0.04, 30), gloss, s * 0.14, 0.02, -1.115);
    back.rotation.x = Math.PI / 2;
  }
  add(new RoundedBoxGeometry(0.47, 0.115, 0.12, 6, 0.05), gloss, 0, 0.15, 1.115);

  const gimbal = new Group(); gimbal.position.set(0, -0.2, 0.94); root.add(gimbal);
  add(new CylinderGeometry(0.1, 0.12, 0.1, 36), dark, 0, -0.085, 0.8);
  add(sweep([[0, 0.12, -0.12, 0.05, 0.035, 3], [0.2, 0.1, -0.14, 0.05, 0.04, 3], [0.275, 0.04, -0.07, 0.03, 0.055, 3], [0.275, 0, 0.03, 0.028, 0.06, 3]], { rings: 30, seg: 24 }), dark, 0, 0, 0, gimbal);
  const cam = new Group(); gimbal.add(cam);
  add(new RoundedBoxGeometry(0.43, 0.33, 0.3, 6, 0.075), dark, 0, 0, 0, cam);
  const face = add(new RoundedBoxGeometry(0.37, 0.27, 0.06, 6, 0.028), gloss, 0, 0, 0.14, cam); face.renderOrder = 1;
  const ring = (r, d, x, y, z, m) => { const q = add(new CylinderGeometry(r, r, d, 56), m, x, y, z, cam); q.rotation.x = Math.PI / 2; return q; };
  ring(0.118, 0.09, -0.035, -0.02, 0.17, alloy); ring(0.104, 0.095, -0.035, -0.02, 0.172, seam); ring(0.048, 0.07, 0.118, 0.065, 0.16, seam);
  const lens = add(new SphereGeometry(0.1, 48, 32, 0, Math.PI * 2, 0, Math.PI / 2), glass, -0.035, -0.02, 0.2, cam);
  lens.rotation.x = Math.PI / 2; lens.scale.set(0.96, 0.42, 0.96);
  const tele = add(new SphereGeometry(0.04, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0.118, 0.065, 0.185, cam);
  tele.rotation.x = Math.PI / 2; tele.scale.y = 0.4;

  const props = [];
  const bladeGeo = blade(), blurGeo = new PlaneGeometry(2.3, 2.3);
  const bell = new LatheGeometry([[0, 0.17], [0.05, 0.17], [0.1, 0.158], [0.122, 0.135], [0.126, 0.05], [0.12, 0.04]].map(([a, b]) => new Vector2(a, b)), 56);
  const pod = new LatheGeometry([[0, -0.17], [0.08, -0.168], [0.118, -0.14], [0.134, -0.06], [0.134, 0.01], [0.122, 0.028], [0, 0.03]].map(([a, b]) => new Vector2(a, b)), 56);
  const hub = new LatheGeometry([[0, 0.075], [0.03, 0.072], [0.052, 0.05], [0.058, 0], [0, 0]].map(([a, b]) => new Vector2(a, b)), 40);
  const arms = [
    { at: [1.25, 0.14, 1.2], path: [[0.3, 0.02, 0.52, 0.1, 0.1], [0.52, 0.045, 0.66, 0.105, 0.085], [0.88, 0.09, 0.92, 0.078, 0.066], [1.25, 0.13, 1.2, 0.082, 0.062]], leg: true },
    { at: [1.22, 0.0, -1.2], path: [[0.28, -0.13, -0.5, 0.11, 0.1], [0.52, -0.115, -0.66, 0.105, 0.085], [0.88, -0.06, -0.94, 0.078, 0.066], [1.22, -0.01, -1.2, 0.082, 0.062]], leg: false },
  ];
  for (const s of [-1, 1]) arms.forEach(({ at, path, leg }, k) => {
    const [x, y, z] = [at[0] * s, at[1], at[2]];
    add(sweep(path.map(([a, b, c, w, h]) => [a * s, b, c, w, h, 3.2]), { rings: 40, seg: 36 }), shell);
    add(new CylinderGeometry(0.115, 0.115, 0.2, 40), dark, path[1][0] * s * 0.86, path[1][1], path[1][2] * 0.95);
    add(pod, dark, x, y, z); add(bell, alloy, x, y, z);
    if (leg) add(sweep([[x, y - 0.12, z, 0.06, 0.05, 2.6], [x * 1.015, y - 0.35, z + 0.02, 0.04, 0.036, 2.6], [x * 1.025, y - 0.6, z + 0.03, 0.034, 0.03, 2.6], [x * 1.025, y - 0.64, z + 0.03, 0.012, 0.012, 2.4]], { rings: 24, seg: 24 }), dark);
    const led = new MeshBasicMaterial({ color: k ? 0x36f0c0 : 0xffffff });
    add(new RoundedBoxGeometry(0.1, 0.02, 0.03, 3, 0.009), led, x, y - 0.165, z + (k ? -0.03 : 0.03)).castShadow = false;
    const spin = new Group(); spin.position.set(x, y + 0.17, z); root.add(spin);
    add(hub, dark, 0, 0, 0, spin);
    for (const r of [0, Math.PI]) { const b = add(bladeGeo, bladeMat, 0, 0.035, 0, spin); b.rotation.y = r; b.receiveShadow = false; if (s * (k ? -1 : 1) < 0) b.scale.z = -1; }
    const disc = new Mesh(blurGeo, blurMat); disc.rotation.x = -Math.PI / 2; disc.position.y = 0.045; disc.renderOrder = 5; spin.add(disc);
    if (s * (k ? -1 : 1) < 0) disc.scale.x = -1;
    props.push({ spin, dir: s * (k ? -1 : 1) });
  });

  return {
    root, cam,
    tick(dt) { props.forEach(({ spin, dir }) => { spin.rotation.y -= dir * dt * 21; }); },
  };
}
