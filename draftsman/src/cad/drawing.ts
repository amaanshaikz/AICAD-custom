/**
 * The neutral drawing model. Every design template produces a Drawing, and every output
 * (SVG preview, DXF, PDF) is rendered from it — so the preview always matches the export.
 *
 * Coordinates are CAD-style: x to the right, y up, in the drawing's units.
 */

export type Pt = [number, number];
export type Units = "mm" | "cm" | "m" | "in" | "ft";

export interface Layer {
  name: string;
  /** AutoCAD Color Index used in the DXF. */
  aci: number;
  /** Colour used in the preview and the PDF. */
  stroke: string;
  /** Preview line weight in screen pixels (PDF uses a proportional pen width). */
  weight: number;
  dashed?: boolean;
}

export type TextAlign = "left" | "center" | "right";

export type Entity =
  | { kind: "line"; layer: string; a: Pt; b: Pt }
  | { kind: "polyline"; layer: string; pts: Pt[]; closed: boolean }
  | { kind: "circle"; layer: string; c: Pt; r: number }
  /** Angles in degrees, drawn counter-clockwise from start to end. */
  | { kind: "arc"; layer: string; c: Pt; r: number; start: number; end: number }
  | {
      kind: "text";
      layer: string;
      at: Pt;
      /** Cap height in drawing units (as in CAD), not CSS font size. */
      height: number;
      value: string;
      align?: TextAlign;
      /** Vertical anchor; "middle" centres the text on `at`. */
      valign?: "baseline" | "middle";
      rotation?: number;
    }
  /**
   * Aligned dimension between a and b. The dimension line sits `offset` away from a→b,
   * measured along the left-hand normal of a→b (negative offsets go to the right).
   */
  | { kind: "dim"; layer: string; a: Pt; b: Pt; offset: number; text: string; textHeight: number }
  /**
   * Solid fill; rings use the even-odd rule, so inner rings become holes.
   * `previewOnly` fills (e.g. room tints) appear in the preview and PDF but not the DXF.
   */
  | { kind: "fill"; layer: string; rings: Pt[][]; color: string; previewOnly?: boolean };

/** A clickable area in the preview, e.g. a room the user can point at in chat. */
export interface Region {
  id: string;
  label: string;
  ring: Pt[];
}

export interface Drawing {
  title: string;
  units: Units;
  layers: Layer[];
  entities: Entity[];
  regions: Region[];
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Millimetres per drawing unit. */
export const MM_PER_UNIT: Record<Units, number> = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };

const DEG = Math.PI / 180;

export function polar(c: Pt, r: number, deg: number): Pt {
  return [c[0] + r * Math.cos(deg * DEG), c[1] + r * Math.sin(deg * DEG)];
}

/** Counter-clockwise sweep from start to end, in (0, 360]. */
export function arcSweep(start: number, end: number): number {
  const s = (((end - start) % 360) + 360) % 360;
  return s === 0 ? 360 : s;
}

/** Points along an arc, for outputs without a native arc primitive. */
export function tessellateArc(c: Pt, r: number, start: number, end: number, segments = 48): Pt[] {
  const sweep = arcSweep(start, end);
  const n = Math.max(4, Math.ceil((segments * sweep) / 360));
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) pts.push(polar(c, r, start + (sweep * i) / n));
  return pts;
}

type Primitive = Exclude<Entity, { kind: "dim" }>;

/**
 * Turns a dimension into plain lines and text (extension lines, dimension line,
 * architectural ticks, centred value). Used by every output so dimensions look the same
 * everywhere and open in any CAD program without dimension-style setup.
 */
