import {
  CanvasTexture, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  PlaneGeometry, SphereGeometry, SRGBColorSpace, Vector3,
} from "three";
import { blend, curve, hairShape, Limb, mix, randomFrom, scaleShape, shade, step, TAU, tint } from "./insect.js";

const mirror = (p, side) => [p[0], p[1], p[2] * side];

const SPECIES = {
  aedes: {
    seed: 7, floor: -1.72, pitch: 0, wing: { long: 2.95, yaw: 0.17, roll: 0.2, lift: 0.045 },
    dark: tint("#15110f"), deep: tint("#2a1a12"), pale: tint("#f4f5f0"), leg: tint("#17120f"), gold: tint("#4b3a26"),
    head: [0.79, -0.1, 0], nose: [[1.0, -0.2, 0], [1.6, -0.52, 0], [2.2, -0.88, 0], [2.62, -1.14, 0]], palp: 0.23,
    belly: [[-0.5, -0.06, 0], [-1.1, -0.02, 0], [-1.8, -0.1, 0], [-2.5, -0.3, 0], [-3.05, -0.5, 0]],
    girth: [[0.17], [0.31], [0.34], [0.345], [0.33], [0.3], [0.25], [0.18], [0.07]],
    legs: [
      [[0.32, -0.36, 0.14], [0.4, -0.68, 0.22], [1.28, 0.22, 1.2], [2.02, -1.22, 1.86], [3.3, -1.7, 2.9]],
      [[0.02, -0.46, 0.18], [0.0, -0.8, 0.3], [-0.12, 0.42, 1.68], [-0.3, -1.2, 2.75], [-0.72, -1.7, 4.75]],
      [[-0.24, -0.42, 0.18], [-0.36, -0.74, 0.28], [-1.42, 0.62, 1.05], [-2.96, 0.2, 1.62], [-4.55, 1.05, 1.86], [-5.35, 2.35, 1.7]],
    ],
  },
  anopheles: {
    seed: 11, floor: -1.98, pitch: -0.6, wing: { long: 3.3, yaw: 0.2, roll: 0.24, lift: 0.05 },
    dark: tint("#241912"), deep: tint("#33241a"), pale: tint("#efe3c0"), leg: tint("#261a13"), gold: tint("#c4a262"),
    head: [0.78, -0.02, 0], nose: [[1.0, -0.05, 0], [1.6, -0.1, 0], [2.2, -0.14, 0], [2.85, -0.17, 0]], palp: 0.985,
    belly: [[-0.5, -0.05, 0], [-1.2, -0.02, 0], [-2.0, -0.05, 0], [-2.8, -0.14, 0], [-3.4, -0.26, 0]],
    girth: [[0.15], [0.25], [0.275], [0.28], [0.275], [0.26], [0.23], [0.19], [0.11]],
    legs: [
      [[0.32, -0.36, 0.14], [0.36, -0.66, 0.22], [1.5, 0.16, 1.45], [2.35, -1.5, 2.35], [3.9, -1.95, 3.7]],
      [[0.02, -0.46, 0.18], [-0.04, -0.78, 0.3], [0.1, 0.78, 1.95], [0.02, -1.4, 3.25], [-0.35, -1.95, 5.6]],
      [[-0.24, -0.42, 0.18], [-0.4, -0.7, 0.28], [-1.5, 1.02, 1.3], [-3.15, 0.0, 2.2], [-4.9, 0.12, 2.75], [-6.1, 1.25, 2.7]],
    ],
  },
};

const THORAX = [
  [0.52, 0.02, 0.09, 0.09, 0.1], [0.44, 0.02, 0.24, 0.25, 0.26], [0.28, 0.02, 0.37, 0.45, 0.42], [0.06, 0.02, 0.45, 0.56, 0.5],
  [-0.16, 0.0, 0.45, 0.55, 0.5], [-0.36, -0.02, 0.38, 0.41, 0.42], [-0.52, -0.05, 0.27, 0.22, 0.3], [-0.62, -0.07, 0.1, 0.08, 0.12],
];

