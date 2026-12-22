import {
  BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3,
} from "three";

export const TAU = Math.PI * 2;
export const mix = (a, b, t) => a + (b - a) * t;
export const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const tint = (hex) => { const c = new Color(hex); return [c.r, c.g, c.b]; };
export const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const randomFrom = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function curve(rows) {
  const n = rows.length - 1;
  return (f) => {
    const s = Math.min(Math.max(f, 0), 1) * n, i = Math.min(Math.floor(s), n - 1), t = s - i, b = rows[i], c = rows[i + 1];
    const a = i ? rows[i - 1] : b.map((v, k) => 2 * v - c[k]), d = i + 2 <= n ? rows[i + 2] : c.map((v, k) => 2 * v - b[k]);
    return b.map((v, k) => 0.5 * (2 * v + (c[k] - a[k]) * t + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * t * t + (3 * v - a[k] - 3 * c[k] + d[k]) * t ** 3));
  };
}

export function shade(balls, floor) {
  return (p, n) => {
    let k = 1;
    for (const [x, y, z, r] of balls) {
      const dx = x - p[0], dy = y - p[1], dz = z - p[2], d = Math.hypot(dx, dy, dz) || 1e-4;
      if (d < r * 1.02) continue;
      k *= 1 - 0.85 * Math.max(0, (dx * n[0] + dy * n[1] + dz * n[2]) / d * 0.75 + 0.25) * Math.min(1, (r * r) / (d * d));
    }
    return k * (1 - 0.42 * Math.max(0, -n[1])) * (1 - 0.3 * Math.exp(-Math.max(0, p[1] - floor) * 3) * Math.max(0, -n[1] + 0.4));
  };
}

export class Limb {
  constructor(random, light) { this.random = random; this.light = light; this.pos = []; this.nor = []; this.col = []; this.idx = []; this.scales = []; this.hairs = []; }

