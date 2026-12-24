import { fmtArea, fmtLen } from "@/cad/format";
import {
  computeAtoms,
  exteriorRuns,
  longest,
  overlap,
  runLength,
  sharedRuns,
  type Atom,
  type Axis,
} from "./geometry";
import type { FloorPlanSpec, FloorSpec, RoomKind, Side } from "./schema";

export interface Opening {
  kind: "door" | "window";
  axis: Axis;
  at: number;
  from: number;
  to: number;
  thickness: number;
  /** Doors: side of the wall line the leaf swings into (-1 below/left, +1 above/right). */
  swingSide?: -1 | 1;
  label: string;
}

export interface FloorLayout {
  floor: FloorSpec;
  atoms: Atom[];
  openings: Opening[];
}

export interface Analysis {
  errors: string[];
  warnings: string[];
  floors: FloorLayout[];
}

const SIDES: Side[] = ["south", "north", "east", "west"];

/** Which way an interior door opens by default: into the higher-ranked room (ties: the first listed). */
const SWING_RANK: Record<RoomKind, number> = {
  corridor: 0, entry: 0, stair: 0, balcony: 0,
  garage: 1, living: 1, dining: 1,
  kitchen: 2, utility: 2, storage: 2, other: 2,
  study: 3, bedroom: 3,
  bathroom: 4, toilet: 4,
};

/** The square a door leaf sweeps: as wide as the door, on its swing side of the wall. */
function swingBox(o: Opening) {
  const s = o.swingSide ?? 1;
  const a = o.at;
  const b = o.at + s * (o.to - o.from);
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
  return o.axis === "h" ? { x0: o.from, x1: o.to, y0: lo, y1: hi } : { x0: lo, x1: hi, y0: o.from, y1: o.to };
}

/** Clear space to keep between two door swings that face each other, so you can walk between them. */
const PASSAGE = 600;

/**
 * True when two doors get in each other's way: their swing areas overlap, or they face each
 * other across a room or corridor with less than PASSAGE between them. Windows never clash.
 */
export function swingsClash(a: Opening, b: Opening) {
  if (a.kind !== "door" || b.kind !== "door") return false;
  const p = swingBox(a);
  const q = swingBox(b);
  const ox = Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0);
  const oy = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0);
  if (a.axis === b.axis && Math.abs(a.at - b.at) > 1) {
    // Parallel walls: compare along the wall, then the gap across.
    const [along, across] = a.axis === "h" ? [ox, oy] : [oy, ox];
    return along > 1 && across > -PASSAGE;
  }
  return ox > 1 && oy > 1;
}

/** Typical minimums; falling below gives a warning, not an error. */
const MIN: Partial<Record<RoomKind, { area?: number; side: number }>> = {
  bedroom: { area: 9, side: 2700 },
  living: { area: 12, side: 3000 },
  kitchen: { area: 5, side: 1800 },
  dining: { area: 7, side: 2400 },
  bathroom: { area: 2.5, side: 1200 },
  toilet: { area: 1.1, side: 900 },
  corridor: { side: 900 },
  entry: { side: 1000 },
  stair: { area: 3.5, side: 900 },
  study: { area: 5, side: 2000 },
  garage: { area: 13, side: 2700 },
  balcony: { side: 900 },
};
const NEEDS_WINDOW: RoomKind[] = ["bedroom", "living", "study", "kitchen", "dining"];

/**
 * Checks a floor plan spec and works out where every wall opening goes.
 * Errors are written for the assistant to read and fix; warnings are shown to both.
 */
