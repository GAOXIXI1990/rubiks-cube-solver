// The two-phase search, budgeted by search nodes (never by the clock, so
// two runs on the same set answer byte for byte the same).
//
// Phase 1 drives the cube into the subgroup <U, D, R2, F2, L2, B2> (corners
// and edges oriented, slice edges in the slice), pruned by the slice+flip
// and slice+twist tables. Phase 2 solves inside that subgroup, pruned by
// the slice+corner-permutation+parity and slice+edge-permutation+parity
// tables. The search iterates phase-1 depth upward and, for every phase-1
// prefix that lands in the subgroup, tries phase 2 at increasing depth; it
// keeps the shortest solution it finds and goes on looking for shorter ones
// until its node budget is spent. It stops early once a solution reaches
// par: no shorter solution can score higher.
//
// Phase 1 tries its moves closest-to-the-subgroup first (by the resulting
// phase-1 distance) for the first few levels, where that guidance finds
// good solutions early and lets the improving search prune the rest; deeper
// levels run in face order, where the enumeration is exhaustive anyway.
//
// A cube is also tried from other views — the two other whole-cube
// orientations (phase-1 axis R or F instead of U) and the inverse cube —
// and the shortest solution over all views wins. The three axes and the
// inverse cover every distinct two-phase view of the cube.

import {
  fromFacelets, invert, inverseMoves, rotateCubeString, toFacelets,
  unrotateMoves, ROTATIONS, type Cubie, type Rotation,
} from './cube.ts';
import {
  MOVES2, N_SLICE, N_SLICE2, PARITY_MOVE, cornerParity,
  getFlip, getFRtoBR, getTwist, getUBtoDF, getURFtoDLF, getURtoUL,
  type Tables,
} from './tables.ts';

/** The moves allowed after a move of face f (no face twice running, opposite faces only in the order U D, R L, F B). */
const NEXT1: Int8Array[] = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) {
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
    }
  }
  return Int8Array.from(out);
});
const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))),
);
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** Phase-1 levels ordered by resulting distance (deeper levels run in face order). */
const ORDER_DEPTH = 6;

export interface SolveResult {
  moves: number[] | null;
  nodes: number;
}

interface SearchState {
  T: Tables;
  budget: number;
  par: number;
  maxLen: number;
  firstOnly: boolean;
  path: Int8Array;
  /** Phase-1 candidate scratch, per depth: 64 depths x 18 entries x 10 fields
   *  [m, dist1, flip, twist, slice, frtobr, urftodlf, urtoul, ubtodf, parity]. */
  cand: Int32Array;
  best: number[] | null;
  bestLen: number;
  spent: number;
  stop: boolean;
  // Initial coordinates of the cube under search.
  flip0: number;
  twist0: number;
  frtobr0: number;
  slice0: number;
  parity0: number;
  urftodlf0: number;
  urtoul0: number;
  ubtodf0: number;
}

function dist1(s: SearchState, flip: number, twist: number, slice: number): number {
  return Math.max(s.T.sliceFlip[flip * N_SLICE + slice], s.T.sliceTwist[twist * N_SLICE + slice]);
}

function dist2(s: SearchState, urtodf: number, urftodlf: number, frtobr: number, parity: number): number {
  return Math.max(
    s.T.sliceURtoDFParity[(urtodf * N_SLICE2 + frtobr) * 2 + parity],
    s.T.sliceURFtoDLFParity[(urftodlf * N_SLICE2 + frtobr) * 2 + parity],
  );
}

function phase2(
  s: SearchState,
  depth: number,
  togo: number,
  urtodf: number,
  urftodlf: number,
  frtobr: number,
  parity: number,
  last: number,
): boolean {
  if (++s.spent > s.budget) {
    s.stop = true;
    return false;
  }
  if (togo === 0) return dist2(s, urtodf, urftodlf, frtobr, parity) === 0;
  if (dist2(s, urtodf, urftodlf, frtobr, parity) > togo) return false;
  const next = NEXT2[last];
  for (let k = 0; k < next.length; k++) {
    const m = next[k];
    s.path[depth] = m;
    if (
      phase2(
        s,
        depth + 1,
        togo - 1,
        s.T.urtodf[urtodf * 18 + m],
        s.T.urftodlf[urftodlf * 18 + m],
        s.T.frtobr[frtobr * 18 + m],
        PARITY_MOVE[parity][m],
        (m / 3) | 0,
      )
    ) {
      return true;
    }
    if (s.stop) return false;
  }
  return false;
}

