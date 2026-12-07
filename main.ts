// Rubik's Cube solver for make.fun's rubiks-cube-solver-01.
//
// Reads /input/<id>/cube.txt for i001..i010 and writes
// /output/<id>/solution.txt for each: the shortest two-phase solution the
// search finds within a fixed node budget. The budget is counted in search
// nodes, never wall time, so two runs on the same set answer byte for byte
// the same. No network, no clock reads, no files outside /input and /output
// (besides this program itself).
//
// Usage (local test on the kit's practice set):
//   MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets, MOVE_NAMES } from './solver/cube.ts';
import { initTables } from './solver/tables.ts';
import { solveCube, solveOne } from './solver/search.ts';

// Search nodes per cube in the main pass. The table build is ~2 s and the
// search runs at roughly a million nodes a second with the ordered phase 1,
// so this keeps a whole set well inside the 60 s wall budget with room for
// a harder set and a slower machine. Par (scramble length - 2) is 14..16;
// the search stops improving a cube at 14 moves, the lowest par a set can
// hold, which always scores the full 1,000.
const NODES_PER_CUBE = 6_000_000;
// Emergency budget for a cube the main pass left unsolved: a first-solution
// search at a longer cap, so every cube is always answered.
const EMERGENCY_NODES = 20_000_000;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const T = initTables();
for (const id of readdirSync(I).sort()) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = fromFacelets(text);
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  // Par is not in the input files; the search stops improving at 14 moves,
  // the lowest par a set can hold, which always scores the full 1,000.
  let { moves } = solveCube(cube, T, NODES_PER_CUBE, 14);
  if (moves === null) {
    const r = solveOne(cube, T, EMERGENCY_NODES, 14, 24, true);
    moves = r.moves;
  }
  if (moves === null) throw new Error(`${id}: no solution found`);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
}
