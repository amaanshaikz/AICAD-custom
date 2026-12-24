/**
 * Wall topology for a floor of axis-aligned rooms.
 *
 * Every room edge lies on a horizontal or vertical line. Splitting those lines at every
 * edge endpoint gives "atoms": the smallest pieces of wall, each with at most one room on
 * either side. Atoms with rooms on both sides are interior walls; atoms with a room on one
 * side only are exterior walls. Doors, windows and walls are all derived from atoms.
 */

export interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Axis = "h" | "v";

export interface Atom {
  axis: Axis;
  /** y for horizontal lines, x for vertical lines. */
  at: number;
  from: number;
  to: number;
  /** Room below (h) or left of (v) the line. */
  low?: string;
  /** Room above (h) or right of (v) the line. */
  high?: string;
}

export interface Run {
  axis: Axis;
  at: number;
  from: number;
  to: number;
}

const EPS = 0.5; // mm
const key = (v: number) => Math.round(v * 10) / 10;

interface EdgePiece {
  from: number;
  to: number;
  id: string;
  side: "low" | "high";
}

export function computeAtoms(rooms: Rect[]): Atom[] {
  const atoms: Atom[] = [];
  for (const axis of ["h", "v"] as const) {
    const lines = new Map<number, EdgePiece[]>();
    const push = (at: number, piece: EdgePiece) => {
      const k = key(at);
      if (!lines.has(k)) lines.set(k, []);
      lines.get(k)!.push(piece);
    };
    for (const r of rooms) {
      if (axis === "h") {
        push(r.y + r.h, { from: r.x, to: r.x + r.w, id: r.id, side: "low" }); // top edge: room is below
        push(r.y, { from: r.x, to: r.x + r.w, id: r.id, side: "high" }); // bottom edge: room is above
      } else {
        push(r.x + r.w, { from: r.y, to: r.y + r.h, id: r.id, side: "low" }); // right edge: room is left
        push(r.x, { from: r.y, to: r.y + r.h, id: r.id, side: "high" }); // left edge: room is right
      }
    }
    for (const [at, pieces] of lines) {
      const breaks = [...new Set(pieces.flatMap((p) => [key(p.from), key(p.to)]))].sort((a, b) => a - b);
      for (let i = 0; i < breaks.length - 1; i++) {
        const from = breaks[i];
        const to = breaks[i + 1];
        if (to - from < EPS) continue;
        const covers = (p: EdgePiece) => p.from <= from + EPS && p.to >= to - EPS;
        const low = pieces.find((p) => p.side === "low" && covers(p))?.id;
        const high = pieces.find((p) => p.side === "high" && covers(p))?.id;
        if (low || high) atoms.push({ axis, at, from, to, low, high });
      }
    }
  }
  return atoms;
}

/** Joins touching atoms on the same line into longer runs. */
export function mergeRuns<T extends Run>(items: T[], same: (a: T, b: T) => boolean = () => true): T[] {
  const sorted = [...items].sort((a, b) =>
    a.axis !== b.axis ? (a.axis < b.axis ? -1 : 1) : a.at !== b.at ? a.at - b.at : a.from - b.from,
  );
  const out: T[] = [];
  for (const it of sorted) {
    const last = out[out.length - 1];
    if (last && last.axis === it.axis && last.at === it.at && Math.abs(last.to - it.from) < EPS && same(last, it)) {
      out[out.length - 1] = { ...last, to: it.to };
    } else {
      out.push({ ...it });
    }
  }
  return out;
}

export interface SharedRun extends Run {
  /** Which side of the line room `a` is on: -1 low (below/left), +1 high (above/right). */
  aSide: -1 | 1;
}

/** Runs of wall shared by rooms a and b. */
export function sharedRuns(atoms: Atom[], a: string, b: string): SharedRun[] {
  const hits = atoms
    .filter((t) => (t.low === a && t.high === b) || (t.low === b && t.high === a))
    .map((t) => ({ axis: t.axis, at: t.at, from: t.from, to: t.to, aSide: (t.low === a ? -1 : 1) as -1 | 1 }));
  return mergeRuns(hits, (x, y) => x.aSide === y.aSide);
}

export type Side = "north" | "south" | "east" | "west";

/** Runs of a room's outside wall on one side. The room is always on `roomSide` of the line. */
export function exteriorRuns(atoms: Atom[], room: Rect, side: Side): (Run & { roomSide: -1 | 1 })[] {
  const spec = {
    south: { axis: "h", at: room.y, roomSide: 1 },
    north: { axis: "h", at: room.y + room.h, roomSide: -1 },
    west: { axis: "v", at: room.x, roomSide: 1 },
    east: { axis: "v", at: room.x + room.w, roomSide: -1 },
  }[side] as { axis: Axis; at: number; roomSide: -1 | 1 };
  const hits = atoms.filter((t) => {
    if (t.axis !== spec.axis || Math.abs(t.at - spec.at) > EPS) return false;
    return spec.roomSide === 1 ? t.high === room.id && !t.low : t.low === room.id && !t.high;
  });
  return mergeRuns(hits).map((r) => ({ ...r, roomSide: spec.roomSide }));
}

export const runLength = (r: Run) => r.to - r.from;

export const longest = <T extends Run>(runs: T[]): T | undefined =>
  runs.reduce<T | undefined>((best, r) => (!best || runLength(r) > runLength(best) ? r : best), undefined);

export function overlap(a: Rect, b: Rect): { w: number; h: number } | null {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > EPS && h > EPS ? { w, h } : null;
}
