// Cubie model of the 3x3x3 cube, Kociemba's conventions.
//
// Facelet string: 54 letters, faces in the order U, R, F, D, L, B, nine
// facelets each, read row by row as the face is seen from outside, U up for
// R, F, L and B, F at the bottom of U's picture and F at the top of D's.
// The solved cube is U*9 R*9 F*9 D*9 L*9 B*9.
//
// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB are 0..7; edges UR, UF, UL,
// UB, DR, DF, DL, DB, FR, FL, BL, BR are 0..11. A cube is (cp, co, ep, eo):
// cp[i] is the corner cubie at corner position i, co[i] its twist (0..2);
// ep[i] the edge cubie at edge position i, eo[i] its flip (0..1). A move is
// a number face*3 + power: face 0..5 (U R F D L B), power 0 a quarter turn,
// 1 a half turn, 2 a counter-clockwise quarter turn.

export const FACES = 'URFDLB';
export const MOVE_NAMES = [
  'U', "U2", "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'",
  'L', 'L2', "L'", 'B', 'B2', "B'",
];

// Corner positions: URF UFL ULB UBR DFR DLF DBL DRB.
// Edge positions:   UR UF UL UB DR DF DL DB FR FL BL BR.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** The six face turns as cubie permutations and orientation deltas. */
export const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

export interface Cubie {
  cp: Int8Array; // 8, corner cubie at each position (-1: no cubie, partial states)
  co: Uint8Array; // 8, twist 0..2
  ep: Int8Array; // 12, edge cubie at each position (-1: none)
  eo: Uint8Array; // 12, flip 0..1
}

export function solved(): Cubie {
  return {
    cp: Int8Array.from([0, 1, 2, 3, 4, 5, 6, 7]),
    co: new Uint8Array(8),
    ep: Int8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    eo: new Uint8Array(12),
  };
}

export function clone(c: Cubie): Cubie {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

/** this = this * m (apply m after this), corners only. */
export function cornerMultiply(c: Cubie, m: { cp: number[]; co: number[] }): void {
  const cp = new Int8Array(8);
  const co = new Uint8Array(8);
  for (let to = 0; to < 8; to++) {
    const from = m.cp[to];
    cp[to] = c.cp[from];
    co[to] = (c.co[from] + m.co[to]) % 3;
  }
  c.cp = cp;
  c.co = co;
}

/** this = this * m, edges only. */
export function edgeMultiply(c: Cubie, m: { ep: number[]; eo: number[] }): void {
  const ep = new Int8Array(12);
  const eo = new Uint8Array(12);
  for (let to = 0; to < 12; to++) {
    const from = m.ep[to];
    ep[to] = c.ep[from];
    eo[to] = (c.eo[from] + m.eo[to]) % 2;
  }
  c.ep = ep;
  c.eo = eo;
}

/** Apply move m (face*3 + power) to the cube, in place. */
export function applyMove(c: Cubie, m: number): void {
  const face = BASIC[(m / 3) | 0];
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) {
    cornerMultiply(c, face);
    edgeMultiply(c, face);
  }
}

/** Apply a list of moves, in place. */
export function applyMoves(c: Cubie, moves: number[]): void {
  for (const m of moves) applyMove(c, m);
}

export function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

/** The facelet string of this cube. */
export function toFacelets(c: Cubie): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) {
      out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
    }
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) {
      out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
    }
  }
  return out.join('');
}

/** Parse a 54-letter facelet string into a cubie state; null when invalid. */
export function fromFacelets(s: string): Cubie | null {
  if (s.length !== 54) return null;
  const c = solved();
  for (let i = 0; i < 8; i++) {
    const f = CORNER_FACELET[i];
    const colors = [s[f[0]], s[f[1]], s[f[2]]].join('');
    let ori = -1;
    let cubie = -1;
    for (let j = 0; j < 8; j++) {
      if (CORNER_COLOR[j] === colors) { cubie = j; ori = 0; break; }
    }
    if (cubie < 0) {
      for (let k = 1; k < 3; k++) {
        const rot = colors.slice(k) + colors.slice(0, k);
        for (let j = 0; j < 8; j++) {
          if (CORNER_COLOR[j] === rot) { cubie = j; ori = k; break; }
        }
        if (cubie >= 0) break;
      }
    }
    if (cubie < 0) return null;
    c.cp[i] = cubie;
    c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const f = EDGE_FACELET[i];
    const colors = [s[f[0]], s[f[1]]].join('');
    let cubie = EDGE_COLOR.indexOf(colors);
    let ori = 0;
    if (cubie < 0) {
      cubie = EDGE_COLOR.indexOf(colors[1] + colors[0]);
      ori = 1;
    }
    if (cubie < 0) return null;
    c.ep[i] = cubie;
    c.eo[i] = ori;
  }
  // Round-trip: rejects bad centres, duplicate cubies and impossible states.
  if (toFacelets(c) !== s) return null;
  return c;
}

/** The inverse cube: undoing it undoes this one. */
export function invert(c: Cubie): Cubie {
  const inv = solved();
  for (let i = 0; i < 8; i++) {
    inv.cp[c.cp[i]] = i;
    inv.co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[c.ep[i]] = i;
    inv.eo[c.ep[i]] = c.eo[i];
  }
  return inv;
}

/** The inverse of one move. */
export function inverseMove(m: number): number {
  const face = (m / 3) | 0;
  const p = m % 3;
  return face * 3 + (p === 1 ? 1 : 2 - p);
}

/** The inverse of a move list (reversed, each move inverted). */
export function inverseMoves(moves: number[]): number[] {
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) out[moves.length - 1 - i] = inverseMove(moves[i]);
  return out;
}

