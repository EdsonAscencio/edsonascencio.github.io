import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

# 1. FULL PHOTO ----------------------------------------------------------------
photo = Image.open("public/img/aerial/village_2200.jpg").convert("RGB")
photo = photo.resize((1536, 1024), Image.LANCZOS)
pixels = np.asarray(photo).astype(float) / 255
smooth = np.stack([ndi.gaussian_filter(pixels[..., k], 2.2) for k in range(3)], -1)
red, green, blue = smooth[..., 0], smooth[..., 1], smooth[..., 2]
luma = pixels @ np.array([0.299, 0.587, 0.114])

# 2. ROOFS AND WALKWAY, DIGITISED BY HAND --------------------------------------
roofs = [
    [(684, 82), (709, 84), (679, 692), (653, 690)],
    [(485, 0), (563, 4), (561, 54), (484, 48)],
    [(565, 0), (630, 0), (628, 37), (564, 33)],
    [(499, 625), (526, 626), (527, 641), (578, 641), (583, 695), (545, 699), (541, 680), (496, 680)],
    [(903, 571), (942, 601), (905, 642), (870, 608)],
    [(970, 610), (1009, 645), (937, 723), (899, 685)],
    [(737, 705), (791, 702), (798, 800), (739, 800)],
    [(808, 706), (858, 704), (862, 765), (810, 770)],
]
canvas = Image.new("L", photo.size, 0)
for roof in roofs:
    ImageDraw.Draw(canvas).polygon([(x * 1.28, y * 1.28) for x, y in roof], fill=255)
structures = np.asarray(canvas) > 127

# 3. WATER AND CANOPY ----------------------------------------------------------
excess_green = 2 * green - red - blue
chroma = smooth.max(-1) - smooth.min(-1)
near_roof = ndi.binary_dilation(structures, iterations=6)
water = (excess_green < 0.03) & (chroma < 0.24) & (blue > red) & ~near_roof
water = ndi.binary_closing(ndi.binary_opening(water, iterations=2), iterations=4)
label, count = ndi.label(water)
area = ndi.sum(water, label, range(1, count + 1))
water = np.isin(label, 1 + np.flatnonzero(area >= 2600))
detail = np.sqrt(ndi.gaussian_filter((luma - ndi.gaussian_filter(luma, 9)) ** 2, 11))
rough = np.clip((detail - 0.055) / 0.075, 0, 1)
trees = ndi.gaussian_filter(((excess_green > 0.1) & (rough > 0.3) & ~structures).astype(float), 6) > 0.5
canopy = 1 - np.exp(-ndi.distance_transform_edt(trees) / 26)
height = ndi.gaussian_filter(np.where(structures, 0.38, 0.1 + 0.8 * canopy) * ~water, 7)

# 4. MOTION MAP (R WATER, G HEIGHT, B CANOPY) ----------------------------------
layers = [ndi.gaussian_filter(water.astype(float), 3), height, ndi.gaussian_filter(canopy, 4)]
motion = Image.fromarray((np.clip(np.stack(layers, -1), 0, 1) * 255).round().astype(np.uint8))
motion.resize((960, 640), Image.LANCZOS).save("public/img/aerial/village_motion.webp", quality=88, method=6)
round(float(water.mean()), 3), round(float(trees.mean()), 3)
