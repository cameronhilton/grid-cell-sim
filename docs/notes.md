# Notes — the thread behind the sim

Working notes from the research conversation that produced this sim
(2026-11-15). Claims are as checked that day; citations at the end.

## 1. Is there a non-biological equivalent of grid cells?

No single equivalent; three levels exist.

- **Functional/math** — a multi-scale periodic phase code for path
  integration: a sum of sinusoids / Fourier basis. Production SLAM does the
  same job with plain Cartesian floats and never simulates cells.
- **Learned** — Banino et al. (DeepMind, *Nature* 2018): an RNN trained
  only to path-integrate spontaneously developed grid-like units (129/512
  hexagonal), which then enabled vector-based shortcut navigation beating
  expert humans. Later replications found the emergence fragile and
  sensitive to training details.
- **Built** — RatSLAM (Milford): continuous-attractor pose cells +
  local-view cells + experience map; OpenRatSLAM on ROS, low-res monocular
  camera only. NeuroSLAM extends it to 3D grids for drones; DolphinSLAM
  underwater. Closest thing to shipped hardware: QUT's LENS (*Science
  Robotics* 2025) — spiking net + event camera on a single SynSense Speck
  neuromorphic chip, 44k parameters / 180 KB, <8% of conventional energy,
  place recognition up to 8 km. No commercial stack (ARKit/ARCore, Waymo,
  DJI, robot vacuums) uses literal grid cells. Uber H3 / Google S2
  hexagonal tilings are indexing only, not path integration.

## 2. "Just clunky data compression at multiple scales?"

Essentially yes for silicon, no for neurons. The code is a **residue
number system / spatial odometer**: each module reports position modulo
its period, and modules at successive scales combine combinatorially —
clock hands, odometer wheels. Moving = phase shift; vector-to-goal =
phase difference. Both are cheap in neural hardware, where a position
must be *computed* by a population, not stored in a register. A transistor
just stores a float, so simulating the neurons to get a worse code is why
production SLAM doesn't bother.

## 3. Arbitrary dimensions?

Mathematically yes: `phase = (k · x) mod 2π` for x in R^D is a Fourier /
residue code on a D-torus (cf. GridPE as a unifying positional-encoding
framework; Space2Vec for the geographic case). But the hexagonal lattice
is a 2D optimal-packing accident — 3D's optimum is FCC, 8D is E8, 24D the
Leech lattice, most D unproven. Biology already breaks at 3D: grid cells
in flying bats (Ginosar et al. 2021) have locally ordered fields with a
characteristic spacing but **no global lattice**. Non-spatial reuse is
mostly low-D: humans navigating a conceptual 2D space (bird neck × leg
length) show the same hexagonal fMRI signal (Constantinescu et al. 2016).
And the cost per dimension — volume grows as (range/resolution)^D — still
applies to any code.

## 4. Must the scales be maintained? Can distance be a function?

Within a traversal, relative scale, orientation, and phase across modules
must stay registered (ratio ~1.4–1.7). Independent module drift does not
produce small errors; it produces catastrophic alias jumps. Across visits
the whole system can shift, rotate, rescale, and re-anchor to landmarks.

Scale *is* a function in biology: grids expand ~37% in novel environments
and contract with familiarity, shear with enclosure geometry, stretch and
compress with the arena, and over-represent goals. Formally
`phase = k · f(x) mod 2π`. A global scaling preserves vector arithmetic; a
position-dependent f gives a warped metric and breaks straight-line
decoding unless the reader knows f⁻¹.

## 5. A fractal grid cell?

The module stack already is truncated discrete self-similarity — the same
motif in geometric progression (theory optimum ratio ~3/2; √e also
proposed). Biology stops at ~4–5 modules: smallest period ~30 cm (noise
floor), largest a few metres. In software, more levels cost linearly for
exponential range/resolution (cf. Instant-NGP's multiresolution hash
encoding, 16 geometric levels). A literally recursive single cell,
Σ cos(rⁿ k·x) decoded coarse-then-residual, is constructible but buys
nothing informationally and loses simultaneous all-scales attractor
integration. Small-integer ratios alias and waste capacity — hence the
awkward ~1.4–1.65 ratio rather than a clean 2.