// ---------------------------------------------------------------------------
// Whole-cube rotations, built from 3D geometry on the facelets.
//
// A facelet is a (normal, centre) pair in cube coordinates: x right (R),
// y up (U), z out of F. Faces: U (0,1,0), R (1,0,0), F (0,0,1), D (0,-1,0),
// L (-1,0,0), B (0,0,-1). Within a face, as seen from outside with U up
// (F at the bottom of U's picture, F at the top of D's), right/up vectors:
//   U: right +X, up -Z     R: right -Z, up +Y     F: right +X, up +Y
//   D: right +X, up +Z     L: right +Z, up +Y     B: right -X, up +Y
// Facelet (row r, col c) has centre normal + right*(c-1) + up*(1-r).
// A rotation is a 3x3 integer matrix R; the facelet now at (n, centre) came
// from (R^T n, R^T centre).

const FACE_NORMAL = [
  [0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1],
];
const FACE_RIGHT = [
  [1, 0, 0], [0, 0, -1], [1, 0, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0],
];
const FACE_UP = [
  [0, 0, -1], [0, 1, 0], [0, 1, 0], [0, 0, 1], [0, 1, 0], [0, 1, 0],
];

interface FaceletGeom { n: number[]; c: number[]; }

const GEOM: FaceletGeom[] = (() => {
  const g: FaceletGeom[] = [];
  for (let f = 0; f < 6; f++) {
    for (let r = 0; r < 3; r++) {
      for (let col = 0; col < 3; col++) {
        const n = FACE_NORMAL[f];
        const rt = FACE_RIGHT[f];
        const up = FACE_UP[f];
        g.push({
          n,
          c: [
            n[0] + rt[0] * (col - 1) + up[0] * (1 - r),
            n[1] + rt[1] * (col - 1) + up[1] * (1 - r),
            n[2] + rt[2] * (col - 1) + up[2] * (1 - r),
          ],
        });
      }
    }
  }
  return g;
})();

function vecKey(v: number[]): string {
  return v[0] + ',' + v[1] + ',' + v[2];
}
const GEOM_INDEX = new Map<string, number>();
for (let i = 0; i < 54; i++) GEOM_INDEX.set(vecKey(GEOM[i].n) + '|' + vecKey(GEOM[i].c), i);

function matVec(m: number[][], v: number[]): number[] {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}
function transpose(m: number[][]): number[][] {
  return [
    [m[0][0], m[1][0], m[2][0]],
    [m[0][1], m[1][1], m[2][1]],
    [m[0][2], m[1][2], m[2][2]],
  ];
}

export interface Rotation {
  /** perm[i]: index in the original string of the facelet now at i. */
  perm: Int8Array | number[];
  /** faceMap[g]: the original face of a move on face g of the rotated cube. */
  faceMap: number[];
}

/** Build a whole-cube rotation from its 3x3 matrix (maps (x,y,z)). */
export function rotationFromMatrix(m: number[][]): Rotation {
  const rt = transpose(m);
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) {
    const src = GEOM_INDEX.get(vecKey(matVec(rt, GEOM[i].n)) + '|' + vecKey(matVec(rt, GEOM[i].c)));
    if (src === undefined) throw new Error('rotation does not map facelets');
    perm[i] = src;
  }
  const faceMap = new Array(6);
  for (let g = 0; g < 6; g++) {
    const n = matVec(rt, FACE_NORMAL[g]);
    faceMap[g] = FACE_NORMAL.findIndex((fn) => fn[0] === n[0] && fn[1] === n[1] && fn[2] === n[2]);
  }
  return { perm, faceMap };
}

/** The three orientations we solve from: identity, U->R, U->F. */
export const ROTATIONS: Rotation[] = [
  rotationFromMatrix([[1, 0, 0], [0, 1, 0], [0, 0, 1]]),
  rotationFromMatrix([[0, 1, 0], [-1, 0, 0], [0, 0, 1]]),
  rotationFromMatrix([[1, 0, 0], [0, 0, -1], [0, 1, 0]]),
];

/** Rotate a facelet string: rotated[i] = original[perm[i]]. */
export function rotateFacelets(s: string, rot: Rotation): string {
  let out = '';
  for (let i = 0; i < 54; i++) out += s[rot.perm[i]];
  return out;
}

/**
 * The facelet string of the cube after a whole-cube rotation, re-expressed in
 * the standard frame: the face now on top is read as U, its centre colour
 * relabelled to U, and so on. The result is a standard cube string (correct
 * centres) that the ordinary parser reads; a solution of it maps back to a
 * solution of the original cube through unrotateMoves.
 */
export function rotateCubeString(s: string, rot: Rotation): string {
  const rs = rotateFacelets(s, rot);
  const relabel: Record<string, string> = {};
  for (let f = 0; f < 6; f++) relabel[rs[9 * f + 4]] = FACES[f];
  let out = '';
  for (let i = 0; i < 54; i++) out += relabel[rs[i]];
  return out;
}

/** Map a move on the rotated cube back to a move on the original cube. */
export function unrotateMove(m: number, rot: Rotation): number {
  const face = (m / 3) | 0;
  return rot.faceMap[face] * 3 + (m % 3);
}

/** Map a whole solution on the rotated cube back to the original cube. */
export function unrotateMoves(moves: number[], rot: Rotation): number[] {
  return moves.map((m) => unrotateMove(m, rot));
}

/** Parse a move token (U, U2, U') to a move number; -1 when not a move. */
export function parseMove(tok: string): number {
  if (tok.length < 1 || tok.length > 2) return -1;
  const f = FACES.indexOf(tok[0]);
  if (f < 0) return -1;
  if (tok.length === 1) return f * 3;
  if (tok[1] === '2') return f * 3 + 1;
  if (tok[1] === "'") return f * 3 + 2;
  return -1;
}
