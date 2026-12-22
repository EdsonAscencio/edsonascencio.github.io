import {
  BufferGeometry, CanvasTexture, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace,
} from "three";

const HOUSES = [
  [[485, 0], [563, 4], [561, 54], [484, 48]], [[565, 0], [630, 0], [628, 37], [564, 33]],
  [[496, 626], [543, 627], [541, 680], [495, 680]], [[539, 641], [578, 641], [583, 695], [545, 699]],
  [[903, 571], [942, 601], [905, 642], [870, 608]], [[970, 610], [1009, 645], [937, 723], [899, 685]],
  [[737, 705], [791, 702], [798, 800], [739, 800]], [[808, 706], [858, 704], [862, 765], [810, 770]],
];
const WALK = [[684, 82], [709, 84], [679, 692], [653, 690]];

const planks = () => {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d");
  for (let i = 0; i < 16; i++) {
    const v = 104 + ((i * 53) % 46);
    x.fillStyle = `rgb(${v + 22},${v + 4},${v - 16})`; x.fillRect(i * 8, 0, 8, 128);
    x.fillStyle = "rgba(20,12,6,.55)"; x.fillRect(i * 8, 0, 1, 128);
  }
  const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace;
  return t;
};

class Shape {
  constructor() { this.p = []; this.t = []; }
  tri(a, b, c, uv) { [a, b, c].forEach((v, i) => { this.p.push(...v); this.t.push(...uv[i]); }); }
  quad(a, b, c, d, uv) { this.tri(a, b, c, [uv[0], uv[1], uv[2]]); this.tri(a, c, d, [uv[0], uv[2], uv[3]]); }
  mesh(material) {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.p, 3)); g.setAttribute("uv", new Float32BufferAttribute(this.t, 2));
    g.computeVertexNormals();
    const m = new Mesh(g, material); m.castShadow = m.receiveShadow = true; return m;
  }
}

export function buildVillage(map, W, D) {
  const roofMat = new MeshStandardMaterial({ map, color: 0xd6d6d6, roughness: 0.62, metalness: 0.08, side: 2 });
  const wallMat = new MeshStandardMaterial({ map: planks(), roughness: 0.85, side: 2 });
  const local = ([x, y]) => [((x - 300) / 900 - 0.5) * W, (y / 800 - 0.5) * D];
  const uvOf = ([x, , z]) => [x / W + 0.5, 0.5 - z / D];
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const all = new Group();

  const add = (corners, { eave, rise, inset = 0.84, open = false }) => {
    let q = corners.map(local);
    const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (len(q[0], q[1]) < len(q[1], q[2])) q = [q[1], q[2], q[3], q[0]];
    const [a, b, c, d] = q, r1 = mid(d, a), r2 = mid(b, c), up = (p, y) => [p[0], y, p[1]];
    const roof = new Shape(), wall = new Shape(), thick = 0.014, top = eave + rise;
    const slab = (p0, p1, p2, p3) => roof.quad(p0, p1, p2, p3, [p0, p1, p2, p3].map(uvOf));
    slab(up(a, eave), up(b, eave), up(r2, top), up(r1, top)); slab(up(c, eave), up(d, eave), up(r1, top), up(r2, top));
    [[a, b, eave, eave], [b, r2, eave, top], [r2, c, top, eave], [c, d, eave, eave], [d, r1, eave, top], [r1, a, top, eave]]
      .forEach(([p, s, y0, y1]) => slab(up(p, y0), up(s, y1), up(s, y1 - thick), up(p, y0 - thick)));
    const o = [(a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4];
    const s = q.map((p) => [o[0] + (p[0] - o[0]) * inset, o[1] + (p[1] - o[1]) * inset]);
    const plank = (p, n, y0, y1) => { const l = len(p, n) * 4; wall.quad(up(p, y0), up(n, y0), up(n, y1), up(p, y1), [[0, 0], [l, 0], [l, 1], [0, 1]]); };
    if (open) {
      const n = Math.max(3, Math.round(len(a, b) / 0.16));
      [[s[0], s[1]], [s[3], s[2]]].forEach(([p, e]) => {
        for (let i = 0; i <= n; i++) {
          const x = p[0] + (e[0] - p[0]) * (i / n), z = p[1] + (e[1] - p[1]) * (i / n), w = 0.007;
          const k = [[x - w, z - w], [x + w, z - w], [x + w, z + w], [x - w, z + w]];
          k.forEach((v, j) => plank(v, k[(j + 1) % 4], 0, eave));
        }
      });
      const deck = s.map((p) => up(p, 0.055));
      wall.quad(...deck, [[0, 0], [6, 0], [6, 1], [0, 1]]);
    } else {
      s.forEach((p, i) => plank(p, s[(i + 1) % 4], 0, eave - 0.004));
      const g1 = mid(s[3], s[0]), g2 = mid(s[1], s[2]), y = eave + rise * 0.8;
      wall.tri(up(s[3], eave - 0.004), up(s[0], eave - 0.004), up(g1, y), [[0, 0], [1, 0], [0.5, 1]]);
      wall.tri(up(s[1], eave - 0.004), up(s[2], eave - 0.004), up(g2, y), [[0, 0], [1, 0], [0.5, 1]]);
    }
    const unit = new Group(); unit.add(roof.mesh(roofMat), wall.mesh(wallMat));
    unit.userData.at = [o[0] / W + 0.5, o[1] / D + 0.5]; all.add(unit);
  };

  HOUSES.forEach((h, i) => add(h, { eave: 0.15 + (i % 3) * 0.012, rise: 0.075 }));
  const cutAt = [82, 200, 400, 600, 691], side = (p, q, y) => { const t = (y - p[1]) / (q[1] - p[1]); return [p[0] + (q[0] - p[0]) * t, y]; };
  for (let i = 0; i < 4; i++) {
    const [y0, y1] = [cutAt[i], cutAt[i + 1]];
    add([side(WALK[0], WALK[3], y0), side(WALK[1], WALK[2], y0), side(WALK[1], WALK[2], y1), side(WALK[0], WALK[3], y1)], { eave: 0.14, rise: 0.032, inset: 0.96, open: true });
  }
  return all;
}