function veins(kind, pale, dark) {
  const W = 1536, H = 512, PAD = 0.07, c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"), px = (u, v) => [(PAD + u * (1 - 2 * PAD)) * W, (0.2 + v * 0.92) * H], rnd = randomFrom(3);
  const lead = [[0, 0], [0.1, -0.035], [0.3, -0.05], [0.6, -0.055], [0.8, -0.02], [0.93, 0.08], [1, 0.24]], trail = [[1, 0.24], [0.97, 0.37], [0.88, 0.5], [0.72, 0.62], [0.5, 0.66], [0.32, 0.58], [0.2, 0.4], [0.12, 0.22], [0.05, 0.11], [0, 0.07]];
  const run = (pts, n = 90) => { const f = curve(pts); return Array.from({ length: n + 1 }, (_, i) => f(i / n)); };
  const L = run(lead), T = run(trail, 140);
  x.beginPath(); [...L, ...T].forEach((p, i) => x[i ? "lineTo" : "moveTo"](...px(...p))); x.closePath();
  const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, "rgba(178,162,132,.46)"); g.addColorStop(0.5, "rgba(206,202,190,.32)"); g.addColorStop(1, "rgba(196,194,184,.36)");
  x.fillStyle = g; x.fill();
  const spots = kind === "anopheles" ? [[0.0, 0.022], [0.112, 0.138], [0.2, 0.235], [0.4, 0.45], [0.63, 0.69], [0.84, 0.9], [0.985, 1.1]] : [[0, 0.018]];
  const isPale = (u, front) => (kind === "anopheles" ? (front ? spots.some(([a, b]) => u >= a && u <= b) : Math.sin(u * 47 + 1.3) + Math.sin(u * 23) > 0.35) : front && u < 0.018);
  const hue = (u, front) => { const a = isPale(u, front) ? pale : dark, k = 0.75 + rnd() * 0.5; return `rgba(${a.map((v) => Math.min(255, Math.round(v * k))).join()},${isPale(u, front) ? 0.95 : 0.88})`; };
  const vein = (pts, wide, front, dense) => {
    const q = run(pts, 120); x.lineCap = "round"; x.lineWidth = wide; x.strokeStyle = "rgba(58,42,30,.92)";
    x.beginPath(); q.forEach((p, i) => x[i ? "lineTo" : "moveTo"](...px(...p))); x.stroke();
    for (let i = 1; i < q.length; i++) for (let k = 0; k < dense; k++) {
      const [ax, ay] = px(...q[i - 1]), [bx, by] = px(...q[i]), a = Math.atan2(by - ay, bx - ax) + (rnd() - 0.5) * 0.9, l = 9 + rnd() * 11, t = rnd(), sx = mix(ax, bx, t) + (rnd() - 0.5) * wide * 1.4, sy = mix(ay, by, t) + (rnd() - 0.5) * wide * 1.4;
      x.strokeStyle = hue(q[i][0], front); x.lineWidth = 2 + rnd() * 2.4; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l); x.stroke();
    }
  };
  vein([[0.04, 0.09], [0.2, 0.3], [0.36, 0.6]], 3, false, 2);
  vein([[0.04, 0.07], [0.3, 0.3], [0.43, 0.41]], 4, false, 3); vein([[0.43, 0.41], [0.6, 0.52], [0.77, 0.58]], 3, false, 2); vein([[0.43, 0.41], [0.48, 0.53], [0.52, 0.65]], 3, false, 2);
  vein([[0.05, 0.05], [0.4, 0.2], [0.66, 0.31]], 3.4, false, 3); vein([[0.66, 0.31], [0.82, 0.33], [0.985, 0.35]], 3, false, 3); vein([[0.66, 0.31], [0.8, 0.4], [0.92, 0.46]], 3, false, 3);
  vein([[0.33, 0.04], [0.42, 0.1], [0.54, 0.125], [0.76, 0.2], [0.995, 0.27]], 3.4, false, 3); vein([[0.5, 0.12], [0.6, 0.1], [0.69, 0.1]], 3.2, false, 3);
  vein([[0.69, 0.1], [0.83, 0.075], [0.945, 0.1]], 3, false, 3); vein([[0.69, 0.1], [0.84, 0.15], [0.985, 0.195]], 3, false, 3);
  vein([[0.53, 0.125], [0.535, 0.25]], 2.4, false, 1); vein([[0.46, 0.235], [0.455, 0.42]], 2.4, false, 1);
  vein([[0, 0.02], [0.35, 0.005], [0.63, -0.05]], 4, true, 5); vein([[0, 0.035], [0.4, 0.035], [0.7, 0.01], [0.87, 0.025]], 4.4, true, 6); vein(lead, 6, true, 9);
  for (let i = 1; i < T.length; i++) for (let k = 0; k < 7; k++) {
    const t = rnd(), p = [mix(T[i - 1][0], T[i][0], t), mix(T[i - 1][1], T[i][1], t)], [ax, ay] = px(...T[i - 1]), [bx, by] = px(...T[i]), a = Math.atan2(by - ay, bx - ax) - Math.PI / 2 + (rnd() - 0.5) * 0.5 + 0.35, l = (k % 3 ? 15 : 27) * (0.8 + rnd() * 0.4) * step(0.02, 0.2, 1 - i / T.length + 0.05);
    const [sx, sy] = px(...p); x.strokeStyle = hue(p[0] + (rnd() - 0.5) * 0.02, false); x.globalAlpha = 0.72; x.lineWidth = 1.6 + rnd() * 1.4; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l); x.stroke(); x.globalAlpha = 1;
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

