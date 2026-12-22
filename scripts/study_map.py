import json, sys, warnings
import cv2, geopandas as gpd, numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from shapely.geometry import LineString, box

warnings.filterwarnings("ignore")
cv2.utils.logging.setLogLevel(cv2.utils.logging.LOG_LEVEL_ERROR)
work, cities, districts, out = sys.argv[1:5]

# 1. INPUTS -------------------------------------------------------------------
BOX = {"globe": (-180, -90, 180, 90), "latam": (-120, -58, -30, 34), "raw_west": (-82, -19, -66, 3),
       "west": (-82, -14.5, -68, 1.5), "lima": (-77.4, -12.6, -76.5, -11.55), "road": (-73.95, -4.75, -72.95, -3.55),
       "loreto": (-79, -8, -68, 1)}
rgb = lambda n: cv2.imread(f"{work}/{n}", cv2.IMREAD_COLOR)[:, :, ::-1].astype(np.float32) / 255
dem = {k: cv2.imread(f"{work}/dem_{k}.tif", cv2.IMREAD_UNCHANGED).astype(np.float32) for k in ("globe", "latam", "west", "lima", "road")}
DEMBOX = {"globe": BOX["globe"], "latam": BOX["latam"], "west": BOX["raw_west"], "lima": BOX["lima"], "road": BOX["road"]}


