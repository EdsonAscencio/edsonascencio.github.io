# Edson J. Ascencio: brand system

White, Apple-style, work first. Adopted 2026-12-17 (replaces the dark Ember version).

## Colour roles
| Role | Value |
|---|---|
| canvas | #FFFFFF |
| band (alternate sections) | #F5F5F7 |
| text | #1D1D1F |
| secondary text | #6E6E73 |
| hairlines | rgba(0,0,0,.1) |
| action and links (only) | blue #0066CC (hover #0071E3) |
| secondary detail (tags, roles, talk type) | sea green #0F766E on #E6F2F0 |

## Type
System stack (`-apple-system, BlinkMacSystemFont, system-ui, ...`): SF Pro on Apple devices, no
web font, no third-party request. Headings 600 with negative tracking on display sizes only;
body 17px / 1.5; tabular numerals on years and counts.

## Copy
Headings name their contents (About, Publications, Projects, Experience, Honors, Talks, Contact).
No slogans, eyebrows, section numbers or em dashes.

## Motion
A Fieldwork band: drone loop that widens to full bleed on scroll, aerial photos with light parallax.
One entrance in the hero (700 ms, ease-out, staggered); publication rows re-enter when a filter
changes (40 ms stagger); everything else static. Reduced motion: opacity only.

## Design references
Distilled from emilkowalski/skills (apple-design, emil-design-eng, animate), pbakaus/impeccable
and Leonxlnx/taste-skill, read as reference only.

## Liquid glass and scroll (2026-12-17)
Glass = translucent white (or dark over photos) fill, 14-16 px backdrop blur with 180% saturation,
bright top inner edge, a highlight that follows the pointer; Chromium adds an SVG displacement
refraction, Safari and Firefox get blur only. Used on the floating nav (turns dark over photos),
the hero's second button, the sticky publication filters and the title cards over aerial photos.
Scroll: hero text lifts and fades, photo shrinks slightly; aerial openers pin while the image
zooms out and the glass card rises; headings, rows and list items reveal on entry; publication
counters count up once. Reduced motion: no pinning or movement, opacity only.

## 3D drone, relief and moving openings (2026-12-22)
WebGL scenes, self-hosted and loaded after the page.
- **Drone** (hero and Research, Remote sensing): modelled in Blender by `tools/drone/build_drone.py`
  (`tools/drone/build.sh WORKDIR PYTHON` rebuilds `public/models/`), with physical materials and
  baked occlusion. It carries no maker's brand. In the hero it hovers over the corner of the photo,
  follows the pointer and flies down beside the reader.
- **Relief of the river community in Loreto** (`src/scenes/scan.js`, `village.js`): the drone scans
  its own nadir photo, which rises into a 3D model and then separates into water, vegetation and
  roofs. Water and vegetation come from the colours of the photo, tree heights from its texture
  (`scripts/drone_layers.py`, `scripts/drone_relief.py`) and roofs are traced by hand; heights and
  walls are illustrative, not measured, and are not results.
- **Publications** opens with drone footage of a river (`public/video/river.mp4`).
- **Projects** opens with the nadir photo set in motion in the browser (`src/scenes/living.js`,
  map from `scripts/village_motion.py`): water, canopy and a slight hover. It is an animated photo,
  not footage.
- **Study sites** (Projects, first step; `src/scenes/atlas.js`): satellite relief that flies from Latin
  America to Lima, the western Amazon and the Iquitos-Nauta road. Assets come from
  `scripts/study_map.py`. Relief is exaggerated. Only published study areas are drawn, with no
  village locations. The imagery credit line stays on the page.
- **Mosquitoes** (Research, dengue and malaria; `src/scenes/macro.js`, `mosquito.js`, `insect.js`):
  *Aedes aegypti* and *Anopheles darlingi* females, generated in code. Diagnostic features follow
  Rueda 2004 and the UF FMEL adult table (*Aedes*) and Sallum et al. 2020 (*Anopheles*); proportions
  and poses are illustrative. The photo stays, out of focus, behind the model.
- **Menu**: 66 px high, 16 px text, near-solid ground; dark over photos, white text, current
  section filled.
Reduced motion shows still frames; without WebGL 2 or with data saving on, the photos stay.
