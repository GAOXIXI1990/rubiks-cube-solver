// Kociemba coordinates, move tables and pruning tables for the two-phase
// solver. All tables are built once at startup by direct construction (move
// tables) and breadth-first search (pruning tables); nothing is read from
// disk, so the entry is self-contained.
//
// Coordinates of a cube (cp, co, ep, eo):
//   twist    corner orientation, base 3 of co[0..6]              0..2186
//   flip     edge orientation, base 2 of eo[0..10]              0..2047
//   frtobr   where the FR, FL, BL, BR edges are, and in what order:
//            combination rank (counted from the end, so the slice
//            positions {FR,FL,BL,BR} rank 0) * 24 + permutation rank
//                                                            0..11879
//   slice    frtobr / 24: which 4 of the 12 edge positions the slice
//            edges occupy                                       0..494
//   urftodlf the URF..DLF corners: combination rank * 720 + perm rank
//                                                            0..20159
//   urtodf   the UR..DF edges: combination rank * 720 + perm rank
//                                                            0..20159
// In phase 2 the slice edges stay in the slice, so frtobr there is just
// its permutation rank 0..23 (the combination rank stays 0).

import { BASIC, type Cubie, solved } from './cube.ts';

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

// Scratch buffers for the ranking helpers below (single-threaded table
// building only; they keep the hot loops allocation-free).
const _pos = new Int32Array(12);
const _seq = new Int32Array(12);
const _q = new Int32Array(12);
const _avail = new Int32Array(12);

function cnk(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = 0; i < k; i++) s = (s * (n - i)) / (i + 1);
  return s;
}

/** Rank of k-subset positions (ascending) among n: sum C(p_i, i+1). */
function combRank(pos: ArrayLike<number>, k: number): number {
  let r = 0;
  for (let i = 0; i < k; i++) r += cnk(pos[i], i + 1);
  return r;
}

/** Inverse of combRank: the positions of rank r (k of them, ascending) into out. */
function combUnrank(r: number, k: number, out: Int32Array): void {
  let rem = r;
  for (let i = k - 1; i >= 0; i--) {
    let p = i; // C(p, i+1) <= rem, largest p; p >= i always
    while (cnk(p + 1, i + 1) <= rem) p++;
    out[i] = p;
    rem -= cnk(p, i + 1);
  }
}

/** Lehmer rank of a permutation of 0..k-1. */
function permRank(seq: ArrayLike<number>, k: number): number {
  let r = 0;
  for (let i = 0; i < k; i++) {
    let c = 0;
    for (let j = i + 1; j < k; j++) if (seq[j] < seq[i]) c++;
    r += c * FACT[k - 1 - i];
  }
  return r;
}

/** Inverse of permRank into out (0..k-1 in some order). */
function permUnrank(r: number, k: number, out: Int32Array): void {
  for (let i = 0; i < k; i++) _avail[i] = i;
  let rem = r;
  let availLen = k;
  for (let i = 0; i < k; i++) {
    const f = FACT[k - 1 - i];
    const c = (rem / f) | 0;
    rem -= c * f;
    out[i] = _avail[c];
    // Remove _avail[c] by shifting left (k <= 8, trivial cost).
    for (let j = c; j < availLen - 1; j++) _avail[j] = _avail[j + 1];
    availLen--;
  }
}

// ---------------------------------------------------------------- coordinates

export function getTwist(c: Cubie): number {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + c.co[i];
  return v;
}

export function getFlip(c: Cubie): number {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + c.eo[i];
  return v;
}

/** Permutation index of pieces start..end among the positions (corners). */
function permIndexCorners(c: Cubie, start: number, end: number): number {
  const k = end - start + 1;
  let n = 0;
  for (let p = 0; p < 8; p++) {
    if (c.cp[p] >= start && c.cp[p] <= end) {
      _pos[n] = p;
      _seq[n] = c.cp[p] - start;
      n++;
    }
  }
  return combRank(_pos, k) * FACT[k] + permRank(_seq, k);
}