const pause = () => new Promise((r) => setTimeout(r));

export async function buildMosquito(kind, { dense = 1 } = {}) {
  const S = SPECIES[kind], yellow = kind === "aedes", random = randomFrom(S.seed), root = new Group(), body = new Group();
  root.add(body); body.rotation.z = S.pitch;
  const kit = {
    skin: new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.46, clearcoat: 0.25, clearcoatRoughness: 0.4, envMapIntensity: 0.9 }),
    scaleSkin: new MeshPhysicalMaterial({ roughness: 0.42, side: DoubleSide, envMapIntensity: 1.05, iridescence: yellow ? 0.35 : 0.15, iridescenceIOR: 1.5, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 320 }),
    hairSkin: new MeshStandardMaterial({ roughness: 0.4, envMapIntensity: 1.1 }), scale: scaleShape(), hair: hairShape(),
  };
  const spine = curve(THORAX), belly = curve(S.belly), girth = curve(S.girth), [hx, hy] = S.head;
  const lit = shade([[0.0, 0, 0, 0.5], [hx, hy, 0, 0.27], [-1.0, -0.05, 0, 0.3], [-1.6, -0.08, 0, 0.32], [-2.2, -0.2, 0, 0.28]], S.pitch ? -9 : S.floor);
  const scale = (c, long, wide, lift = 0.2, roll = 0.5) => ({ c, long, wide, lift, roll }), jitter = (c, k = 0.35) => c.map((v) => v * mix(1 - k, 1 + k, random()));
  const trunk = new Limb(random, lit);

  const scutum = (p) => {
    const z = Math.abs(p[2]), x = p[0], top = p[1] > 0.02, arc = Math.atan2(z, Math.max(p[1], 0)) * 0.5;
    if (yellow) {
      const mid = Math.abs(arc - 0.085) < 0.012 && x < 0.34 && x > -0.4;
      const bow = 0.2 + 0.24 * step(0.47, 0.2, x) - 0.17 * step(0.02, -0.3, x), side = Math.abs(arc - bow) < 0.026 && x > -0.46 && x < 0.44;
      return top && (mid || side) ? 1 : 0;
    }
    const spot = (cx, cz, r) => Math.hypot(x - cx, z - cz) < r;
    return top && !(spot(-0.18, 0.24, 0.075) || (z < 0.055 && x < -0.22) || Math.abs(z - 0.13) < 0.014) ? 0.5 : 0;
  };
  const plate = (p) => {
    if (p[1] > 0.06) return 0;
    const q = [[0.3, -0.05, 0.06], [0.16, -0.22, 0.07], [0.02, 0.0, 0.06], [-0.08, -0.26, 0.075], [-0.24, -0.06, 0.06], [-0.3, -0.27, 0.06], [0.34, -0.24, 0.05]];
    return q.some(([x, y, r]) => Math.hypot(p[0] - x, (p[1] - y) * 0.8) < r) ? 1 : 0;
  };
  trunk.sheet({
    ns: 96, nt: 96,
    at: (s, t) => {
      const [x, y, w, a, b] = spine(s), q = t * TAU, c = Math.cos(q), d = Math.sin(q), low = Math.max(0, -d), e = 2 / 2.25;
      const z = Math.sign(c) * Math.abs(c) ** e * w * (1 - 0.34 * low ** 1.4), h = Math.sign(d) * Math.abs(d) ** e * (d > 0 ? a : b);
      const seam = d < 0.35 && d > -0.95 ? 0.016 * (Math.exp(-(((x - 0.2 + d * 0.08) / 0.018) ** 2)) + Math.exp(-(((x + 0.06 - d * 0.1) / 0.02) ** 2)) + Math.exp(-(((x + 0.28) / 0.018) ** 2))) : 0;
      const lip = 0.02 * Math.exp(-(((d - 0.3) / 0.06) ** 2)) * step(0.45, 0.3, Math.abs(x));
      const k = 1 - seam * 2 + lip; return [x, y + h * k, z * k];
    },
    color: (s, t, p, n) => {
      const top = step(0.0, 0.14, p[1]), c = blend(yellow ? tint("#3b2416") : tint("#4a3424"), yellow ? tint("#1b1310") : tint("#3a2b20"), top);
      return blend(c, S.pale, (scutum(p) === 1 || plate(p)) && yellow ? 0.4 : 0);
    },
    cover: [
      { per: 2100 * dense, look: (s, t, p) => { const a = scutum(p); if (p[1] < 0.07) return null; if (a === 1) return scale(jitter(S.pale, 0.12), 0.068, 0.024, 0.22, 0.4); if (yellow) return scale(jitter(random() < 0.35 ? S.gold : S.dark, 0.4), 0.07, 0.017, 0.24, 0.7); return random() < 0.52 ? null : a ? scale(jitter(blend(S.pale, S.gold, random()), 0.2), 0.066, 0.0125, 0.4, 0.9) : scale(jitter(S.dark, 0.3), 0.05, 0.012, 0.3, 0.8); } },
      { per: 1500 * dense, look: (s, t, p) => (plate(p) ? scale(jitter(S.pale, 0.12), yellow ? 0.08 : 0.06, yellow ? 0.05 : 0.026, 0.14, 0.3) : null) },
      { per: 1400 * dense, look: (s, t, p) => (yellow && scutum(p) === 1 ? scale(jitter(S.pale, 0.1), 0.07, 0.026, 0.18, 0.3) : null) },
      { per: 34, hair: true, look: (s, t, p) => (p[1] > 0.18 ? { c: jitter(yellow ? tint("#2c2018") : tint("#6b5640")), long: 0.2, wide: 0.0035, lift: 1.1 } : null) },
    ],
  });
  await pause();
  const knob = (o, at, r, color, cover, ns = 18, nt = 22) => o.sheet({ ns, nt, color, cover, at: (s, t) => { const a = s * Math.PI, q = t * TAU, k = Math.sin(a); return [at[0] - Math.cos(a) * r[0], at[1] + Math.sin(q) * k * r[1], at[2] + Math.cos(q) * k * r[2]]; } });
  const flap = yellow ? [[0, 0.12, 0.1], [0.19, 0.095, 0.085], [-0.19, 0.095, 0.085]] : [[0, 0.1, 0.27]];
  flap.forEach(([z, a, b]) => knob(trunk, [-0.47 - (yellow ? 0 : 0.01) + Math.abs(z) * 0.15, 0.2, z], [0.1, a * 0.62, b], () => (yellow ? tint("#2a1b12") : tint("#5c4a38")), [
    { per: 2600 * dense, look: (s, t, p) => (p[1] > 0.17 ? scale(jitter(yellow ? S.pale : S.gold, 0.15), yellow ? 0.085 : 0.05, yellow ? 0.045 : 0.014, 0.2) : null), flow: () => [-1, 0.1, 0] },
    { per: 260, hair: true, look: (s, t, p) => (p[0] < -0.5 ? { c: jitter(tint("#3a2a1c")), long: 0.26, wide: 0.0038, lift: 0.5 } : null), flow: () => [-0.9, 0.5, 0] },
  ]));
  knob(trunk, [-0.56, -0.02, 0], [0.14, 0.18, 0.2], () => (yellow ? tint("#2c1a10") : tint("#5a4230")));
  [1, -1].forEach((k) => {
    trunk.tube({ path: [[-0.42, 0.06, 0.3 * k], [-0.5, 0.06, 0.4 * k], [-0.56, 0.02, 0.5 * k]], radius: () => 0.012, ns: 8, nt: 8, color: () => tint("#c9b58c") });
    knob(trunk, [-0.58, 0.0, 0.53 * k], [0.05, 0.042, 0.045], () => (yellow ? tint("#d8cfb4") : tint("#4a3727")), { per: 1800 * dense, look: () => scale(jitter(yellow ? S.pale : S.dark, 0.2), 0.035, 0.02, 0.15) }, 10, 12);
  });

  await pause();
  const SEG = 8;
  trunk.sheet({
    ns: 136, nt: 48,
    at: (s, t) => {
      const c = belly(s), r = girth(s)[0], q = t * TAU, k = (s * SEG) % 1, side = Math.abs(Math.cos(q));
      const swell = s >= 0.999 ? 0.2 : (1 + 0.045 * Math.sin(Math.min(1, k) * Math.PI)) * (1 - 0.1 * step(0.93, 0.995, k) - 0.03 * step(0.06, 0.0, k)), fold = 1 - 0.09 * Math.exp(-(((Math.sin(q) + 0.12) / 0.09) ** 2)) * step(0.5, 0.95, side);
      return [c[0], c[1] + Math.sin(q) * r * swell * fold * 0.94, c[2] + Math.cos(q) * r * swell * fold];
    },
    color: (s, t) => { const k = (s * SEG) % 1, d = Math.sin(t * TAU); return blend(blend(tint(yellow ? "#c9b48c" : "#6d543a"), yellow ? S.dark : S.deep, step(-0.25, 0.0, d)), tint("#1a110b"), step(0.94, 0.99, k) * 0.7); },
    cover: [
      { per: (yellow ? 1500 : 620) * dense, look: (s, t) => {
        const k = (s * SEG) % 1, d = Math.sin(t * TAU), n = Math.floor(s * SEG); if (s > 0.985) return null;
        if (yellow) { const band = k < 0.16 && n > 0, side = Math.abs(d - 0.12) < 0.2 && k < 0.5 && n > 0; return band || side || (d < -0.2 && k < 0.7) ? scale(jitter(S.pale, 0.1), 0.1, 0.06, 0.1, 0.2) : scale(jitter(S.dark, 0.35), 0.1, 0.058, 0.1, 0.2); }
        const tuft = Math.abs(d - 0.05) < 0.3 && k > 0.62 && n > 0, mid = step(0.5, 0.92, d) * (n > 5 ? 1.3 : 0.95); return tuft ? scale(jitter(S.dark, 0.3), 0.14, 0.036, 0.8, 0.6) : random() < mid ? scale(jitter(blend(S.pale, S.gold, random()), 0.2), 0.085, 0.026, 0.24) : null;
      } },
      { per: yellow ? 70 : 130, hair: true, look: (s, t) => { const k = (s * SEG) % 1; return k > 0.55 ? { c: jitter(yellow ? tint("#5a4632") : tint("#b08a4c")), long: yellow ? 0.13 : 0.26, wide: 0.003, lift: 0.7 } : null; } },
    ],
  });
  [1, -1].forEach((k) => { const e = S.belly.at(-1); knob(trunk, [e[0] - 0.06, e[1] - 0.01, 0.035 * k], [0.1, 0.03, 0.026], () => tint("#3a281a"), { per: 900, hair: true, look: () => ({ c: tint("#4a3826"), long: 0.07, wide: 0.0028, lift: 0.6 }) }, 10, 10); });

  await pause();
  trunk.tube({ path: [[0.46, 0.0, 0], [0.56, -0.02, 0], [hx - 0.14, hy + 0.01, 0]], radius: () => 0.085, ns: 8, nt: 18, color: () => tint("#4a3221") });
  knob(trunk, [hx, hy, 0], [0.235, 0.25, 0.25], () => (yellow ? tint("#1c1410") : tint("#4a3a2b")), [
    { per: 2300 * dense, look: (s, t, p) => { const y = p[1] - hy, z = Math.abs(p[2]); if (p[0] > hx + 0.13 || y < -0.02) return null; const w = yellow ? z < 0.035 || (z > 0.12 && z < 0.17) : p[0] > hx - 0.02; return scale(jitter(w ? S.pale : S.dark, 0.2), yellow ? 0.085 : 0.09, yellow ? 0.045 : 0.022, w && !yellow ? 0.6 : 0.2); }, flow: (q) => { const d = -q.n[0]; return [1 + d * q.n[0], d * q.n[1], d * q.n[2]]; } },
    { per: 120, hair: true, look: (s, t, p) => (p[1] > hy + 0.12 ? { c: jitter(yellow ? tint("#2a2018") : tint("#d9ccb0")), long: 0.17, wide: 0.004, lift: 0.8 } : null), flow: () => [1, 0.25, 0] },
  ], 26, 30);
  knob(trunk, [hx + 0.21, hy - 0.05, 0], [0.12, 0.075, 0.072], () => (yellow ? tint("#23170f") : tint("#5a432e")), yellow ? { per: 2600, look: (s, t, p) => (Math.abs(p[2]) > 0.02 && p[1] > hy - 0.06 ? scale(jitter(S.pale, 0.1), 0.045, 0.028, 0.15) : null) } : null, 14, 18);

  await pause();
  const nose = curve(S.nose), dressed = (band, wide = 0.02) => ({ per: 2700 * dense, look: (s) => scale(jitter(band(s) ? S.pale : S.dark, band(s) ? 0.1 : 0.35), 0.062, wide, 0.14, 0.3) });
  trunk.tube({ path: S.nose, radius: (s) => 0.034 * (1 - 0.12 * Math.sin(s * Math.PI)) * (s > 0.955 ? 1.18 * Math.sqrt(Math.max(0, (1 - s) / 0.045)) + 0.05 : 1), ns: 90, nt: 14, color: (s) => (s > 0.955 ? tint("#6b4c30") : S.dark), cover: { ...dressed(() => false), per: 2600 * dense } });
  [1, -1].forEach((k) => {
    const e = S.palp, n = yellow ? 26 : 90, path = [0, 0.25, 0.5, 0.75, 1].map((f) => { const a = nose(f * e); return [a[0] - 0.03, a[1] + (yellow ? 0.045 : 0.03), k * (0.055 + (yellow ? 0.03 * f : 0.03 * Math.sin(f * 2.6)))]; });
    const rings = yellow ? (s) => s > 0.6 : (s) => (s > 0.43 && s < 0.47) || (s > 0.69 && s < 0.73) || Math.abs(s - 0.785) < 0.01 || Math.abs(s - 0.84) < 0.01 || s > 0.89;
    trunk.tube({ path, radius: (s) => (yellow ? 0.026 : 0.027 * (1 + 0.25 * step(0.6, 0.95, s))) * (s > 0.96 ? Math.sqrt(Math.max(0, (1 - s) / 0.04)) + 0.05 : 1), ns: n, nt: 12, color: (s) => (rings(s) ? blend(S.dark, S.pale, 0.5) : S.dark), cover: dressed(rings, 0.024) });
  });

  const feelers = [1, -1].map((k) => {
    const o = new Limb(random, () => 0.95), a = [hx + 0.19, hy + 0.07, 0.07 * k], far = yellow ? [[0, 0, 0], [0.3, 0.16, 0.18 * k], [0.72, 0.2, 0.42 * k], [1.15, 0.08, 0.66 * k], [1.52, -0.12, 0.84 * k]] : [[0, 0, 0], [0.34, 0.12, 0.2 * k], [0.8, 0.14, 0.45 * k], [1.25, 0.02, 0.66 * k], [1.62, -0.16, 0.8 * k]];
    knob(o, [0, 0, 0], [0.055, 0.062, 0.062], () => (yellow ? tint("#33231a") : tint("#5a4634")), yellow ? { per: 1500, look: (s, t, p) => (p[2] * k < 0 ? scale(S.pale, 0.035, 0.02, 0.1) : null) } : null, 12, 16);
    const f = curve(far); o.tube({ path: far, radius: (s) => 0.0135 * (1 - 0.35 * s) * (1 - 0.3 * Math.exp(-((((s * 13) % 1) / 0.08) ** 2))), ns: 104, nt: 8, color: (s) => blend(S.dark, tint("#7a6048"), (s * 13) % 1 < 0.14 ? 0.8 : 0.15) });
    for (let i = 1; i < 13; i++) { const c = f((i + 0.1) / 13), d = f((i + 0.4) / 13), t = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], l = Math.hypot(...t); for (let j = 0; j < 7; j++) { const q = j / 7 * TAU + random(), u = [Math.cos(q) * 0.2, Math.sin(q), Math.cos(q) * 0.98]; o.hair(c, [t[0] / l * 0.75 + u[0], t[1] / l * 0.75 + u[1], t[2] / l * 0.75 + u[2]], mix(0.2, 0.31, random()) * (1 - i * 0.02), 0.0028, jitter(tint("#4d3c2c"))); } }
    for (let i = 0; i < 260; i++) { const s = random() * 0.97 + 0.02, c = f(s), q = random() * TAU; o.hair(c, [0.5, Math.sin(q), Math.cos(q)], 0.045, 0.0016, tint("#8a7660")); }
    const g = o.build(kit); g.position.set(...a); body.add(g); return g;
  });
  await pause();
  body.add(trunk.build(kit));
  await pause();

  const eye = new InstancedMesh(new SphereGeometry(1, 7, 5), new MeshPhysicalMaterial({ color: yellow ? 0x07070a : 0x0e0a09, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 0.5, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 420, envMapIntensity: 1.25 }), 1800), m = new Matrix4(); let n = 0;
  [1, -1].forEach((k) => { const c = [hx + 0.045, hy - 0.005, 0.105 * k], N = 1700; for (let i = 0; i < N && n < 1800; i++) { const y = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a) * k]; if (d[2] * k < -0.12 || d[0] < -0.62 || (d[0] > 0.72 && d[2] * k < 0.3)) continue; const s = 0.0128; m.makeScale(s, s, s).setPosition(c[0] + d[0] * 0.212, c[1] + d[1] * 0.246, c[2] + d[2] * 0.17); eye.setMatrixAt(n++, m); } });
  eye.count = n; eye.castShadow = true; body.add(eye);
  const under = new Limb(random, () => 1); [1, -1].forEach((k) => knob(under, [hx + 0.045, hy - 0.005, 0.105 * k], [0.21, 0.244, 0.168], () => tint("#050406"), null, 20, 24)); body.add(under.build(kit));

  await pause();
  const skin = veins(kind, [244, 234, 206], yellow ? [34, 26, 21] : [44, 32, 24]), film = new MeshPhysicalMaterial({ map: skin, transparent: true, side: DoubleSide, roughness: 0.28, iridescence: 1, iridescenceIOR: 1.38, iridescenceThicknessMinimum: 220, iridescenceThicknessMaximum: 520, depthWrite: false, alphaTest: 0.02, envMapIntensity: 1.2, specularIntensity: 0.9 });
  const wings = [1, -1].map((k) => {
    const g = new PlaneGeometry(1, 1, 60, 20), P = g.attributes.position, L = S.wing.long / 0.86, H = L / 3;
    for (let i = 0; i < P.count; i++) { const u = P.getX(i) + 0.5, v = 0.5 - P.getY(i), w = v - 0.2; P.setXYZ(i, -(u - 0.07) * L, 0.05 * Math.sin(u * 3) + 0.012 * Math.sin(v * 26) * step(0.02, 0.2, u) - 0.16 * w * w * H, (w * H) * -k); }
    g.computeVertexNormals(); const wing = new Mesh(g, film); wing.renderOrder = 3 + (k > 0 ? 1 : 0); wing.castShadow = false;
    const hinge = new Group(); hinge.position.set(-0.02, 0.3 + (k > 0 ? 0.03 : 0), 0.4 * k); hinge.rotation.set(S.wing.roll * k * 1.0, -S.wing.yaw * k, S.wing.lift, "YZX"); hinge.add(wing); body.add(hinge); return hinge;
  });

  const turn = (p) => { const c = Math.cos(S.pitch), s = Math.sin(S.pitch); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; };
  const legs = [];
  for (const [pair, joints] of S.legs.entries()) for (const k of [1, -1]) {
    await pause();
    const o = new Limb(random, (p, nn) => lit(p, nn) * 0.98), sway = k < 0 ? [0.12, 0.05, -0.12][pair] : 0, J = joints.map((p, i) => { const q = i < 2 ? turn(p) : [p[0] + sway * i * 0.5, p[1] + (i === 2 ? sway * 0.5 : 0), p[2] - sway * 0.3]; return mirror(q, k); });
    const [a, b, knee, ankle, ...rest] = J, hind = pair === 2;
    o.tube({ path: [a, [mix(a[0], b[0], 0.5) + 0.02, mix(a[1], b[1], 0.5), mix(a[2], b[2], 0.55)], b], radius: (s) => 0.095 * (1 - 0.42 * s), ns: 14, nt: 16, color: () => (yellow ? tint("#4a2d1b") : tint("#6b4f37")), cover: { per: 1100 * dense, look: (s) => (s > 0.2 && s < 0.8 && random() < 0.6 ? scale(jitter(S.pale, 0.12), 0.07, 0.042, 0.14) : null) } });
    const bow = (p, q, h) => [p, [mix(p[0], q[0], 0.5), mix(p[1], q[1], 0.5) + h, mix(p[2], q[2], 0.5)], q];
    const femur = (s, d) => (yellow ? s > 0.955 || (d < 0.1 && s < 0.6) || (pair === 1 && Math.abs(d - 0.2) < 0.16 && s < 0.9) : s > 0.97 || (d < -0.4 && s < 0.6) || Math.abs(s - 0.86) < 0.018);
    const cuff = (o2, path, r, ns, mark, thorn) => o2.tube({ path, radius: r, ns, nt: 12, color: (s, t) => (mark(s, Math.sin(t * TAU)) ? blend(S.leg, S.pale, 0.55) : S.leg), cover: [{ per: 1500 * dense, look: (s, t) => { const w = mark(s, Math.sin(t * TAU)); return scale(jitter(w ? S.pale : S.leg, w ? 0.1 : 0.4), 0.072, 0.03, 0.1, 0.3); } }, { per: thorn, hair: true, look: () => ({ c: jitter(tint("#2a1d14")), long: 0.085, wide: 0.0042, lift: 0.65 }) }] });
    cuff(o, bow(b, knee, 0.06), (s) => mix(0.05, 0.035, s) * (1 + 0.2 * Math.sin(s * Math.PI)), 60, femur, 26);
    cuff(o, bow(knee, ankle, -0.05), (s) => mix(0.03, 0.037, s), 60, (s) => (yellow ? false : s < 0.02 || s > 0.975), 60);
    const line = rest.length > 1 ? [ankle, ...rest] : bow(ankle, rest[0], -0.26), cut = [0, 0.42, 0.65, 0.81, 0.92, 1], tarsus = curve(line);
    const ring = (s) => {
      const i = Math.max(0, cut.findIndex((c, j) => s <= cut[j + 1])), u = (s - cut[i]) / (cut[i + 1] - cut[i]);
      if (yellow) return hind ? i === 4 || (i === 3 ? u < 0.72 : u < [0.24, 0.36, 0.46][i]) : i < 2 ? u < [0.12, 0.26][i] : pair === 0 && i === 2 ? u < 0.2 : false;
      return hind ? i > 1 || (i === 1 ? u > 0.4 : u > 0.97) : u > [0.96, 0.92, 0.88, 0.95, 2][i];
    };
    cuff(o, line, (s) => { const i = Math.max(0, cut.findIndex((c, j) => s <= cut[j + 1])), u = (s - cut[i]) / (cut[i + 1] - cut[i]); return mix(0.027, 0.018, s) * (1 + 0.16 * step(0.86, 1, u)) * (s > 0.99 ? 0.6 : 1); }, 130, ring, 70);
    const e = tarsus(1), d = tarsus(0.97), v = [e[0] - d[0], e[1] - d[1], e[2] - d[2]], l = Math.hypot(...v);
    [1, -1].forEach((h) => o.hair(e, [v[0] / l + h * 0.3 * -v[2] / l, v[1] / l - 0.25, v[2] / l + h * 0.3 * v[0] / l], 0.085, 0.006, tint("#120c08")));
    const g = o.build(kit), hub = new Group(), base = turn(joints[0]); hub.position.set(base[0], base[1], base[2] * k); g.position.set(-base[0], -base[1], -base[2] * k); hub.add(g); root.add(hub); legs.push({ hub, hind, k });
  }

  const anchor = (list) => { root.updateMatrixWorld(true); return list.map(([p, own]) => (own === "wing" ? wings[0].localToWorld(new Vector3(...p)) : new Vector3(...(own ? turn(p) : p)))); };
  return {
    root, floor: S.floor, anchor,
    tick(t) {
      const flick = Math.max(0, Math.sin(t * 0.7)) ** 24;
      wings.forEach((w, i) => { w.rotation.y = -S.wing.yaw * (i ? -1 : 1) * (1 + 0.05 * Math.sin(t * 1.1 + i) + 0.35 * flick); });
      feelers.forEach((f, i) => { f.rotation.z = 0.05 * Math.sin(t * 1.7 + i * 1.9) + 0.03 * Math.sin(t * 4.3 + i); f.rotation.y = 0.05 * Math.sin(t * 1.3 + i * 2.2); });
      legs.forEach(({ hub, hind, k }) => { if (hind) { hub.rotation.z = -0.035 * Math.sin(t * 0.9 + k); hub.rotation.y = 0.02 * Math.sin(t * 0.7 + k * 2); } });
      body.position.y = 0.012 * Math.sin(t * 1.5);
    },
  };
}