export function expandDim(d: Extract<Entity, { kind: "dim" }>): Primitive[] {
  const [ax, ay] = d.a;
  const [bx, by] = d.b;
  const len = Math.hypot(bx - ax, by - ay);
  if (len === 0) return [];
  const ux = (bx - ax) / len;
  const uy = (by - ay) / len;
  const nx = -uy;
  const ny = ux;
  const sgn = d.offset >= 0 ? 1 : -1;
  const gap = d.textHeight * 0.4;
  const over = d.textHeight * 0.5;
  const tick = d.textHeight * 0.45;

  const pa: Pt = [ax + nx * d.offset, ay + ny * d.offset];
  const pb: Pt = [bx + nx * d.offset, by + ny * d.offset];
  const ext = (p: Pt, q: Pt): Pt[] => [
    [p[0] + nx * sgn * gap, p[1] + ny * sgn * gap],
    [q[0] + nx * sgn * over, q[1] + ny * sgn * over],
  ];
  const [ea1, ea2] = ext(d.a, pa);
  const [eb1, eb2] = ext(d.b, pb);
  // 45° tick through each end of the dimension line.
  const tx = (ux + nx) * Math.SQRT1_2 * tick;
  const ty = (uy + ny) * Math.SQRT1_2 * tick;

  // Keep the text readable: never upside down.
  let rot = Math.atan2(uy, ux) / DEG;
  if (rot > 90.001) rot -= 180;
  else if (rot <= -90) rot += 180;
  // Put the text on the side of the dimension line away from the measured object. If the
  // text's "up" points back toward the object, push the baseline further out so the
  // glyphs still clear the line.
  const awayX = nx * sgn;
  const awayY = ny * sgn;
  const upDot = -Math.sin(rot * DEG) * awayX + Math.cos(rot * DEG) * awayY;
  const lift = d.textHeight * (upDot > 0 ? 0.35 : 1.35);
  const mid: Pt = [(pa[0] + pb[0]) / 2 + awayX * lift, (pa[1] + pb[1]) / 2 + awayY * lift];

  return [
    { kind: "line", layer: d.layer, a: ea1, b: ea2 },
    { kind: "line", layer: d.layer, a: eb1, b: eb2 },
    { kind: "line", layer: d.layer, a: pa, b: pb },
    { kind: "line", layer: d.layer, a: [pa[0] - tx, pa[1] - ty], b: [pa[0] + tx, pa[1] + ty] },
    { kind: "line", layer: d.layer, a: [pb[0] - tx, pb[1] - ty], b: [pb[0] + tx, pb[1] + ty] },
    {
      kind: "text",
      layer: d.layer,
      at: mid,
      height: d.textHeight,
      value: d.text,
      align: "center",
      valign: "baseline",
      rotation: Math.abs(rot) < 1e-9 ? 0 : rot,
    },
  ];
}

/** All entities with dimensions expanded into primitives. */
export function primitives(drawing: Drawing): Primitive[] {
  return drawing.entities.flatMap((e) => (e.kind === "dim" ? expandDim(e) : [e]));
}

export function bounds(drawing: Drawing): Bounds {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const add = (x: number, y: number) => {
    if (x < b.minX) b.minX = x;
    if (y < b.minY) b.minY = y;
    if (x > b.maxX) b.maxX = x;
    if (y > b.maxY) b.maxY = y;
  };
  for (const e of primitives(drawing)) {
    switch (e.kind) {
      case "line":
        add(...e.a);
        add(...e.b);
        break;
      case "polyline":
        e.pts.forEach((p) => add(...p));
        break;
      case "circle":
        add(e.c[0] - e.r, e.c[1] - e.r);
        add(e.c[0] + e.r, e.c[1] + e.r);
        break;
      case "arc":
        tessellateArc(e.c, e.r, e.start, e.end, 16).forEach((p) => add(...p));
        break;
      case "text": {
        const w = e.value.length * e.height * 0.9; // average glyph width ≈ 0.9 × cap height
        const x0 = e.align === "center" ? e.at[0] - w / 2 : e.align === "right" ? e.at[0] - w : e.at[0];
        add(x0, e.at[1] - e.height);
        add(x0 + w, e.at[1] + e.height);
        break;
      }
      case "fill":
        e.rings.forEach((r) => r.forEach((p) => add(...p)));
        break;
    }
  }
  if (!Number.isFinite(b.minX)) return { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
  return b;
}

export function layerMap(drawing: Drawing): Map<string, Layer> {
  return new Map(drawing.layers.map((l) => [l.name, l]));
}