/** Permutation index of pieces start..end among the positions (edges). */
function permIndexEdges(c: Cubie, start: number, end: number, fromEnd: boolean): number {
  const k = end - start + 1;
  let n = 0;
  for (let p = 0; p < 12; p++) {
    if (c.ep[p] >= start && c.ep[p] <= end) {
      _pos[n] = p;
      _seq[n] = c.ep[p] - start;
      n++;
    }
  }
  if (fromEnd) {
    // Rank the position set from the end: q_i = 11 - p_{k-1-i}.
    for (let i = 0; i < k; i++) _q[i] = 11 - _pos[k - 1 - i];
    return combRank(_q, k) * FACT[k] + permRank(_seq, k);
  }
  return combRank(_pos, k) * FACT[k] + permRank(_seq, k);
}

export function getFRtoBR(c: Cubie): number {
  return permIndexEdges(c, 8, 11, true);
}
export function getURFtoDLF(c: Cubie): number {
  return permIndexCorners(c, 0, 5);
}
/**
 * The UR..DF edges, 0..20159 — but only while the cube is in G1, where those
 * six edges sit in the eight non-slice positions (combination rank over 12
 * positions would run to 665279 outside G1). Phase 1 tracks URtoUL and
 * UBtoDF instead and merges them at the phase-1/phase-2 boundary.
 */
export function getURtoDF(c: Cubie): number {
  return permIndexEdges(c, 0, 5, false);
}
/** The UR..UL edges, 0..1319 (full range, tracked through phase 1). */
export function getURtoUL(c: Cubie): number {
  return permIndexEdges(c, 0, 2, false);
}
/** The UB..DF edges, 0..1319 (full range, tracked through phase 1). */
export function getUBtoDF(c: Cubie): number {
  return permIndexEdges(c, 3, 5, false);
}

/** Factorial rank of the whole corner permutation (0..40319). */
export function getCornerPerm(c: Cubie): number {
  return permRank(c.cp, 8);
}

/** Place the corner permutation of rank `index` (0..40319), other state untouched. */
export function setCornerPerm(c: Cubie, index: number): void {
  permUnrank(index, 8, _seq);
  for (let i = 0; i < 8; i++) c.cp[i] = _seq[i];
}

/** Permutation index of edges start..end among the 12 positions (fromEnd=false). */
export function getEdgeSubset(c: Cubie, start: number, end: number): number {
  return permIndexEdges(c, start, end, false);
}

/** Place the edge subset start..end of rank `index`, other edges -1. */
export function setEdgeSubset(c: Cubie, start: number, end: number, index: number): void {
  setEdges(c, start, end, index, false);
}

/** Parity (0 even, 1 odd) of the corner permutation. */
export function cornerParity(c: Cubie): number {
  let s = 0;
  for (let i = 0; i < 8; i++) {
    for (let j = i + 1; j < 8; j++) if (c.cp[i] > c.cp[j]) s++;
  }
  return s % 2;
}

// ---------------------------------------------------------------- set (partial cubes)

function setCorners(c: Cubie, start: number, end: number, index: number): void {
  const k = end - start + 1;
  const a = (index / FACT[k]) | 0;
  const b = index % FACT[k];
  combUnrank(a, k, _pos);
  permUnrank(b, k, _seq);
  for (let i = 0; i < 8; i++) c.cp[i] = -1;
  for (let i = 0; i < k; i++) c.cp[_pos[i]] = start + _seq[i];
}

function setEdges(c: Cubie, start: number, end: number, index: number, fromEnd: boolean): void {
  const k = end - start + 1;
  const a = (index / FACT[k]) | 0;
  const b = index % FACT[k];
  combUnrank(a, k, _pos);
  if (fromEnd) {
    // q_i = 11 - p_{k-1-i}  =>  p_j = 11 - q_{k-1-j}
    for (let j = 0; j < k; j++) _q[j] = 11 - _pos[k - 1 - j];
    for (let j = 0; j < k; j++) _pos[j] = _q[j];
  }
  permUnrank(b, k, _seq);
  for (let i = 0; i < 12; i++) c.ep[i] = -1;
  for (let i = 0; i < k; i++) c.ep[_pos[i]] = start + _seq[i];
}

