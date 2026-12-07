# Grid Cell Sim

![Grid Cell Sim: five grid modules, the decoded position, and the experience map](assets/screenshot.png)

<sub>Short demo: [`assets/demo.gif`](assets/demo.gif)</sub>

A macroscopic grid-cell system that functions: five hexagonal grid modules
path-integrate movement as phases only, a residue decoder recovers position
from the phases alone, and place nodes dropped along the way build a sparse
experience map of the space.

By Cameron Hilton. Released under the [MIT License](LICENSE).

## Run it

Open `index.html` in a browser. No build step, no server, no dependencies, and no
network requests: everything is in the one file and uses system fonts.

- Walk with WASD / arrow keys, the on-screen pad, drag-to-walk, or the
  autopilot ("Walk a loop for me").
- Arenas: Room 12 m / Yard 24 m / Field 48 m.
- Odometry-drift and heading-wobble sliders degrade the path integration so
  the decoded position visibly diverges from ground truth; passing within
  2.2 m of a landmark (Barn, Front gate, Old oak, Pond, House) triggers loop
  closure and re-anchors all phases.

## What's in it

- **Grid modules** — 5 modules, periods in a √2 (≈1.41) geometric
  progression (Yard: 5.66, 4.00, 2.83, 2.00, 1.41 m). Movement updates only
  the 10 phases (2 per module); position is never stored by the integrator.
- **Residue decoder** — recovers (x, y) by minimising total phase cost over
  the arena, coarse-to-fine to ~0.015 m steps (~0.02 m error at rest).
- **Experience map** — a place node drops every 2.5 m (or manually). Each
  node stores a snapshot of all 10 grid phases; links between successive
  nodes are derived Δphase records. The map is *not* stored as coordinates.
- **Compactness readout + export** — live node count, measured JSON size of
  the serialised map, and information bits per node vs. a dense 2 cm
  occupancy raster of the same arena. Export Map JSON downloads the map.
- **Reconstruction panel** — "Rebuild the space from the map alone" decodes
  positions from the stored phases only (never the node's coordinates),
  clusters anchor nodes to re-derive landmark positions (graded against
  truth), and rebuilds the visited footprint: path length from Δphase
  links, bounding box, convex-hull area/coverage. It states plainly what a
  sparse map cannot recover: landmark names, obstacles, unvisited space,
  and the arena's true extent.
- **Confidence scores** — every decoded fix carries a confidence built from
  module agreement at the winning position plus the margin over the
  second-best alias minimum, with an estimated ±σ and a per-module
  agreement bar. Nodes store the confidence they were dropped with
  (colour-coded on both maps, included in the export). Rederived landmarks
  are scored from anchor count, cluster spread / standard error, number of
  separate visits, member-node confidence, and cycle-consistency residual.

## Docs

- `docs/design.md` — architecture, storage format, and the confidence model.
- `docs/notes.md` — the research thread behind this: non-biological
  equivalents of grid cells, the residue/odometer view, scale maintenance
  and warped metrics, fractal (multi-scale) grids, grid/time cells,
  compactness of sparse maps, and the analogy to inferring unobserved
  objects in astronomy (Neptune, EHT closure phases, Planet Nine).

## Provenance

Built 2026-11-15 as an interactive web artifact ("Macroscopic Grid Cell
Sim") and exported to this single-file form. The artifact remains the
living copy; this repo is the durable, versioned snapshot of the sim plus
its design and research notes.
