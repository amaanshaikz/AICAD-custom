import polygonClipping, { type MultiPolygon, type Polygon } from "polygon-clipping";
import type { Drawing, Entity, Layer, Pt, Region } from "@/cad/drawing";
import { fmtArea, fmtLen, fmtSize } from "@/cad/format";
import type { Analysis } from "./analyze";
import { mergeRuns, type Atom } from "./geometry";
import type { FloorPlanSpec, RoomKind } from "./schema";

export const LAYERS: Layer[] = [
  { name: "A-AREA", aci: 254, stroke: "#e7e5e4", weight: 0 },
  { name: "A-WALL", aci: 7, stroke: "#262626", weight: 1.1 },
  { name: "A-DOOR", aci: 5, stroke: "#1d4ed8", weight: 0.9 },
  { name: "A-GLAZ", aci: 4, stroke: "#0e7490", weight: 0.9 },
  { name: "A-STRS", aci: 8, stroke: "#57534e", weight: 0.8 },
  { name: "A-ANNO-TEXT", aci: 7, stroke: "#1c1917", weight: 1 },
  { name: "A-ANNO-DIMS", aci: 8, stroke: "#57534e", weight: 0.7 },
  { name: "A-SITE", aci: 3, stroke: "#15803d", weight: 0.9, dashed: true },
];

