import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

# 1. PHOTO CROP ----------------------------------------------------------------
photo = Image.open("public/img/aerial/village_2200.jpg").convert("RGB")
photo = photo.crop((550, 0, 2200, 1466)).resize((1152, 1024), Image.LANCZOS)
photo.save("public/img/scan/photo.jpg", quality=84, optimize=True, progressive=True)
pixels = np.asarray(photo).astype(float) / 255
smooth = np.stack([ndi.gaussian_filter(pixels[..., k], 2.2) for k in range(3)], -1)
red, green, blue = smooth[..., 0], smooth[..., 1], smooth[..., 2]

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
scale = 1024 / 800
canvas = Image.new("L", photo.size, 0)
for roof in roofs:
    ImageDraw.Draw(canvas).polygon([((x - 300) * scale, y * scale) for x, y in roof], fill=255)
structures = np.asarray(canvas) > 127

# 3. WATER AND VEGETATION BY COLOUR --------------------------------------------
excess_green = 2 * green - red - blue
chroma = smooth.max(-1) - smooth.min(-1)
near_roof = ndi.binary_dilation(structures, iterations=6)
masks = {
    "water": (excess_green < 0.03) & (chroma < 0.24) & (blue > red) & ~near_roof,
    "vegetation": (excess_green > 0.1) & ~structures,
}
for name, minimum in [("water", 2600), ("vegetation", 1200)]:
    mask = ndi.binary_opening(masks[name], iterations=2)
    mask = ndi.binary_closing(mask, iterations=4)
    label, count = ndi.label(mask)
    area = ndi.sum(mask, label, range(1, count + 1))
    mask = np.isin(label, 1 + np.flatnonzero(area >= minimum))
    label, count = ndi.label(~mask)
    area = ndi.sum(~mask, label, range(1, count + 1))
    masks[name] = mask | np.isin(label, 1 + np.flatnonzero(area < minimum / 3))

# 4. SOFT MASK TEXTURE (R WATER, G VEGETATION, B STRUCTURES) -------------------
layers = [masks["water"], masks["vegetation"], structures]
soft = [ndi.gaussian_filter(m.astype(float), s) for m, s in zip(layers, (3.0, 2.4, 1.2))]
mask_image = Image.fromarray((np.stack(soft, -1) * 255).astype(np.uint8))
mask_image.save("public/img/scan/mask.webp", quality=88, method=6)
{name: round(float(mask.mean()), 3) for name, mask in masks.items()}
