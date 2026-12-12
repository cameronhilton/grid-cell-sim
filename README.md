# Grid Cell Sim

A grid-cell navigation system scaled up to rooms and fields, in one HTML file. Five
hexagonal grid modules path-integrate your movement as phases only: position is never
stored as (x, y). A residue decoder reads position back out of the ten phases, scores how
far to trust each fix, and place nodes dropped along the way build a sparse experience
map. You can then throw the arena away and rebuild what is recoverable from the map alone.
The point is to make the real failure modes of this kind of navigation visible: odometry
drift, aliasing between grid periods, and loop closure.

**[Try it in the browser](https://cameronhilton.github.io/grid-cell-sim/)** (GitHub Pages,
served from `main`), or open `index.html` locally.

![Autopilot walk in the 24 m Yard arena: the true path (teal) and the position decoded from grid phases only (orange dashed) drift apart, then snap back together at each landmark; place nodes build the experience map on the right](assets/hero.gif)

<sub>A real 60-second autopilot run in headless Chromium, played back at about 3× speed.
Settings: Yard arena, odometry drift 8%, heading wobble 6°/s, walking speed 2.4 m/s, loop
closure on. Watch the decode-error tile turn red as the phases slip, and the loop closures
re-anchor them. The frame is assembled from three cards of the same page (title and stats,
arena and grid modules, experience map) to fit one image.</sub>

By Cameron Hilton. Released under the [MIT License](LICENSE).

## Run it

Open `index.html` in a browser. There is no build step, no server, no dependencies and no
network requests: `index.html` loads only its sibling `style.css` and `app.js`, and uses system
fonts. No inline scripts or styles, so it runs under a strict Content-Security-Policy.

- Walk with WASD or the arrow keys, the on-screen pad, drag-to-walk, or the autopilot
  ("Walk a loop for me", which visits landmarks in random order).
- Arenas: Room 12 m, Yard 24 m, Field 48 m.
- The odometry-drift and heading-wobble sliders degrade path integration, so the decoded
  position visibly drifts from ground truth. Passing within 2.2 m of a landmark (Barn,
  Front gate, Old oak, Pond, House) triggers a loop closure that re-anchors all phases.
- The page's own tip for a first experiment: raise drift to about 5%, turn loop closure
  off, walk a big loop, and watch confidence fall before the error grows; then revisit a
  landmark to heal both.

## What's in it

- **Grid modules.** Five modules whose periods form a √2 (about 1.41) geometric
  progression (Yard: 5.66, 4.00, 2.83, 2.00, 1.41 m). Movement updates only the 10 phases
  (2 per module); the integrator never stores position.
- **Residue decoder.** Recovers (x, y) by minimizing total phase cost over the arena,
  coarse to fine down to 0.015 m steps.
- **Confidence scores.** Every decoded fix carries a confidence built from module
  agreement at the winning position and the margin over the second-best alias, with an
  estimated ±σ and a per-module agreement bar. Nodes keep the confidence they were dropped
  with (color-coded on both maps and included in the export).
- **Experience map.** A place node drops every 2.5 m (or by hand). Each node stores a
  snapshot of all 10 grid phases; links between successive nodes are Δphase records. The
  map is *not* stored as coordinates.
- **Compactness readout and export.** Live node count, the measured JSON size of the
  serialized map, and information bits per node compared with a dense 2 cm occupancy
  raster of the same arena. "Export map as JSON" downloads the map.
- **Rebuild from the map alone.** Decodes positions from the stored phases only (never
  from a node's coordinates), clusters anchor nodes to re-derive landmark positions and
  grades them against the truth, and rebuilds the visited footprint: path length from
  Δphase links, bounding box, and convex-hull area. It also says plainly what a sparse map
  cannot recover: landmark names, obstacles, unvisited space, and the arena's true extent.

![The experience map after a 45-second walk, and the rebuild panel: two landmarks re-derived from anchor nodes, graded against the truth (House off by 0.55 m, Front gate off by 1.84 m), with the visited hull, path length and cycle-consistency residual](assets/rebuild.png)

<sub>Experience map and rebuild panel from another real autopilot run (drift 5%, wobble
5°/s). Numbers vary from run to run because the autopilot picks landmarks at random.</sub>

## Layout

| Path | What it is |
|---|---|
| `index.html` | The simulator's markup |
| `style.css` | Its styles |
| `app.js` | The whole simulation, decoder and map, no dependencies |
| `docs/design.md` | Architecture, storage format, and the confidence model |
| `docs/notes.md` | The research thread behind it: non-biological equivalents of grid cells, the residue/odometer view, scale maintenance and warped metrics, multi-scale grids, grid/time cells, compactness of sparse maps, and the analogy to inferring unobserved objects in astronomy (Neptune, EHT closure phases, Planet Nine) |
| `assets/` | README media, captured from real runs of `index.html` |

There is no test suite or build. To check a change, open the page and walk.

## Provenance

Built on 2026-11-15 as an interactive web artifact ("Macroscopic Grid Cell Sim") and
exported to this static form (first a single file, since split into `index.html`, `style.css`
and `app.js`). The artifact remains the living copy; this repo is the
durable, versioned snapshot of the sim plus its design and research notes.