def crop(img, src, dst, size):
    h, w = img.shape[:2]
    fx = lambda lon: (lon - src[0]) / (src[2] - src[0]) * w - 0.5
    fy = lambda lat: (src[3] - lat) / (src[3] - src[1]) * h - 0.5
    lon = dst[0] + (np.arange(size[0]) + 0.5) / size[0] * (dst[2] - dst[0])
    lat = dst[3] - (np.arange(size[1]) + 0.5) / size[1] * (dst[3] - dst[1])
    shrink = (dst[2] - dst[0]) / size[0] / ((src[2] - src[0]) / w)
    if shrink > 1.3:
        img = cv2.GaussianBlur(img, (0, 0), shrink * 0.42)
    x, y = np.meshgrid(fx(lon).astype(np.float32), fy(lat).astype(np.float32))
    return cv2.remap(img, x, y, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


# 2. SHADING ------------------------------------------------------------------
def relief(h, b, k, soft=0.8):
    lat = np.radians(np.linspace(b[3], b[1], h.shape[0]))[:, None]
    mx = (b[2] - b[0]) / h.shape[1] * 111320 * np.cos(lat)
    my = (b[3] - b[1]) / h.shape[0] * 110570
    s = cv2.GaussianBlur(h, (0, 0), soft)
    gy, gx = np.gradient(s)
    nx, ny = -gx / mx * k, gy / my * k
    n = np.sqrt(nx ** 2 + ny ** 2 + 1)
    lit = 0
    for az, el, w in ((315, 42, 0.62), (270, 50, 0.16), (0, 50, 0.22)):
        a, e = np.radians(az), np.radians(el)
        lit = lit + w * np.clip((nx * np.sin(a) * np.cos(e) + ny * np.cos(a) * np.cos(e) + np.sin(e)) / n, 0, None) / np.sin(e)
    return lit


def ocean(h):
    d = np.clip(-h, 0, 6500)[..., None]
    a, b_, c = (np.array(v, np.float32) / 255 for v in ((46, 128, 138), (14, 66, 92), (6, 26, 42)))
    near, deep = np.exp(-d / 140), np.clip(d / 5200, 0, 1) ** 0.7
    return near * a + (1 - near) * (b_ * (1 - deep) + c * deep)


def grade(img, gain, gamma, sat):
    x = np.clip(img * gain, 0, 1) ** gamma
    g = x @ np.array([0.299, 0.587, 0.114], np.float32)
    return np.clip(g[..., None] + (x - g[..., None]) * sat, 0, 1)


def finish(land, name, src, size, k, amount, sea_k=0.35):
    h = crop(dem[src], DEMBOX[src], BOX[name], size)
    if name == "lima":
        blue = cv2.GaussianBlur(land[..., 2] - land[..., 0], (0, 0), 2.2) > 0.015
        west = np.linspace(0, 1, size[0])[None, :] < 0.28 + 0.62 * np.linspace(0, 1, size[1])[:, None]
        h = np.where(blue & (h < 60) & west, np.minimum(h, -25), h)
    lit = relief(h, BOX[name], k)[..., None]
    wet = cv2.GaussianBlur((h <= 0.5).astype(np.float32), (0, 0), 0.9)[..., None]
    shade = 1 + (np.clip(lit, 0.25, 1.9) - 1) * amount
    sea = ocean(h) * (1 + (np.clip(relief(h, BOX[name], k * 0.4)[..., None], 0.4, 1.6) - 1) * sea_k)
    return np.clip(land * shade * (1 - wet) + sea * wet, 0, 1)


# 3. COLOUR -------------------------------------------------------------------
def rivers_from(s2):
    b, g, r = s2[..., 2], s2[..., 1], s2[..., 0]
    br = r - 0.55 * g - 0.45 * b
    haze = cv2.GaussianBlur((s2.min(2) > 0.245).astype(np.float32), (0, 0), 3)
    return np.clip(br - cv2.GaussianBlur(br, (0, 0), 14), 0, None) * (1 - np.clip(haze * 1.4, 0, 1))


SIZE = {"globe": (2048, 1024), "latam": (2048, 2094), "west": (2240, 2560), "lima": (1280, 1493), "road": (1400, 1680)}
img = {}
img["globe"] = finish(grade(crop(rgb("bm_globe.jpg"), BOX["globe"], BOX["globe"], SIZE["globe"]), 1.35, 0.86, 1.02), "globe", "globe", SIZE["globe"], 8, 0.35)
img["latam"] = finish(grade(crop(rgb("bm_latam.jpg"), BOX["latam"], BOX["latam"], SIZE["latam"]), 1.45, 0.84, 1.04), "latam", "latam", SIZE["latam"], 5, 0.55)

base = grade(crop(rgb("bm_west.jpg"), BOX["raw_west"], BOX["west"], SIZE["west"]), 1.6, 0.82, 1.0)
s2 = np.vstack([rgb("s2_loreto_n.jpg"), rgb("s2_loreto_s.jpg")])
k = rivers_from(s2)
pad = np.zeros((SIZE["west"][1], SIZE["west"][0]), np.float32)
W, H = SIZE["west"]
px = lambda lon, lat: (int(round((lon + 82) / 14 * W)), int(round((1.5 - lat) / 16 * H)))
(x0, y0), (x1, y1) = px(-79, 1), px(-68, -8)
fade = np.minimum(np.linspace(-6, 60, x1 - x0)[None, :], 9).clip(0, 1)
pad[y0:y1, x0:x1] = cv2.resize(k, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA) * fade
line = np.clip((pad - 0.012) * 16, 0, 1)[..., None]
base = base * (1 - line * 0.85) + np.array([0.72, 0.62, 0.44], np.float32) * line * 0.85
img["west"] = finish(base, "west", "west", SIZE["west"], 3.2, 0.72)

road = crop(rgb("s2_road.jpg"), BOX["road"], BOX["road"], SIZE["road"])
road = np.clip(road * np.array([1.55, 1.36, 0.84], np.float32) * 1.1, 0, 1)
road = grade(road, 1.06, 0.94, 0.94)
under = crop(base, BOX["west"], BOX["road"], SIZE["road"])
road = np.clip(road * (0.25 + 0.75 * np.median(under, (0, 1)) / np.median(road, (0, 1))), 0, 1)
img["road"] = finish(road, "road", "road", SIZE["road"], 16, 0.3)
lima = grade(crop(rgb("s2_lima.jpg"), BOX["lima"], BOX["lima"], SIZE["lima"]), 1.12, 0.96, 0.92)
img["lima"] = finish(lima, "lima", "lima", SIZE["lima"], 1.6, 0.6)
for n, a in img.items():
    q = 78 if n in ("globe", "latam", "west") else 80
    cv2.imwrite(f"{out}/{n}.webp", (a[:, :, ::-1] * 255).round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q])

# 4. HEIGHTS ------------------------------------------------------------------
GRID = {"globe": (361, 181), "latam": (384, 392), "west": (448, 512), "lima": (300, 350), "road": (220, 264)}
SRC = {"globe": "globe", "latam": "latam", "west": "west", "lima": "lima", "road": "road"}
meta = {}
for n, size in GRID.items():
    h = np.clip(crop(dem[SRC[n]], DEMBOX[SRC[n]], BOX[n], size), 0, None)
    lo, hi = (float(h.min()), float(h.max())) if n == "road" else (0.0, float(h.max()))
    v = np.sqrt(np.clip((h - lo) / (hi - lo), 0, 1))
    cv2.imwrite(f"{out}/{n}_h.webp", (v * 255).round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 96])
    meta[n] = {"box": BOX[n], "lo": round(lo, 1), "hi": round(hi, 1), "grid": size}