function setTwist(c: Cubie, twist: number): void {
  let parity = 0;
  let t = twist;
  for (let i = 6; i >= 0; i--) {
    c.co[i] = t % 3;
    parity += t % 3;
    t = (t / 3) | 0;
  }
  c.co[7] = (3 - (parity % 3)) % 3;
}

function setFlip(c: Cubie, flip: number): void {
  let parity = 0;
  let f = flip;
  for (let i = 10; i >= 0; i--) {
    c.eo[i] = f % 2;
    parity += f % 2;
    f = (f / 2) | 0;
  }
  c.eo[11] = (2 - (parity % 2)) % 2;
}

// ---------------------------------------------------------------- move tables

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_FRTOBR = 11880;
export const N_SLICE = 495;
export const N_SLICE2 = 24;
export const N_URFTODLF = 20160;
export const N_URTODF = 20160;
export const N_URTOUL = 1320;
export const N_UBTODF = 1320;

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
export const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

/** Parity after a move: a quarter turn is an odd corner permutation. */
export const PARITY_MOVE: number[][] = [0, 1].map((p) => {
  const row = new Array<number>(18);
  for (let m = 0; m < 18; m++) row[m] = p ^ (m % 3 === 1 ? 0 : 1);
  return row;
});

export interface Tables {
  twist: Int32Array;
  flip: Int32Array;
  frtobr: Int32Array;
  urftodlf: Int32Array;
  urtodf: Int32Array;
  urtoul: Int32Array;
  ubtodf: Int32Array;
  /** merge[urtoul * 336 + ubtodf] = urtodf at G1 (both < 336 there); -1 where the pair cannot come from one cube. */
  merge: Int32Array;
  sliceFlip: Uint8Array;
  sliceTwist: Uint8Array;
  sliceURFtoDLFParity: Uint8Array;
  sliceURtoDFParity: Uint8Array;
}

/** Build a move table: table[i*18 + m] is the coordinate after move m. */
export function buildMoveTable(
  size: number,
  set: (c: Cubie, i: number) => void,
  get: (c: Cubie) => number,
  corners: boolean,
): Int32Array {
  const table = new Int32Array(size * 18);
  const c = solved();
  // Scratch buffers, ping-ponged so no allocation happens in the hot loop.
  const cpA = new Int8Array(8);
  const coA = new Uint8Array(8);
  const epA = new Int8Array(12);
  const eoA = new Uint8Array(12);
  const cpB = new Int8Array(8);
  const coB = new Uint8Array(8);
  const epB = new Int8Array(12);
  const eoB = new Uint8Array(12);
  let useA = true;
  const applyFace = (face: number): void => {
    const m = BASIC[face];
    if (corners) {
      const srcCp = useA ? cpA : cpB;
      const srcCo = useA ? coA : coB;
      const dstCp = useA ? cpB : cpA;
      const dstCo = useA ? coB : coA;
      for (let to = 0; to < 8; to++) {
        const from = m.cp[to];
        dstCp[to] = srcCp[from];
        dstCo[to] = (srcCo[from] + m.co[to]) % 3;
      }
      c.cp = dstCp;
      c.co = dstCo;
    } else {
      const srcEp = useA ? epA : epB;
      const srcEo = useA ? eoA : eoB;
      const dstEp = useA ? epB : epA;
      const dstEo = useA ? eoB : eoA;
      for (let to = 0; to < 12; to++) {
        const from = m.ep[to];
        dstEp[to] = srcEp[from];
        dstEo[to] = (srcEo[from] + m.eo[to]) % 2;
      }
      c.ep = dstEp;
      c.eo = dstEo;
    }
    useA = !useA;
  };
  for (let i = 0; i < size; i++) {
    // Reset to a clean partial cube, then set this coordinate.
    for (let p = 0; p < 8; p++) { c.cp[p] = p; c.co[p] = 0; }
    for (let p = 0; p < 12; p++) { c.ep[p] = p; c.eo[p] = 0; }
    set(c, i);
    // Copy the set state into the scratch buffers.
    cpA.set(c.cp); coA.set(c.co); epA.set(c.ep); eoA.set(c.eo);
    cpB.set(c.cp); coB.set(c.co); epB.set(c.ep); eoB.set(c.eo);
    useA = true;
    for (let face = 0; face < 6; face++) {
      for (let k = 0; k < 3; k++) {
        applyFace(face);
        table[i * 18 + face * 3 + k] = get(c);
      }
      // Fourth quarter turn restores the face, back to the set state.
      applyFace(face);
    }
  }
  return table;
}