  sheet({ at, ns, nt, color, cover = null }) {
    const base = this.pos.length / 3, e = 1e-3, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const frame = (s, t) => {
      const p = at(s, t), ds = sub(at(Math.min(1, s + e), t), at(Math.max(0, s - e), t)), dt = sub(at(s, t + e), at(s, t - e));
      let n = [dt[1] * ds[2] - dt[2] * ds[1], dt[2] * ds[0] - dt[0] * ds[2], dt[0] * ds[1] - dt[1] * ds[0]];
      const l = Math.hypot(...n) || 1, f = Math.hypot(...ds) || 1; n = n.map((v) => v / l);
      return { p, n, f: ds.map((v) => v / f), s, t };
    };
    const grid = [];
    for (let i = 0; i <= ns; i++) for (let j = 0; j <= nt; j++) {
      const q = frame(i / ns, j / nt); grid.push(q.p);
      const k = this.light(q.p, q.n), c = color(q.s, q.t, q.p, q.n);
      this.pos.push(...q.p); this.nor.push(...q.n); this.col.push(c[0] * k, c[1] * k, c[2] * k);
      if (i < ns && j < nt) { const a = base + i * (nt + 1) + j; this.idx.push(a, a + 1, a + nt + 1, a + 1, a + nt + 2, a + nt + 1); }
    }
    if (!cover) return;
    const cell = [], W = nt + 1; let sum = 0;
    for (let i = 0; i < ns; i++) for (let j = 0; j < nt; j++) {
      const a = grid[i * W + j], u = sub(grid[i * W + j + 1], a), v = sub(grid[(i + 1) * W + j], a);
      sum += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); cell.push(sum);
    }
    for (const c of [].concat(cover)) {
      const count = Math.round(c.per * sum);
      for (let k = 0; k < count; k++) {
        const r = this.random() * sum; let lo = 0, hi = cell.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (cell[m] < r) lo = m + 1; else hi = m; }
        const q = frame((Math.floor(lo / nt) + this.random()) / ns, ((lo % nt) + this.random()) / nt), look = c.look(q.s, q.t, q.p, q.n);
        if (!look) continue;
        const glow = this.light(q.p, q.n) * mix(0.78, 1.18, this.random());
        (c.hair ? this.hairs : this.scales).push({ p: q.p, n: q.n, f: c.flow ? c.flow(q) : q.f, long: look.long * mix(0.8, 1.2, this.random()), wide: look.wide, lift: (look.lift ?? 0.2) * mix(0.6, 1.4, this.random()), roll: (this.random() - 0.5) * (look.roll ?? 0.5), c: look.c.map((v) => v * glow) });
      }
    }
  }

  tube({ path, radius, ns = 40, nt = 14, flat = 1, color, cover }) {
    const f = curve(path), up = [0, 1, 0];
    const at = (s, t) => {
      const c = f(s), a = f(Math.max(0, s - 2e-3)), b = f(Math.min(1, s + 2e-3)), d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, x = d.map((v) => v / l);
      const h = Math.abs(x[1]) > 0.97 ? [1, 0, 0] : up; let z = [x[1] * h[2] - x[2] * h[1], x[2] * h[0] - x[0] * h[2], x[0] * h[1] - x[1] * h[0]]; const m = Math.hypot(...z); z = z.map((v) => v / m);
      const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]], q = t * TAU, r = radius(s, q), u = Math.cos(q) * r, v = Math.sin(q) * r * flat;
      return [c[0] + z[0] * u + y[0] * v, c[1] + z[1] * u + y[1] * v, c[2] + z[2] * u + y[2] * v];
    };
    this.sheet({ at, ns, nt, color, cover });
  }

  hair(p, d, long, wide, c, bend = 0.25) { this.hairs.push({ p, dir: d, long, wide, c, bend }); }

  build(kit) {
    const g = new BufferGeometry(), out = new Group();
    [["position", this.pos], ["normal", this.nor], ["color", this.col]].forEach(([k, v]) => g.setAttribute(k, new BufferAttribute(new Float32Array(v), 3)));
    g.setIndex(this.idx);
    const body = new Mesh(g, kit.skin); body.castShadow = body.receiveShadow = true; out.add(body);
    const m = new Matrix4(), q = new Quaternion(), X = new Vector3(), Y = new Vector3(), Z = new Vector3(), S = new Vector3(), P = new Vector3(), c = new Color();
    const place = (mesh, i, o, cast) => {
      if (o.dir) { Z.set(...o.dir).normalize(); X.set(0.3, 1, 0.2).cross(Z).normalize(); Y.crossVectors(Z, X); } else {
        Y.set(...o.n); Z.set(...o.f).addScaledVector(Y, o.lift).normalize(); X.crossVectors(Y, Z).normalize(); Y.crossVectors(Z, X); X.applyAxisAngle(Z, o.roll); Y.applyAxisAngle(Z, o.roll);
      }
      m.makeBasis(X, Y, Z); q.setFromRotationMatrix(m); m.compose(P.set(...o.p), q, S.set(o.wide, cast ? o.long : o.wide, o.long));
      mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.setRGB(...o.c));
    };
    [[this.scales, kit.scale, kit.scaleSkin, true], [this.hairs, kit.hair, kit.hairSkin, false]].forEach(([list, geo, mat, cast]) => {
      if (!list.length) return;
      const mesh = new InstancedMesh(geo, mat, list.length); list.forEach((o, i) => place(mesh, i, o, cast));
      mesh.castShadow = cast; mesh.receiveShadow = true; mesh.frustumCulled = false; out.add(mesh);
    });
    return out;
  }
}

export function scaleShape() {
  const rows = [[0, 0.16], [0.3, 0.72], [0.65, 1], [0.9, 0.72], [1, 0.2]], pos = [], idx = [];
  rows.forEach(([z, w], i) => { pos.push(-w / 2, -0.03, z, 0, 0.07 * Math.sin(z * 3), z, w / 2, -0.03, z); if (i) { const a = i * 3; idx.push(a - 3, a, a - 2, a - 2, a, a + 1, a - 2, a + 1, a - 1, a - 1, a + 1, a + 2); } });
  const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function hairShape() {
  const pos = [], nor = [], idx = [], rows = [[0, 1], [0.35, 0.8], [0.7, 0.5], [1, 0.08]];
  rows.forEach(([z, r], i) => { for (let k = 0; k < 3; k++) { const a = k / 3 * TAU; pos.push(Math.cos(a) * r, Math.sin(a) * r + 6 * z * z, z); nor.push(Math.cos(a), Math.sin(a), 0); if (i) { const b = i * 3 + k, c = i * 3 + (k + 1) % 3; idx.push(b - 3, c - 3, b, c - 3, c, b); } } });
  const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute("normal", new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx); return g;
}