# 5. LINES --------------------------------------------------------------------
def up(lon, lat, src):
    b, h = DEMBOX[src], dem[src]
    c = np.clip(((np.asarray(lon) - b[0]) / (b[2] - b[0]) * h.shape[1]).astype(int), 0, h.shape[1] - 1)
    r = np.clip(((b[3] - np.asarray(lat)) / (b[3] - b[1]) * h.shape[0]).astype(int), 0, h.shape[0] - 1)
    return np.clip(h[r, c], 0, None)


def pack(coords, src, q=1e3):
    a = np.asarray(coords, float)[:, :2]
    return [[int(round(x * q)), int(round(y * q)), int(round(z))] for (x, y), z in zip(a, up(a[:, 0], a[:, 1], src))]


def trace(score, b, way, tol, reach=60, soft=5):
    h, w = score.shape
    at = [(int((b[3] - y) / (b[3] - b[1]) * h), int((x - b[0]) / (b[2] - b[0]) * w)) for x, y in way]
    path = []
    for (r0, c0), (r1, c1) in zip(at[:-1], at[1:]):
        t, l, d, r = max(min(r0, r1) - reach, 0), max(min(c0, c1) - reach, 0), min(max(r0, r1) + reach, h), min(max(c0, c1) + reach, w)
        s = score[t:d, l:r]
        m, n = s.shape
        cost = 1 / (0.03 + np.clip(s / (np.percentile(s, 99) + 1e-6), 0, 1))
        idx = np.arange(m * n).reshape(m, n)
        I, J, V = [], [], []
        for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
            p = idx[: m - dy, max(0, -dx): n - max(0, dx)]
            o = idx[dy:, max(0, dx): n + min(0, dx)]
            v = (cost.ravel()[p] + cost.ravel()[o]).ravel() / 2 * np.hypot(dy, dx)
            I += [p.ravel(), o.ravel()]; J += [o.ravel(), p.ravel()]; V += [v, v]
        g = coo_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), shape=(m * n, m * n)).tocsr()
        a, z = (r0 - t) * n + c0 - l, (r1 - t) * n + c1 - l
        prev = dijkstra(g, indices=a, return_predecessors=True)[1]
        leg = [z]
        while leg[-1] != a:
            leg.append(prev[leg[-1]])
        path += [(i // n + t, i % n + l) for i in leg[::-1]]
    p = np.array(path, float)
    ker = np.hanning(soft + 2)[1:-1] / np.hanning(soft + 2).sum()
    p = np.c_[np.convolve(np.pad(p[:, 0], soft // 2, "edge"), ker, "valid"), np.convolve(np.pad(p[:, 1], soft // 2, "edge"), ker, "valid")]
    xy = np.c_[b[0] + (p[:, 1] + 0.5) / w * (b[2] - b[0]), b[3] - (p[:, 0] + 0.5) / h * (b[3] - b[1])]
    return LineString(xy).simplify(tol)


big = cv2.GaussianBlur(k, (0, 0), 0.7)
pastaza = trace(big, BOX["loreto"], [(-78.02, -1.60), (-77.65, -2.04), (-77.30, -2.22), (-76.83, -2.56), (-76.46, -2.85), (-76.38, -3.30), (-76.31, -3.64), (-76.45, -3.87), (-76.56, -4.24), (-76.49, -4.64), (-76.40, -4.92)], 0.006, 26)
amazon = trace(big, BOX["loreto"], [(-71.70, -3.62), (-71.46, -3.85), (-70.86, -3.92), (-70.34, -3.81), (-69.95, -4.24), (-69.82, -4.37), (-69.43, -4.11), (-69.39, -3.50), (-68.82, -3.43), (-68.17, -3.33)], 0.006, 30)
rv = gpd.read_file(f"{work}/riv/ne_10m_rivers_lake_centerlines.shp")
adm = gpd.read_file(districts, layer="distrital_2017")
near = lambda name: adm[(adm.departamento == "LORETO") & (adm.distrito == name)].geometry.union_all()
yav, amz = (rv[rv["name"] == n].geometry.union_all() for n in ("Javari", "Amazonas"))
from shapely.ops import linemerge
edge = near("YAVARI").boundary.intersection(yav.buffer(0.14))
edge = linemerge([g for g in getattr(edge, "geoms", [edge]) if g.geom_type == "LineString"])
yavari = max(getattr(edge, "geoms", [edge]), key=lambda g: g.length).simplify(0.006)
off = lambda line, ref: max(ref.distance(line.interpolate(t, normalized=True)) for t in np.linspace(0, 1, 60)) * 111
print("largest gap to Natural Earth, km: Amazon %.1f, Yavari %.1f" % (off(amazon, amz), off(yavari, yav)))
print("Yavari line", [round(v, 2) for v in yavari.bounds], "of river", [round(v, 2) for v in yav.bounds])

w3 = grade(crop(rgb("s2_road.jpg"), BOX["road"], BOX["road"], (1000, 1200)), 1, 1, 1)
br = w3[..., 0] - 0.5 * w3[..., 1] - 0.3 * w3[..., 2]
way = np.clip(cv2.GaussianBlur(br, (0, 0), 1.1) - cv2.GaussianBlur(br, (0, 0), 9), 0, None)
nauta = trace(way, BOX["road"], [(-73.285, -3.785), (-73.345, -3.86), (-73.425, -3.965), (-73.46, -4.08), (-73.485, -4.21), (-73.535, -4.32), (-73.583, -4.49)], 0.0008, 40, 25)

lat8 = {"Argentina", "Brazil", "Chile", "Colombia", "Costa Rica", "Guatemala", "Mexico", "Panama"}
w = gpd.read_file(f"{work}/cty/ne_50m_admin_0_countries.shp")
frame = box(-118.5, -56.5, -33, 33.5)
borders = []
for _, c in w[w.CONTINENT.isin(["South America", "North America"])].iterrows():
    if c.ADMIN in ("Greenland", "Canada", "United States of America"):
        continue
    g = c.geometry.intersection(frame).simplify(0.045)
    for p in getattr(g, "geoms", [g]):
        if p.geom_type == "Polygon" and p.area > 0.12:
            borders.append({"on": int(c.ADMIN in lat8), "p": pack(p.exterior.coords, "latam", 1e2)})

lim = adm[((adm.departamento == "LIMA") & (adm.provincia == "LIMA")) | (adm.departamento == "CALLAO")]
print("lima districts", len(lim))
edges = lim.geometry.simplify(0.0012).boundary.union_all().intersection(box(-77.39, -12.59, -76.51, -11.56))
merged = linemerge([g for g in edges.geoms if g.geom_type == "LineString"])
lines = [pack(g.simplify(0.0014).coords, "lima", 1e4) for g in getattr(merged, "geoms", [merged]) if g.length > 0.01]

pts = json.load(open(cities))
assert len(pts) == 340
c = np.array(pts)
dots = [[int(round(x * 100)), int(round(y * 100)), int(z)] for x, y, z in np.c_[c, up(c[:, 0], c[:, 1], "latam")]]
data = {"meta": meta, "dots": dots, "borders": borders, "lima": lines, "road": pack(nauta.coords, "road", 1e4), "rivers": [pack(r.coords, "west", 1e3) for r in (pastaza, amazon, yavari)]}
json.dump(data, open(f"{out}/map.json", "w"), separators=(",", ":"))

# 6. STILL --------------------------------------------------------------------
flat = (img["latam"][:, :, ::-1] * 255).round().astype(np.uint8).copy()
for x, y, _ in dots:
    q = (int((x / 100 + 120) / 90 * flat.shape[1] * 16), int((34 - y / 100) / 92 * flat.shape[0] * 16))
    cv2.circle(flat, q, 9 * 16, (208, 226, 120), 2, cv2.LINE_AA, 4)
    cv2.circle(flat, q, 4 * 16, (255, 255, 255), -1, cv2.LINE_AA, 4)
flat = flat[60:2040, 140:1960]
for wide in (900, 1800):
    small = cv2.resize(flat, (wide, round(flat.shape[0] * wide / flat.shape[1])), interpolation=cv2.INTER_AREA)
    cv2.imwrite(f"{out}/../img/p/atlas_{wide}.jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 82])
