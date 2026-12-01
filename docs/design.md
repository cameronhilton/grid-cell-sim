# Design

## Pipeline

```
velocity in ──► 5 grid modules ──► residue decoder ──► (x, y) + confidence
                (phase = k·x mod 2π,                    │
                 ratio √2)                              │
        landmark within 2.2 m ──► loop closure ─────────┤ re-anchors phases
                                                        │
        every 2.5 m ──► place node {10 phases, confidence, label, anchor}
                        └──► experience map (links = Δphase to next node)
```

The grid layer builds a *metric*, not a map. The map comes from binding
place nodes to grid phases and linking them in visit order — the RatSLAM
architecture (pose cells + local view + experience map), reduced to the
minimum that still demonstrates the real failure modes: drift, aliasing,
and loop closure.

## Scales

| Arena | World | Module periods (m) |
|---|---|---|
| Room  | 12 m  | 2.83, 2.00, 1.41, 1.00, 0.71 |
| Yard  | 24 m  | 5.66, 4.00, 2.83, 2.00, 1.41 |
| Field | 48 m  | 11.31, 8.00, 5.66, 4.00, 2.83 |

## Storage

**Live position:** 5 modules × 2 phases = 10 numbers for 2 degrees of
freedom. At the decoder's ~0.02 m working resolution that is ~18.5 bits of
position (Room), ~20.5 bits (Yard), ~22.5 bits (Field). The rest of the
10-float representation is deliberate residue-code redundancy — the
error-correction that lets coarse scales rescue fine ones, and that is
lost when drift makes modules slip relative to each other.

**Experience map (the exported JSON):** an array of nodes, one per 2.5 m
of travel. Canonical node: `{id, ph: [10 phases], label, anchor, conf}`.
Links are not surveyed distances; each link is the Δphase record between
successive nodes, from which displacement is re-derived by decoding.
Map size therefore scales as O(distance walked / 2.5 m), not O(area):
a 100 m walk is ~41 nodes, ~125 bytes of spatial information optimally
coded (~1–2 KB as JSON), vs. 1.44M cells for a dense 2 cm raster of the
24 m Yard. Unvisited space contributes zero nodes.

In the page, the map is in-memory only; Export Map JSON is how a finished
map is kept.

## Reconstruction (from the map alone)

The rebuild panel swaps each node's stored phases back into the same
decoder — stored coordinates are never read — then:

- clusters anchor nodes within 2.0 m; each cluster centroid is a
  re-derived landmark position, graded against ground truth;
- sums Δphase link displacements for total path length;
- computes the bounding box and monotone-chain convex hull of decoded
  node positions for the visited footprint and coverage.

Not recoverable, by information content rather than by implementation:
landmark *names* (semantics were never encoded), obstacles (a gap means
"never visited", equally consistent with a wall or with disinterest),
unvisited space, and the arena's true extent beyond the hull. Many
different spaces produce the identical sparse trajectory graph.

## Confidence model

A decoded fix is scored from the decoder's own cost landscape:

- **Agreement** — residual phase mismatch across modules at the winning
  position (low residual = the modules corroborate each other);
- **Uniqueness** — the margin between the best minimum's cost and the
  second-best *alias* minimum's cost (a near-tie is a coin flip, however
  deep the winner);
- combined into a confidence % and an estimated ±σ, drawn as an
  uncertainty halo whose radius grows as confidence falls.

Per-module agreement bars show which scale is dissenting. Nodes snapshot
the live confidence at drop time. A re-derived landmark's confidence
combines anchor count, cluster spread / SEM (centroid error ~ spread/√N),
the number of *separate* visits contributing (independence guards against
one drift episode faking a tight cluster), member-node confidence, and
the cycle-consistency residual (Δphases around a closed loop should sum
to zero; the residual is a truth-free trust measure for the whole loop).

Design rule carried through all of this: keep the posterior, not just the
winner. A thresholded "node emerged / landmark found" without the
runner-up minimum and the spread is how false landmarks — and false
planets — happen.
