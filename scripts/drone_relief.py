import numpy as np
from PIL import Image
from scipy import ndimage as ndi

# 1. PHOTO AND MASKS -----------------------------------------------------------
photo = np.asarray(Image.open("public/img/scan/photo.jpg").convert("RGB")).astype(float) / 255
mask = np.asarray(Image.open("public/img/scan/mask.webp").convert("RGB")).astype(float) / 255
water, vegetation, structures = (mask[..., k] > 0.5 for k in range(3))
luma = photo @ np.array([0.299, 0.587, 0.114])
excess_green = 2 * photo[..., 1] - photo[..., 0] - photo[..., 2]

# 2. CANOPY HEIGHT FROM TEXTURE ------------------------------------------------
detail = np.sqrt(ndi.gaussian_filter((luma - ndi.gaussian_filter(luma, 9)) ** 2, 11))
rough = np.clip((detail - 0.055) / 0.075, 0, 1)
trees = ndi.gaussian_filter((vegetation & (rough > 0.3)).astype(float), 5) > 0.5
label, count = ndi.label(trees)
area = ndi.sum(trees, label, range(1, count + 1))
trees = np.isin(label, 1 + np.flatnonzero(area > 700))
inside = ndi.distance_transform_edt(trees)
dome = 1 - np.exp(-inside / 17)
crowns = ndi.gaussian_filter(luma, 3.2) - ndi.gaussian_filter(luma, 15)
leaves = ndi.gaussian_filter(luma, 1.2) - ndi.gaussian_filter(luma, 4)
stand = 0.55 + 0.45 * ndi.gaussian_filter(rough, 26) / 0.9
canopy = dome * (0.6 * stand + 1.7 * crowns + 0.9 * leaves)

# 3. GROUND, BANKS AND WATER LEVEL ---------------------------------------------
shore = np.clip(ndi.distance_transform_edt(~water) / 26, 0, 1)
ground = 0.12 * shore ** 0.7 + 0.018 * (ndi.gaussian_filter(luma, 6) - 0.4)
grass = np.where(vegetation & ~trees, 0.02 * (ndi.gaussian_filter(luma, 1.5) - ndi.gaussian_filter(luma, 7)) / 0.05, 0)
near_roof = np.clip(ndi.distance_transform_edt(~structures) / 9, 0, 1)
height = np.where(water, 0, ground + np.clip(grass, -0.02, 0.03))
height = np.clip(height + canopy * near_roof, 0, 1)
height = ndi.gaussian_filter(height, 0.9)

# 4. OPEN SHADE FROM THE RELIEF ------------------------------------------------
shade = np.ones_like(height)
for radius, gain in ((4, 1.1), (12, 0.9), (34, 0.6)):
    shade *= np.clip(1 - gain * np.clip(ndi.gaussian_filter(height, radius) - height, 0, 1), 0.35, 1)
cast = ndi.shift(ndi.gaussian_filter(structures.astype(float), 5), (9, 7), order=1)
shade *= 1 - 0.45 * np.clip(cast, 0, 1) * ~structures
height_image = Image.fromarray((np.clip(height, 0, 1) * 255).round().astype(np.uint8))
height_image.save("public/img/scan/height.webp", quality=94, method=6)
shade_image = Image.fromarray((np.clip(shade, 0, 1) * 255).round().astype(np.uint8))
shade_image.resize((576, 512), Image.LANCZOS).save("public/img/scan/shade.webp", quality=80, method=6)
round(float(height.max()), 3), round(float(trees.mean()), 3)
