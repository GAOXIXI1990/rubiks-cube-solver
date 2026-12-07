# Rubik's Cube solver — make.fun bounty rubiks-cube-solver-01

A Node 22 program (`main.ts` at the root) that solves 10 scrambled 3x3x3 cubes
in one run, in under 60 s wall for the whole set, deterministically (it counts
search nodes, never the clock).

## How it works

Herbert Kociemba's two-phase algorithm, implemented from scratch in
`solver/` (cubie model, coordinates, move tables, pruning tables built at
startup by BFS, iterative-deepening search):

- **Phase 1** drives the cube into the subgroup `<U, D, R2, F2, L2, B2>`
  (all corners and edges oriented, slice edges in the slice), pruned by the
  slice+flip and slice+twist tables.
- **Phase 2** solves inside that subgroup, pruned by the
  slice+corner-permutation+parity and slice+edge-permutation+parity tables.
- The search keeps improving: after a first solution it goes on looking for
  shorter ones until a fixed, deterministic node budget is spent, and it
  stops early for a cube once the solution reaches par (the best score).
  Phase 1 tries its moves closest-to-the-subgroup first for the first few
  levels, which finds good solutions early and lets the improving search
  prune the rest.
- Each cube is tried from several views — three whole-cube orientations
  (phase-1 axis U, R or F) and the inverse cube — and the shortest solution
  found wins. Views are deterministic reorderings, so the two graded runs
  produce byte-identical output.

## Layout

- `main.ts` — driver: reads `/input/<id>/cube.txt`, writes
  `/output/<id>/solution.txt` for `i001`..`i010`.
- `solver/cube.ts` — cubie model, Kociemba facelet parsing, moves,
  inversion, whole-cube rotations.
- `solver/tables.ts` — coordinates, move tables, pruning tables.
- `solver/search.ts` — the budgeted two-phase search, multi-view driver.

## Local test

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

No dependencies, no network, no clock reads. Node 22.18+ (type stripping).
