# Edson J. Ascencio: brand system

Personal brand, separate from InnovaLab, Yale and UPCH. Built on the Freedom palette
(GHES deck, April 2026) and the Portfolio Web Plan in the CV Master.

## Palette
| Token | Hex | Use |
|---|---|---|
| plum | #2C1F28 | dark backgrounds, headings |
| magenta | #913770 | primary accent, links, buttons |
| gold | #E8B84B | highlights, rules, numbers on dark |
| teal | #198A7C | secondary accent, data |
| blush | #F7ECF4 | cards, soft panels |
| mauve | #73586A | muted text |
| lavender | #B9A3B2 | decoration, borders on dark |
| paper | #FAF9F7 | page background |
| ink | #2C2C2C | body text |

## Type
- Display: Fraunces (variable, self-hosted). Serif headers, as the web plan recommended.
- Body: Inter (variable, self-hosted).
- Candara (the deck font) has no web licence; Fraunces replaces it on the web only.

## Mark
`public/brand/mark.svg`: three stacked bars (the E, read as bands of an epidemic or climate
series: magenta, gold, teal) beside an open chevron (the A). Plum tile for favicons.

## Rules
- No InnovaLab hexagon, no institutional logos in the brand mark.
- Gold only on plum or as thin rules; never gold text on paper.
- Motion respects `prefers-reduced-motion`.
- No third-party requests at runtime: fonts, map and scripts are bundled.
