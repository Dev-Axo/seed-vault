# Rime: design

A one-scene, scroll-driven site for **Rime**, a fictional seed vault in the permafrost. The style is inspired by igloo.inc: a misty 3D world, objects frozen in ice and small HUD labels. The name, objects, copy and code are all original.

## The road (one fixed canvas, seven screens)

| # | Section | Room | Camera |
|---|---|---|---|
| 01 | Vault (hero) | outside | the ice-block door in the mountainside, its seams and slit lit |
| 02 | Keeping | outside | close on the door; then flies into the slit behind a white flash |
| 03–05 | Wheat, Barley, Sorghum | inside | each seed frozen in a refracting crystal, with HUD tags on leader lines |
| 06 | Halls | inside | down an aisle of sealed seed boxes; then a white flash back out |
| 07 | Deposit | outside | a high, wide shot of the door on the mountain |

Scroll position maps straight onto the camera path (`World.keyframes()`). Lenis smooths it. When the path crosses between rooms, the camera flies to an exit point, the screen whites out, the room swaps, and the camera flies in from an entry point.

## Look

| Token | Hex | Role |
|---|---|---|
| Mist | `#a3aeba` | Outside fog and sky |
| Frost | `#dce2e8` | Inside fog |
| Ink | `#0c141c` / `#26313b` | Text |
| Signal | `#ff5b14` | Active index line, live dot and deposit button dot (never small text on the mist) |

- **Unbounded** for the wordmark, headings and stat figures. **Martian Mono** (width 87.5) for everything else.
- Labels use the `//` and `//////` slash rules and decode from random glyphs when they enter.

## Rendering

- three r187, `NoToneMapping`. A fogged dome stands in for the clear colour, so the sky and distant objects are one colour.
- Bloom runs at threshold 1.2, so only HDR parts glow: the light behind the door seams and the hall ceiling strips.
- A final shader pass adds chromatic offset from scroll speed, radial blur and white in transitions, plus grain and a vignette.
- All models are procedural and live in `js/models.js` (no model files, no downloads):
  - **Door:** chipped ice blocks (displaced rounded boxes, three variants, instanced) in a transmissive ice material with box-projected fracture-and-bubble texture, so the light core glows through. Snow pillow on the cap, icicles, snow drifts.
  - **Crystals:** hexagonal ice crystals with points (`crystalGeometry`), one large and one small satellite each, frosted roughness, clearcoat, dispersion and a fresnel rim pass.
  - **Seeds:** displaced spheres with vertex colour. Wheat has the belly crease, germ and a brush of hairs; barley a ribbed husk and awn; sorghum a germ patch with a dark rim and a hilum.
  - **Halls:** a rock tunnel and its floor (both fade in as the camera reaches them), shelving with posts and orange beams, boxes with barcode labels. Surfaces are matte so the ceiling light doesn't glint into bloom.
- The halls text has a feathered frost scrim on desktop, since the racks run behind it.
- With `prefers-reduced-motion`: no Lenis, no intro dolly, no chromatic effects.

## Sound

The "Sound: Off" toggle plays real WebAudio: filtered brown-noise wind with a slow LFO. Inside the vault the wind drops and a low 55 Hz hum rises. Nothing plays until someone clicks.

## Facts and fiction

- **Real:** the seed figures. Genebank storage at −18 °C at about 5 % moisture, and the published viability estimates: wheat about 1,700 years, barley about 2,000 and sorghum about 20,000.
- **Invented:** the archive, its halls, 90 m depth, 2 million capacity, sample IDs and contacts (`.example`). The footer says so.

## 3D assets

- Rocks, shelving, boxes, crates and light fixtures are scanned models from Poly Haven (CC0), simplified and stored in `assets/m`. Snow, concrete and rock textures in `assets/tex` are from the same source.
- `js/assets.js` loads them. `js/ice.js` is the ice shader: it marches through the chunk's thickness for cracks, cloud and blue depth.
- The seeds are built in code (`js/models.js`); no free scan of a grain exists.
- Phone: the hero keeps the portal in the top half and all words under it; the fixed top and bottom bars sit on a strip of ground colour so scrolling text never runs through them.

## Look (current)

Polar blue hour. Outside: a photographed dusk sky (Poly Haven, CC0, `assets/tex/sky.webp`), a low warm sun from camera left, blue shadows, warm light from the door, a cold lit panel above it. Inside: near-black rooms; the ice and the hall tubes carry the picture. Type is pale on a dark shade that sits over the left and the foot of the frame.