## 6. Grid cells for time

Three senses, all real:

1. The *same* MEC grid cells multiplex time and distance — rats running in
   place on a treadmill, speed varied to disentangle: cells fired at
   specific elapsed times and/or distances, many with multiple periodic
   fields; individual cells lean time, distance, or conjunctive (Kraus et
   al. 2015).
2. Dedicated time cells — hippocampal time cells sequentially tile a
   10–20 s delay (place-cell analogue; fields widen later, Weber's law);
   MEC has a largely non-overlapping time-encoding subcircuit active
   during immobility (Heys & Dombeck 2018).
3. Literally periodic-in-time cells — human entorhinal temporally periodic
   cells (seconds to many minutes, remap by task), described by their
   authors as 1D temporal grid-like cells; plus fMRI grid-like activity
   for mentally traversing an age × time-of-day 2D space.

## 7. How compact is a sparse map? Can the space be rebuilt from it?

See `docs/design.md` for the numbers. Headlines: live position is 10
phases carrying ~20 bits; the whole experience map grows with distance
walked, not area covered. Landmark *positions* are recoverable by
clustering anchor/revisit nodes; landmark *names*, obstacles, and
unvisited space are not recoverable at all — the sparse trajectory graph
is consistent with many different spaces.

## 8. Confidence, emergence, and astronomy

A node or landmark "emerging" is a real phenomenon, not magic: one module
gives an infinite lattice of candidate positions; each added module,
scale, or revisit intersects the candidate sets, and the posterior
collapses from multimodal to unimodal at a uniqueness threshold (cf. the
third range circle in trilateration). The error is reporting that
crossing as certainty and discarding the runner-up minimum.

Inferring unobserved objects in astronomy is the same inverse problem:

- **Neptune** — Le Verrier and Adams worked backward from Uranus's
  orbital residuals to an unseen planet's mass, distance, and position;
  found within ~1° on the first night of looking.
- **The failure modes matter as much** — Vulcan (Mercury's precession was
  relativity, not a planet) and the Planet X predictions show the same
  method with a wrong model. Planet Nine is the same argument today, with
  confidence contested over selection bias — the analogue of one drift
  episode faking a landmark cluster.
- **Event Horizon Telescope** — the closest mathematical match. Each
  baseline measures one Fourier component of the image; coverage is
  sparse, so inversion is highly under-constrained. Imaging works from
  visibility amplitudes and **closure phases** — phases around a closed
  baseline triangle that cancel station errors, exactly as Δphase around
  a walked loop cancels drift. Confidence practice: multiple independent
  pipelines, sparsity/smoothness priors, cross-validation, and
  injection-recovery on synthetic data; features all methods agree on
  (the ring) get high confidence.
- Dark-matter lensing mass maps and radial-velocity exoplanets follow the
  same pattern: a latent object is believed because a forward model with
  it fits the phases/residuals far better, with confidence expressed as an
  evidence ratio and a false-alarm probability.

| Sim | Astronomy |
|---|---|
| grid phase | visibility phase / orbital residual |
| alias lattice | sidelobes / periodogram aliases |
| adding modules | adding baselines |
| loop closure | closure phase |
| decoder minimum | likelihood maximum |
| forgotten second minimum | false planet / false landmark |

## References

- Banino et al. 2018, "Vector-based navigation using grid-like
  representations in artificial agents," *Nature*.
- Kraus et al. 2015, "Grid cells integrate time and distance," *Neuron*.
- Heys & Dombeck 2018, time-encoding subcircuit in MEC, *Nature
  Neuroscience*.
- Ginosar et al. 2021, 3D grid cells in flying bats (local order, no
  global lattice), *Nature*.
- Constantinescu, O'Reilly & Behrens 2016, grid-like coding of conceptual
  space, *Science*.
- Hines, Milford & Fischer 2025, LENS neuromorphic localisation,
  *Science Robotics* 10(103):eads3968.
- Akiyama et al. 2017, EHT sparse modelling from visibility amplitudes
  and closure phases, *ApJ* 838:1.