function tryPhase2(s: SearchState, d1: number, urftodlf: number, frtobr: number, urtoul: number, ubtodf: number, parity: number): void {
  const urtodf = s.T.merge[urtoul * 336 + ubtodf];
  if (urtodf < 0) return; // cannot happen for a cube reached by real moves
  const last = d1 === 0 ? 6 : (s.path[d1 - 1] / 3) | 0;
  const d2min = dist2(s, urtodf, urftodlf, frtobr, parity);
  for (let d2 = d2min; d1 + d2 < s.bestLen; d2++) {
    if (phase2(s, d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
      s.best = Array.from(s.path.subarray(0, d1 + d2));
      s.bestLen = d1 + d2;
      if (s.firstOnly || s.bestLen <= s.par) s.stop = true;
      return;
    }
    if (s.stop) return;
  }
}

function phase1(
  s: SearchState,
  depth: number,
  togo: number,
  flip: number,
  twist: number,
  slice: number,
  frtobr: number,
  urftodlf: number,
  urtoul: number,
  ubtodf: number,
  parity: number,
  last: number,
): void {
  if (++s.spent > s.budget) {
    s.stop = true;
    return;
  }
  if (togo === 0) {
    // In the subgroup, and the last phase-1 move is not itself a phase-2
    // move (otherwise the same full sequence is found at a shorter d1).
    if (dist1(s, flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[s.path[depth - 1]])) {
      tryPhase2(s, depth, urftodlf, frtobr, urtoul, ubtodf, parity);
    }
    return;
  }
  if (dist1(s, flip, twist, slice) > togo) return;
  const next = NEXT1[last];
  if (depth >= ORDER_DEPTH) {
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      s.path[depth] = m;
      phase1(
        s,
        depth + 1,
        togo - 1,
        s.T.flip[flip * 18 + m],
        s.T.twist[twist * 18 + m],
        (s.T.frtobr[frtobr * 18 + m] / N_SLICE2) | 0,
        s.T.frtobr[frtobr * 18 + m],
        s.T.urftodlf[urftodlf * 18 + m],
        s.T.urtoul[urtoul * 18 + m],
        s.T.ubtodf[ubtodf * 18 + m],
        PARITY_MOVE[parity][m],
        (m / 3) | 0,
      );
      if (s.stop) return;
    }
    return;
  }
  // Ordered levels: score each candidate by its resulting phase-1 distance
  // and try the closest to the subgroup first. The scratch is per-depth, so
  // a child call overwrites its own slice, never its parent's.
  const cand = s.cand.subarray(depth * 18 * 10, (depth + 1) * 18 * 10);
  let n = 0;
  for (let k = 0; k < next.length; k++) {
    const m = next[k];
    const nflip = s.T.flip[flip * 18 + m];
    const ntwist = s.T.twist[twist * 18 + m];
    const nfr = s.T.frtobr[frtobr * 18 + m];
    const nslice = (nfr / N_SLICE2) | 0;
    const d1 = dist1(s, nflip, ntwist, nslice);
    if (d1 > togo - 1) continue;
    let j = n;
    while (j > 0 && cand[(j - 1) * 10 + 1] > d1) {
      for (let q = 0; q < 10; q++) cand[j * 10 + q] = cand[(j - 1) * 10 + q];
      j--;
    }
    cand[j * 10 + 0] = m;
    cand[j * 10 + 1] = d1;
    cand[j * 10 + 2] = nflip;
    cand[j * 10 + 3] = ntwist;
    cand[j * 10 + 4] = nslice;
    cand[j * 10 + 5] = nfr;
    cand[j * 10 + 6] = s.T.urftodlf[urftodlf * 18 + m];
    cand[j * 10 + 7] = s.T.urtoul[urtoul * 18 + m];
    cand[j * 10 + 8] = s.T.ubtodf[ubtodf * 18 + m];
    cand[j * 10 + 9] = PARITY_MOVE[parity][m];
    n++;
  }
  for (let k = 0; k < n; k++) {
    const m = cand[k * 10 + 0];
    s.path[depth] = m;
    phase1(
      s,
      depth + 1,
      togo - 1,
      cand[k * 10 + 2],
      cand[k * 10 + 3],
      cand[k * 10 + 4],
      cand[k * 10 + 5],
      cand[k * 10 + 6],
      cand[k * 10 + 7],
      cand[k * 10 + 8],
      cand[k * 10 + 9],
      (m / 3) | 0,
    );
    if (s.stop) return;
  }
}