const TINT: Record<RoomKind, string> = {
  living: "#fbf3e4",
  dining: "#fbf3e4",
  kitchen: "#fcece4",
  bedroom: "#ecf1fb",
  bathroom: "#e5f4f2",
  toilet: "#e5f4f2",
  corridor: "#f4f3f0",
  entry: "#f4f3f0",
  stair: "#efece6",
  utility: "#f1efea",
  storage: "#f1efea",
  study: "#efecfa",
  balcony: "#ebf5e7",
  garage: "#f0f0ef",
  other: "#f4f4f3",
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const rectRing = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const rectPoly = (x0: number, y0: number, x1: number, y1: number): Polygon => [
  [...rectRing(x0, y0, x1, y1), [x0, y0]],
];
const deg = (v: [number, number]) => (Math.atan2(v[1], v[0]) * 180) / Math.PI;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const inside = (a: Box, b: Box) => a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1;
const hits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function generateFloorPlan(spec: FloorPlanSpec, analysis: Analysis, title: string): Drawing {
  const { width: W, depth: D } = spec.plot;
  const E = spec.walls.exterior;
  const I = spec.walls.interior;
  const u = spec.display_units;
  const th = clamp(Math.max(W, D) / 85, 110, 230); // base text cap height
  const gap = Math.max(6000, W * 0.35);
  const entities: Entity[] = [];
  const regions: Region[] = [];
  const multi = spec.floors.length > 1;

  analysis.floors.forEach(({ floor, atoms, openings }, fi) => {
    const ox = fi * (W + gap);
    const T = (p: Pt): Pt => [p[0] + ox, p[1]];
    const add = (e: Entity) => entities.push(e);

    // Plot boundary
    add({ kind: "polyline", layer: "A-SITE", pts: rectRing(0, 0, W, D).map(T), closed: true });

    // Room tints (preview and PDF only)
    for (const r of floor.rooms) {
      add({ kind: "fill", layer: "A-AREA", color: TINT[r.kind], previewOnly: true, rings: [rectRing(r.x, r.y, r.x + r.w, r.y + r.h).map(T)] });
    }

    // Walls: one rectangle per wall run, unioned, with openings cut out.
    type WallRun = Atom & { exterior: boolean };
    const runs = mergeRuns<WallRun>(
      atoms.map((a) => ({ ...a, exterior: !(a.low && a.high) })),
      (a, b) => a.exterior === b.exterior,
    );
    const wallPolys: Polygon[] = runs.map((r) => {
      const t = r.exterior ? E : I;
      return r.axis === "h"
        ? rectPoly(r.from - t / 2, r.at - t / 2, r.to + t / 2, r.at + t / 2)
        : rectPoly(r.at - t / 2, r.from - t / 2, r.at + t / 2, r.to + t / 2);
    });
    const holes: Polygon[] = openings.map((o) => {
      const t = o.thickness / 2 + 1;
      return o.axis === "h" ? rectPoly(o.from, o.at - t, o.to, o.at + t) : rectPoly(o.at - t, o.from, o.at + t, o.to);
    });
    if (wallPolys.length) {
      let walls: MultiPolygon = polygonClipping.union(wallPolys[0], ...wallPolys.slice(1));
      if (holes.length) walls = polygonClipping.difference(walls, ...holes);
      const rings = walls.flatMap((poly) => poly.map((ring) => ring.slice(0, -1).map((p) => T(p as Pt))));
      add({ kind: "fill", layer: "A-WALL", color: "#3f3f46", rings });
      for (const ring of rings) add({ kind: "polyline", layer: "A-WALL", pts: ring, closed: true });
    }

    // Doors and windows
    for (const o of openings) {
      const t = o.thickness;
      const w = o.to - o.from;
      if (o.kind === "door") {
        const sg = o.swingSide ?? 1;
        const hinge: Pt = o.axis === "h" ? [o.from, o.at + (sg * t) / 2] : [o.at + (sg * t) / 2, o.from];
        const closed: Pt = o.axis === "h" ? [o.to, hinge[1]] : [hinge[0], o.to];
        const leaf: Pt = o.axis === "h" ? [o.from, o.at + sg * (t / 2 + w)] : [o.at + sg * (t / 2 + w), o.from];
        const a = deg([closed[0] - hinge[0], closed[1] - hinge[1]]);
        const b = deg([leaf[0] - hinge[0], leaf[1] - hinge[1]]);
        const ccw = (((b - a) % 360) + 360) % 360 === 90;
        add({ kind: "line", layer: "A-DOOR", a: T(hinge), b: T(leaf) });
        add({ kind: "arc", layer: "A-DOOR", c: T(hinge), r: w, start: ccw ? a : b, end: ccw ? b : a });
      } else {
        for (const off of [-t / 2, 0, t / 2]) {
          const a: Pt = o.axis === "h" ? [o.from, o.at + off] : [o.at + off, o.from];
          const b: Pt = o.axis === "h" ? [o.to, o.at + off] : [o.at + off, o.to];
          add({ kind: "line", layer: "A-GLAZ", a: T(a), b: T(b) });
        }
      }
    }

    // Stairs: treads across the long direction and a direction arrow
    const last = fi === spec.floors.length - 1;
    for (const r of floor.rooms.filter((r) => r.kind === "stair")) {
      const along = r.w >= r.h ? "x" : "y";
      const L = along === "x" ? r.w : r.h;
      for (let s = 280; s < L - 100; s += 280) {
        const a: Pt = along === "x" ? [r.x + s, r.y] : [r.x, r.y + s];
        const b: Pt = along === "x" ? [r.x + s, r.y + r.h] : [r.x + r.w, r.y + s];
        add({ kind: "line", layer: "A-STRS", a: T(a), b: T(b) });
      }
      const c = along === "x" ? r.y + r.h / 2 : r.x + r.w / 2;
      const p0: Pt = along === "x" ? [r.x + 150, c] : [c, r.y + 150];
      const p1: Pt = along === "x" ? [r.x + r.w - 150, c] : [c, r.y + r.h - 150];
      const ah = Math.min(250, L / 8);
      const back: Pt[] =
        along === "x"
          ? [[p1[0] - ah, p1[1] + ah * 0.6], [p1[0] - ah, p1[1] - ah * 0.6]]
          : [[p1[0] - ah * 0.6, p1[1] - ah], [p1[0] + ah * 0.6, p1[1] - ah]];
      add({ kind: "line", layer: "A-STRS", a: T(p0), b: T(p1) });
      add({ kind: "polyline", layer: "A-STRS", pts: [back[0], p1, back[1]].map(T), closed: false });
      const label = fi === 0 ? "UP" : last ? "DN" : "UP / DN";
      add({ kind: "text", layer: "A-ANNO-TEXT", at: T(p0), height: th * 0.7, value: label, align: "left", valign: "middle" });
    }

    // Room labels, placed clear of door swings where the room allows it
    const swings: Box[] = openings
      .filter((o) => o.kind === "door")
      .map((o) => {
        const sg = o.swingSide ?? 1;
        const reach = o.at + sg * (o.thickness / 2 + (o.to - o.from));
        const across: [number, number] = [Math.min(o.at, reach), Math.max(o.at, reach)];
        return o.axis === "h"
          ? { x0: o.from, x1: o.to, y0: across[0], y1: across[1] }
          : { x0: across[0], x1: across[1], y0: o.from, y1: o.to };
      });
    for (const r of floor.rooms) {
      const name = r.name.toUpperCase();
      const area = fmtArea(r.w * r.h, u);
      const size = fmtSize(r.w, r.h, u);
      const fit = (h: number) => ({ w: Math.max(name.length, size.length * 0.6) * 0.92 * h, h: h * 3.6 });
      let h = Math.min(th, (r.w * 0.88) / (Math.max(name.length, 5) * 0.92), r.h / 5);
      const pad = I / 2 + 40;
      const inner: Box = { x0: r.x + pad, x1: r.x + r.w - pad, y0: r.y + pad, y1: r.y + r.h - pad };
      const centre: Pt = [r.x + r.w / 2, r.y + r.h / 2 + (r.kind === "stair" ? r.h / 4 : 0)];
      const tries: Pt[] = [];
      for (const fy of [0, 0.22, -0.22, 0.32, -0.32]) for (const fx of [0, -0.22, 0.22, -0.3, 0.3]) tries.push([centre[0] + fx * r.w, centre[1] + fy * r.h]);
      const place = (h: number) =>
        tries.find(([cx, cy]) => {
          const { w, h: bh } = fit(h);
          const box = { x0: cx - w / 2, x1: cx + w / 2, y0: cy - bh * 0.6, y1: cy + bh * 0.4 };
          return inside(box, inner) && !swings.some((s) => hits(box, s));
        });
      let at = place(h);
      if (!at) at = place((h *= 0.75));
      const [cx, cy] = at ?? centre;
      add({ kind: "text", layer: "A-ANNO-TEXT", at: T([cx, cy + h * 0.6]), height: h, value: name, align: "center", valign: "middle" });
      add({ kind: "text", layer: "A-ANNO-TEXT", at: T([cx, cy - h * 0.6]), height: h * 0.68, value: area, align: "center", valign: "middle" });
      add({ kind: "text", layer: "A-ANNO-DIMS", at: T([cx, cy - h * 1.55]), height: h * 0.58, value: size, align: "center", valign: "middle" });
      regions.push({
        id: `${fi}:${r.id}`,
        label: multi ? `${r.name} · ${floor.name}` : r.name,
        ring: rectRing(r.x, r.y, r.x + r.w, r.y + r.h).map(T),
      });
    }

    // Dimensions: room grid along the bottom and left, overall outside them
    const minX = Math.min(...floor.rooms.map((r) => r.x));
    const maxX = Math.max(...floor.rooms.map((r) => r.x + r.w));
    const minY = Math.min(...floor.rooms.map((r) => r.y));
    const maxY = Math.max(...floor.rooms.map((r) => r.y + r.h));
    const dimH = th * 0.75;
    const step = th * 3.2;
    const uniq = (vals: number[]) =>
      [...vals].sort((a, b) => a - b).filter((v, i, arr) => i === 0 || v - arr[i - 1] > 20);
    const xs = uniq(floor.rooms.flatMap((r) => [r.x, r.x + r.w]));
    const ys = uniq(floor.rooms.flatMap((r) => [r.y, r.y + r.h]));
    const bY = minY - E / 2;
    const lX = minX - E / 2;
    const dim = (a: Pt, b: Pt, offset: number) =>
      add({ kind: "dim", layer: "A-ANNO-DIMS", a: T(a), b: T(b), offset, text: fmtLen(Math.hypot(b[0] - a[0], b[1] - a[1]), u), textHeight: dimH });
    for (let i = 0; i < xs.length - 1; i++) dim([xs[i], bY], [xs[i + 1], bY], -step);
    for (let i = 0; i < ys.length - 1; i++) dim([lX, ys[i]], [lX, ys[i + 1]], step);
    if (xs.length > 2) dim([minX, bY], [maxX, bY], -step * 2);
    if (ys.length > 2) dim([lX, minY], [lX, maxY], step * 2);

    // Floor title
    const titleY = Math.min(0, bY - step * 2) - th * 4;
    const label = /plan/i.test(floor.name) ? floor.name : `${floor.name} plan`;
    add({ kind: "text", layer: "A-ANNO-TEXT", at: T([W / 2, titleY]), height: th * 1.5, value: label.toUpperCase(), align: "center", valign: "middle" });
    if (fi === 0) {
      add({ kind: "text", layer: "A-ANNO-DIMS", at: T([W / 2, titleY - th * 2]), height: th * 0.8, value: `${title} · plot ${fmtSize(W, D, u)}${u === "ft" ? "" : ` ${u}`}`, align: "center", valign: "middle" });
      // North arrow (north is +y)
      const r = th * 2.2;
      const c: Pt = [W + th * 5, D - th * 4];
      add({ kind: "circle", layer: "A-ANNO-TEXT", c: T(c), r });
      add({
        kind: "polyline",
        layer: "A-ANNO-TEXT",
        closed: true,
        pts: ([[c[0], c[1] + r * 0.85], [c[0] - r * 0.45, c[1] - r * 0.7], [c[0], c[1] - r * 0.35], [c[0] + r * 0.45, c[1] - r * 0.7]] as Pt[]).map(T),
      });
      add({ kind: "text", layer: "A-ANNO-TEXT", at: T([c[0], c[1] + r * 1.45]), height: th * 1.1, value: "N", align: "center", valign: "middle" });
    }
  });

  return { title, units: "mm", layers: LAYERS, entities, regions };
}
