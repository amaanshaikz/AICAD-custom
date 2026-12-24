import { z } from "zod";
import type { Drawing, Entity, Layer, Pt } from "@/cad/drawing";
import { fmtNumber } from "@/cad/format";
import { formatIssues } from "@/cad/issues";
import type { DesignTemplate } from "@/cad/types";

const num = z.number().finite();
const pt = z.tuple([num, num]);
const layerName = z.string().regex(/^[A-Za-z0-9_\- ]{1,40}$/, "layer names use letters, numbers, space, _ or -");
const base = { layer: layerName.optional() };

const EntitySpec = z.discriminatedUnion("type", [
  z.object({ type: z.literal("line"), from: pt, to: pt, ...base }),
  z.object({ type: z.literal("polyline"), points: z.array(pt).min(2).max(2000), closed: z.boolean().default(false), ...base }),
  z.object({ type: z.literal("rect"), x: num, y: num, w: num.positive(), h: num.positive(), ...base }),
  z.object({ type: z.literal("circle"), center: pt, radius: num.positive(), ...base }),
  z.object({ type: z.literal("arc"), center: pt, radius: num.positive(), start_angle: num, end_angle: num, ...base }),
  z.object({ type: z.literal("text"), at: pt, height: num.positive(), value: z.string().min(1).max(200), align: z.enum(["left", "center", "right"]).default("left"), rotation: num.default(0), ...base }),
  z.object({ type: z.literal("dimension"), from: pt, to: pt, offset: num, text: z.string().max(40).optional(), ...base }),
]);

const Generic2DSpec = z.object({
  units: z.enum(["mm", "cm", "m", "in", "ft"]),
  layers: z
    .array(z.object({ name: layerName, color: z.number().int().min(1).max(255).default(7) }))
    .max(64)
    .default([]),
  entities: z.array(EntitySpec).min(1).max(3000),
});

/** Preview colours for common AutoCAD Color Index values. */
const ACI_HEX: Record<number, string> = {
  1: "#dc2626", 2: "#ca8a04", 3: "#16a34a", 4: "#0891b2", 5: "#2563eb", 6: "#c026d3", 7: "#1c1917", 8: "#57534e", 9: "#a8a29e",
};

export const generic2DTemplate: DesignTemplate = {
  type: "generic_2d",
  label: "2D drawing",
  promptGuide: `
### design_type "generic_2d" — anything else: mechanical parts, brackets, plates, furniture, signage, site sketches, details

You place the geometry yourself, so compute coordinates carefully (y grows upward, angles in degrees counter-clockwise from +x).
{
  "units": "mm" | "cm" | "m" | "in" | "ft",
  "layers": [{ "name": "OUTLINE", "color": 7 }, { "name": "CENTER", "color": 1 }, { "name": "DIMS", "color": 8 }],  // AutoCAD colour index
  "entities": [
    { "type": "rect", "x": 0, "y": 0, "w": 120, "h": 80, "layer": "OUTLINE" },
    { "type": "line", "from": [0, 0], "to": [10, 0], "layer": "OUTLINE" },
    { "type": "polyline", "points": [[0,0],[10,0],[10,5]], "closed": false },
    { "type": "circle", "center": [20, 20], "radius": 4 },
    { "type": "arc", "center": [0, 0], "radius": 10, "start_angle": 0, "end_angle": 90 },
    { "type": "text", "at": [0, -10], "height": 3.5, "value": "PLATE 120x80 - 6 THK", "align": "left" },
    { "type": "dimension", "from": [0, 0], "to": [120, 0], "offset": -12 }   // offset < 0 puts it below a left-to-right dimension
  ]
}
Rules: draw the real outline first, then holes, centre lines, dimensions and notes. Dimension every feature a maker needs (overall sizes, hole positions and diameters). Text height ~2.5-5 mm for parts drawn in mm; scale text to the object's size otherwise. Layers that you reference but don't declare are created automatically.`.trim(),

  build(raw, title) {
    const parsed = Generic2DSpec.safeParse(raw);
    if (!parsed.success) return { ok: false, errors: formatIssues(parsed.error) };
    const spec = parsed.data;
    const layers = new Map<string, Layer>();
    const ensure = (name = "0", aci = 7) => {
      if (!layers.has(name)) layers.set(name, { name, aci, stroke: ACI_HEX[aci] ?? "#1c1917", weight: name.toUpperCase().includes("DIM") ? 0.7 : 1 });
      return name;
    };
    spec.layers.forEach((l) => ensure(l.name, l.color));

    let size = 0;
    const entities: Entity[] = [];
    for (const e of spec.entities) {
      const layer = ensure(e.layer);
      switch (e.type) {
        case "line":
          entities.push({ kind: "line", layer, a: e.from, b: e.to });
          break;
        case "polyline":
          entities.push({ kind: "polyline", layer, pts: e.points as Pt[], closed: e.closed });
          break;
        case "rect":
          entities.push({ kind: "polyline", layer, closed: true, pts: [[e.x, e.y], [e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [e.x, e.y + e.h]] });
          size = Math.max(size, e.w, e.h);
          break;
        case "circle":
          entities.push({ kind: "circle", layer, c: e.center, r: e.radius });
          size = Math.max(size, e.radius * 2);
          break;
        case "arc":
          entities.push({ kind: "arc", layer, c: e.center, r: e.radius, start: e.start_angle, end: e.end_angle });
          break;
        case "text":
          entities.push({ kind: "text", layer, at: e.at, height: e.height, value: e.value, align: e.align, rotation: e.rotation });
          break;
        case "dimension":
          break; // after the loop, once the drawing size is known
      }
    }
    const pts = spec.entities.flatMap((e) =>
      "from" in e ? [e.from, e.to] : "points" in e ? e.points : "center" in e ? [e.center] : "at" in e ? [e.at] : [[e.x, e.y]],
    );
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    size = Math.max(size, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1);
    const dimH = size / 45;
    for (const e of spec.entities) {
      if (e.type !== "dimension") continue;
      const len = Math.hypot(e.to[0] - e.from[0], e.to[1] - e.from[1]);
      if (len === 0) return { ok: false, errors: ["A dimension has identical from and to points."] };
      entities.push({ kind: "dim", layer: ensure(e.layer ?? "DIMS", 8), a: e.from, b: e.to, offset: e.offset, text: e.text ?? fmtNumber(len), textHeight: dimH });
    }

    const drawing: Drawing = { title, units: spec.units, layers: [...layers.values()], entities, regions: [] };
    return {
      ok: true,
      spec,
      drawing,
      warnings: [],
      summary: `${entities.length} entities on ${layers.size} layer${layers.size > 1 ? "s" : ""}, about ${fmtNumber(size)} ${spec.units} across.`,
    };
  },
};