/** Breadth-first distances from the solved state over `moves`. */
export function buildPruningTable(size: number, moves: number[], next: (i: number, m: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  let done = 1;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i] + 1;
    for (const m of moves) {
      const j = next(i, m);
      if (table[j] === 255) {
        table[j] = d;
        queue[tail++] = j;
        if (++done === size) return table;
      }
    }
  }
  return table;
}

/** Build every table once. */
export function initTables(): Tables {
  const twist = buildMoveTable(N_TWIST, setTwist, getTwist, true);
  const flip = buildMoveTable(N_FLIP, setFlip, getFlip, false);
  const frtobr = buildMoveTable(N_FRTOBR, (c, i) => setEdges(c, 8, 11, i, true), getFRtoBR, false);
  const urftodlf = buildMoveTable(N_URFTODLF, (c, i) => setCorners(c, 0, 5, i), getURFtoDLF, true);
  const urtodf = buildMoveTable(N_URTODF, (c, i) => setEdges(c, 0, 5, i, false), getURtoDF, false);
  const urtoul = buildMoveTable(N_URTOUL, (c, i) => setEdges(c, 0, 2, i, false), getURtoUL, false);
  const ubtodf = buildMoveTable(N_UBTODF, (c, i) => setEdges(c, 3, 5, i, false), getUBtoDF, false);

  // merge: at G1 the UR..UL and UB..DF edges are all in the eight non-slice
  // positions, so each of their coordinates is < 336 there (combination rank
  // < 56); combining the two partial cubes gives the URtoDF coordinate.
  const merge = new Int32Array(336 * 336).fill(-1);
  const a = solved();
  const b = solved();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      for (let p = 0; p < 12; p++) { a.ep[p] = -1; b.ep[p] = -1; }
      setEdges(a, 0, 2, x, false);
      setEdges(b, 3, 5, y, false);
      let bad = false;
      for (let p = 0; p < 12; p++) {
        if (a.ep[p] !== -1) {
          if (b.ep[p] !== -1) { bad = true; break; }
          b.ep[p] = a.ep[p];
        }
      }
      merge[x * 336 + y] = bad ? -1 : getURtoDF(b);
    }
  }

  const all18: number[] = [];
  for (let m = 0; m < 18; m++) all18.push(m);
  const sliceFlip = buildPruningTable(N_SLICE * N_FLIP, all18, (i, m) => {
    const slice = i % N_SLICE;
    const fl = (i / N_SLICE) | 0;
    return flip[fl * 18 + m] * N_SLICE + ((frtobr[slice * 24 * 18 + m] / 24) | 0);
  });
  const sliceTwist = buildPruningTable(N_SLICE * N_TWIST, all18, (i, m) => {
    const slice = i % N_SLICE;
    const tw = (i / N_SLICE) | 0;
    return twist[tw * 18 + m] * N_SLICE + ((frtobr[slice * 24 * 18 + m] / 24) | 0);
  });
  const sliceURFtoDLFParity = buildPruningTable(N_SLICE2 * N_URFTODLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (urftodlf[c * 18 + m] * N_SLICE2 + frtobr[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  const sliceURtoDFParity = buildPruningTable(N_SLICE2 * N_URTODF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (urtodf[c * 18 + m] * N_SLICE2 + frtobr[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  return { twist, flip, frtobr, urftodlf, urtodf, urtoul, ubtodf, merge, sliceFlip, sliceTwist, sliceURFtoDLFParity, sliceURtoDFParity };
}