export function analyze(spec: FloorPlanSpec): Analysis {
  const errors: string[] = [];
  const warnings: string[] = [];
  const floors: FloorLayout[] = [];
  const u = spec.display_units;
  const L = (mm: number) => `${fmtLen(mm, u)}${u === "ft" ? "" : ` ${u}`}`;
  const ext = spec.walls.exterior;
  const int = spec.walls.interior;
  const margin = ext / 2;
  // Wall needed beside an opening: enough to clear a meeting wall plus a 50 mm nib each side.
  const CLEAR = ext + 100;
  const multi = spec.floors.length > 1;

  spec.floors.forEach((floor, fi) => {
    const pre = multi ? `[${floor.name}] ` : "";
    const err = (m: string) => errors.push(pre + m);
    const warn = (m: string) => warnings.push(pre + m);
    const before = errors.length;
    const rooms = floor.rooms;
    const byId = new Map(rooms.map((r) => [r.id, r]));
    // Doors open into the room you are entering, never into a corridor, entry, stair or balcony.
    const swingTarget = (p: string, q: string) =>
      SWING_RANK[byId.get(q)!.kind] > SWING_RANK[byId.get(p)!.kind] ? q : p;
    const roomName = (id: string) => `${byId.get(id)?.name ?? id} (${id})`;

    // Ids
    const seen = new Set<string>();
    for (const r of rooms) {
      if (r.id === "outside") err(`"outside" is reserved for entrance doors; rename room "${r.name}".`);
      if (seen.has(r.id)) err(`Room id "${r.id}" is used more than once on this floor; ids must be unique.`);
      seen.add(r.id);
    }

    // Size and plot fit
    for (const r of rooms) {
      if (r.w < 600 || r.h < 600)
        err(`${roomName(r.id)} is ${L(r.w)} × ${L(r.h)}; every room must be at least 600 mm in both directions.`);
      if (r.x < margin - 0.5 || r.y < margin - 0.5 || r.x + r.w > spec.plot.width - margin + 0.5 || r.y + r.h > spec.plot.depth - margin + 0.5)
        err(
          `${roomName(r.id)} spans x ${r.x}..${r.x + r.w}, y ${r.y}..${r.y + r.h} mm, outside the plot. ` +
            `Keep every room inside x ${margin}..${spec.plot.width - margin} and y ${margin}..${spec.plot.depth - margin} mm ` +
            `(half the exterior wall from the plot edge).`,
        );
    }

    // Overlaps
    for (let i = 0; i < rooms.length; i++)
      for (let j = i + 1; j < rooms.length; j++) {
        const o = overlap(rooms[i], rooms[j]);
        if (o)
          err(
            `${roomName(rooms[i].id)} and ${roomName(rooms[j].id)} overlap by ${Math.round(o.w)} × ${Math.round(o.h)} mm. ` +
              `Rooms may touch along an edge but must not overlap.`,
          );
      }

    if (errors.length > before) return; // geometry below needs a clean room layout

    const atoms = computeAtoms(rooms);
    const openings: Opening[] = [];

    // Doors
    const graph = new Map<string, Set<string>>(rooms.map((r) => [r.id, new Set()]));
    const entranceRooms = new Set<string>();
    floor.doors.forEach((d, di) => {
      const [p, q] = d.between;
      const label = `Door ${di + 1} (${p} ↔ ${q})`;
      if (p === q) return err(`${label}: a door needs two different rooms.`);
      if (p === "outside" && q === "outside") return err(`${label}: at least one side must be a room.`);
      const unknown = [p, q].filter((id) => id !== "outside" && !byId.has(id));
      if (unknown.length)
        return err(`${label}: unknown room id ${unknown.map((x) => `"${x}"`).join(", ")}. Room ids on this floor: ${[...byId.keys()].join(", ")}.`);
      if (d.swing_into && d.swing_into !== p && d.swing_into !== q)
        return err(`${label}: swing_into must be "${p}" or "${q}".`);

      if (p === "outside" || q === "outside") {
        const roomId = p === "outside" ? q : p;
        const room = byId.get(roomId)!;
        const sides = d.side ? [d.side] : SIDES;
        const runs = sides
          .flatMap((s) => exteriorRuns(atoms, room, s).map((r) => ({ ...r, side: s })))
          .filter((r) => runLength(r) >= d.width + CLEAR);
        if (!runs.length)
          return err(
            `${label}: ${roomName(roomId)} has no outside wall ${d.side ? `on its ${d.side} side ` : ""}long enough for a ${L(d.width)} door. ` +
              `${describeExterior(atoms, room, L)}`,
          );
        const preferred = runs.filter((r) => r.side === spec.plot.entrance);
        const run = longest(preferred.length ? preferred : runs)!;
        const c = (run.from + run.to) / 2;
        const into = d.swing_into === "outside" ? -run.roomSide : run.roomSide;
        openings.push({ kind: "door", axis: run.axis, at: run.at, from: c - d.width / 2, to: c + d.width / 2, thickness: ext, swingSide: into as -1 | 1, label });
        entranceRooms.add(roomId);
        return;
      }

      const run = longest(sharedRuns(atoms, p, q));
      if (!run || runLength(run) < d.width + CLEAR)
        return err(
          `${label}: ${roomName(p)} and ${roomName(q)} ` +
            (run
              ? `share only ${L(runLength(run))} of wall; a ${L(d.width)} door needs at least ${L(d.width + CLEAR)}.`
              : `don't share a wall. Two rooms share a wall when an edge of one lies on an edge of the other.`),
        );
      // Interior doors sit near a corner when the wall is long enough, as architects usually
      // place them; this keeps the room's middle free. Try one corner, then the other, then
      // the centre, and take the first spot whose swing doesn't hit a door already placed.
      const into = (d.swing_into ?? swingTarget(p, q)) === p ? run.aSide : (-run.aSide as -1 | 1);
      const centre = (run.from + run.to - d.width) / 2;
      const slack = runLength(run) - d.width - CLEAR;
      const starts = slack > 250 ? [run.from + CLEAR / 2, run.to - CLEAR / 2 - d.width, centre] : [centre];
      const make = (start: number): Opening => ({
        kind: "door", axis: run.axis, at: run.at, from: start, to: start + d.width, thickness: int, swingSide: into, label,
      });
      const door = starts.map(make).find((o) => !openings.some((x) => swingsClash(o, x))) ?? make(starts[0]);
      const clash = openings.find((x) => swingsClash(door, x));
      if (clash)
        warn(`${label} swings into the path of ${clash.label}. Put one of them on another wall, or set swing_into so they open away from each other.`);
      openings.push(door);
      graph.get(p)!.add(q);
      graph.get(q)!.add(p);
    });

    // Windows
    floor.windows.forEach((w, wi) => {
      const label = `Window ${wi + 1} (${w.room}, ${w.side})`;
      const room = byId.get(w.room);
      if (!room) return err(`${label}: unknown room id "${w.room}". Room ids on this floor: ${[...byId.keys()].join(", ")}.`);
      const run = longest(exteriorRuns(atoms, room, w.side));
      if (!run || runLength(run) < w.width + CLEAR)
        return err(
          `${label}: ${roomName(w.room)} has ${run ? `only ${L(runLength(run))} of` : "no"} outside wall on its ${w.side} side ` +
            `(a ${L(w.width)} window needs ${L(w.width + CLEAR)}). ${describeExterior(atoms, room, L)}`,
        );
      const c = (run.from + run.to) / 2;
      openings.push({ kind: "window", axis: run.axis, at: run.at, from: c - w.width / 2, to: c + w.width / 2, thickness: ext, label });
    });

    // Openings must not collide on the same wall line
    for (let i = 0; i < openings.length; i++)
      for (let j = i + 1; j < openings.length; j++) {
        const a = openings[i];
        const b = openings[j];
        if (a.axis === b.axis && Math.abs(a.at - b.at) < 1 && a.from < b.to + 50 && b.from < a.to + 50)
          err(`${a.label} and ${b.label} land on the same piece of wall. Move one to another wall or make them narrower.`);
      }

    // Circulation: every room reachable through doors
    const isStair = (id: string) => byId.get(id)?.kind === "stair";
    const stairs = rooms.filter((r) => r.kind === "stair").map((r) => r.id);
    if (multi && !stairs.length)
      err(`Multi-floor plans need a room of kind "stair" on every floor, in the same position on each floor.`);
    let starts: string[];
    if (fi === 0) {
      if (!entranceRooms.size) err(`Add an entrance: a door with between ["<room id>", "outside"].`);
      starts = [...entranceRooms];
    } else {
      starts = stairs;
    }
    if (starts.length) {
      const reached = new Set(starts);
      const queue = [...starts];
      while (queue.length) {
        for (const nb of graph.get(queue.shift()!) ?? []) {
          if (reached.has(nb)) continue;
          reached.add(nb);
          queue.push(nb);
        }
      }
      const lost = rooms.filter((r) => !reached.has(r.id));
      if (lost.length)
        err(
          `These rooms can't be reached through doors from the ${fi === 0 ? "entrance" : "stair"}: ` +
            `${lost.map((r) => roomName(r.id)).join(", ")}. Add doors that connect them.`,
        );
    }

    // Comfort warnings
    for (const r of rooms) {
      const m = MIN[r.kind];
      const area = (r.w * r.h) / 1e6;
      if (m?.area && area < m.area - 0.05)
        warn(`${r.name} is ${fmtArea(r.w * r.h, u)}, below the typical minimum of ${m.area} m² for a ${r.kind}.`);
      if (m && Math.min(r.w, r.h) < m.side - 1)
        warn(`${r.name} is only ${L(Math.min(r.w, r.h))} across (typical minimum ${L(m.side)}).`);
      if (NEEDS_WINDOW.includes(r.kind) && !floor.windows.some((w) => w.room === r.id))
        warn(`${r.name} has no window.`);
    }
    if (fi > 0) {
      const base = spec.floors[0].rooms.filter((r) => r.kind === "stair");
      for (const s of rooms.filter((r) => isStair(r.id)))
        if (!base.some((b) => b.x === s.x && b.y === s.y && b.w === s.w && b.h === s.h))
          warn(`Stair ${s.name} doesn't line up with a stair on ${spec.floors[0].name}.`);
    }

    floors.push({ floor, atoms, openings });
  });

  return { errors, warnings, floors };
}

function describeExterior(atoms: Atom[], room: { id: string; x: number; y: number; w: number; h: number }, L: (mm: number) => string) {
  const parts = SIDES.map((s) => [s, longest(exteriorRuns(atoms, room, s))] as const)
    .filter(([, r]) => r)
    .map(([s, r]) => `${s} (${L(runLength(r!))})`);
  return parts.length
    ? `Its outside walls: ${parts.join(", ")}.`
    : `It has no outside walls at all; it is enclosed by other rooms.`;
}