/**
 * One view of one cube: the shortest two-phase solution within `budget`
 * nodes, or null when none was found. `maxLen` caps the length accepted
 * (22 in the main pass). With `firstOnly` it stops at its first solution.
 */
export function solveOne(cube: Cubie, T: Tables, budget: number, par: number, maxLen = 22, firstOnly = false): SolveResult {
  const s: SearchState = {
    T,
    budget,
    par,
    maxLen,
    firstOnly,
    path: new Int8Array(64),
    cand: new Int32Array(64 * 18 * 10),
    best: null,
    bestLen: maxLen + 1,
    spent: 0,
    stop: false,
    flip0: getFlip(cube),
    twist0: getTwist(cube),
    frtobr0: getFRtoBR(cube),
    slice0: (getFRtoBR(cube) / N_SLICE2) | 0,
    parity0: cornerParity(cube),
    urftodlf0: getURFtoDLF(cube),
    urtoul0: getURtoUL(cube),
    ubtodf0: getUBtoDF(cube),
  };
  for (let d1 = 0; d1 < s.bestLen && !s.stop; d1++) {
    phase1(s, 0, d1, s.flip0, s.twist0, s.slice0, s.frtobr0, s.urftodlf0, s.urtoul0, s.ubtodf0, s.parity0, 6);
  }
  return { moves: s.best, nodes: Math.min(s.spent, budget) };
}

// ---------------------------------------------------------------- multi-view

interface View {
  rot: Rotation;
  inverse: boolean;
}

const VIEWS: View[] = [
  { rot: ROTATIONS[0], inverse: false },
  { rot: ROTATIONS[0], inverse: true },
  { rot: ROTATIONS[1], inverse: false },
  { rot: ROTATIONS[1], inverse: true },
  { rot: ROTATIONS[2], inverse: false },
  { rot: ROTATIONS[2], inverse: true },
];

/**
 * Solve one cube from every view, within `nodeBudget` nodes in total.
 * Views run in order; each takes an equal share of what is left, so a view
 * that finishes cheap leaves more for the rest. Stops once a solution
 * reaches par (the best score for this cube).
 */
export function solveCube(cube: Cubie, T: Tables, nodeBudget: number, par: number): SolveResult {
  let best: number[] | null = null;
  let bestLen = Infinity;
  let spentTotal = 0;
  const baseFacelets = toFacelets(cube);
  for (let v = 0; v < VIEWS.length; v++) {
    if (bestLen <= par) break;
    const remaining = nodeBudget - spentTotal;
    if (remaining <= 0) break;
    const budget = Math.floor(remaining / (VIEWS.length - v));
    const view = VIEWS[v];
    let facelets = baseFacelets;
    if (view.rot !== ROTATIONS[0]) facelets = rotateCubeString(facelets, view.rot);
    let vc = fromFacelets(facelets);
    if (vc === null) throw new Error('rotated cube does not parse');
    if (view.inverse) vc = invert(vc);
    const r = solveOne(vc, T, budget, par);
    spentTotal += r.nodes;
    if (r.moves !== null) {
      let moves = r.moves;
      if (view.inverse) moves = inverseMoves(moves);
      if (view.rot !== ROTATIONS[0]) moves = unrotateMoves(moves, view.rot);
      if (moves.length < bestLen) {
        best = moves;
        bestLen = moves.length;
      }
    }
  }
  return { moves: best, nodes: spentTotal };
}
