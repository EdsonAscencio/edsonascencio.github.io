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

## 3D drone and layers (2026-12-22)
Two WebGL scenes (three.js, self-hosted, loaded after the page): the drone in the hero, which
hovers over the corner of the photo, follows the pointer and flies down beside the reader; and
Research, Remote sensing, where it scans a drone image of a river community in Loreto that then
separates into water, vegetation and roof planes. The drone model is built in code
(`src/scenes/drone.js`) and carries no maker's brand. Water and vegetation come from the colours
of the photo and the roofs are traced by hand (`scripts/drone_layers.py`): they illustrate the
method and are not results. Reduced motion shows one still frame; without WebGL 2 or with data
saving on, the page keeps the photos alone.
