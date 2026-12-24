import { describe, expect, it } from "vitest";
import DxfParser from "dxf-parser";
import { buildDesign, exportDesign } from "./registry";
import { SAMPLE_2BHK, SAMPLE_PLATE } from "./samples";
import { analyze, swingsClash, type Opening } from "./templates/floor-plan/analyze";
import { FloorPlanSpec } from "./templates/floor-plan/schema";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("floor plan", () => {
  it("builds the sample 2BHK without errors or warnings", () => {
    const r = buildDesign("floor_plan", SAMPLE_2BHK, "2BHK");
    if (!r.ok) throw new Error(r.errors.join("\n"));
    expect(r.warnings).toEqual([]);
    expect(r.drawing.regions).toHaveLength(10);
    expect(r.svg).toContain('data-region="0:living"');
  });

  it("exports a DXF that parses back with layers and millimetre units", () => {
    const { dxf, pdf } = exportDesign("floor_plan", SAMPLE_2BHK, "2BHK", 1);
    const parsed = new DxfParser().parseSync(dxf)!;
    expect(parsed.header.$INSUNITS).toBe(4);
    expect(Object.keys(parsed.tables.layer.layers)).toEqual(expect.arrayContaining(["A-WALL", "A-DOOR", "A-GLAZ", "A-ANNO-DIMS"]));
    const types = new Set(parsed.entities.map((e) => e.type));
    expect(types).toEqual(new Set(["LINE", "LWPOLYLINE", "ARC", "TEXT", "CIRCLE", "HATCH"].filter((t) => types.has(t))));
    expect(parsed.entities.filter((e) => e.type === "ARC")).toHaveLength(11); // one swing per door
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("reports overlapping rooms", () => {
    const spec = clone(SAMPLE_2BHK);
    spec.floors[0].rooms[1].x = 4500;
    const r = buildDesign("floor_plan", spec, "x");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/overlap/);
  });

  it("reports rooms that can't be reached", () => {
    const spec = clone(SAMPLE_2BHK);
    spec.floors[0].doors = spec.floors[0].doors.filter((d) => !d.between.includes("bath1"));
    const r = buildDesign("floor_plan", spec, "x");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/can't be reached.*bath1/);
  });

  it("reports a door between rooms that don't touch", () => {
    const spec = clone(SAMPLE_2BHK);
    spec.floors[0].doors.push({ between: ["kitchen", "bed2"], width: 900 });
    const r = buildDesign("floor_plan", spec, "x");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/don't share a wall/);
  });

  it("reports schema problems with a path", () => {
    const r = buildDesign("floor_plan", { plot: { width: 100 } }, "x");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.startsWith("spec.plot.depth"))).toBe(true);
  });
});

/** Two bedrooms facing each other across a corridor, plus a living room and kitchen. */
function corridorPlan(opts: { bedWidth?: number; swingIntoCorridor?: boolean } = {}) {
  const bw = opts.bedWidth ?? 4000;
  const into = opts.swingIntoCorridor ? { swing_into: "corr" } : {};
  return FloorPlanSpec.parse({
    units: "mm",
    plot: { width: 9230, depth: 9230, entrance: "east" },
    floors: [
      {
        name: "Ground",
        rooms: [
          { id: "bedA", name: "Bed A", kind: "bedroom", x: 115, y: 5415, w: bw, h: 3700 },
          { id: "corr", name: "Corridor", kind: "corridor", x: 115, y: 3915, w: 9000, h: 1500 },
          { id: "bedB", name: "Bed B", kind: "bedroom", x: 115, y: 115, w: bw, h: 3800 },
          { id: "liv", name: "Living", kind: "living", x: 4115, y: 5415, w: 5000, h: 3700 },
          { id: "kit", name: "Kitchen", kind: "kitchen", x: 4115, y: 115, w: 5000, h: 3800 },
        ],
        doors: [
          { between: ["corr", "bedA"], ...into },
          { between: ["corr", "bedB"], ...into },
          { between: ["corr", "liv"] },
          { between: ["corr", "kit"] },
          { between: ["corr", "outside"], width: 1000 },
        ],
        windows: [
          { room: "bedA", side: "north", width: bw < 2000 ? 900 : 1200 },
          { room: "bedB", side: "south", width: bw < 2000 ? 900 : 1200 },
          { room: "liv", side: "north" },
          { room: "kit", side: "south" },
        ],
      },
    ],
  });
}

const doorsOf = (spec: ReturnType<typeof corridorPlan>) => {
  const a = analyze(spec);
  const doors = a.floors[0]?.openings.filter((o) => o.kind === "door") ?? [];
  const clashes = doors.flatMap((d, i) => doors.slice(i + 1).filter((e) => swingsClash(d, e)));
  return { a, doors, clashes, door: (label: string) => doors.find((d) => d.label.includes(label)) as Opening };
};

describe("door swings", () => {
  it("open into the room being entered, not the corridor", () => {
    const { a, door } = doorsOf(corridorPlan());
    expect(a.errors).toEqual([]);
    expect(door("corr ↔ bedA").swingSide).toBe(1); // bed A is north of its door wall
    expect(door("corr ↔ bedB").swingSide).toBe(-1); // bed B is south
    expect(door("corr ↔ outside").swingSide).toBe(-1); // entrance opens inwards (west)
  });

  it("are placed so they don't sweep over each other", () => {
    const { a, clashes } = doorsOf(corridorPlan({ swingIntoCorridor: true }));
    expect(a.errors).toEqual([]);
    expect(clashes).toEqual([]);
    expect(a.warnings.join(" ")).not.toMatch(/swings into the path/);
  });

  it("warn when two swings can't be kept apart", () => {
    const { a } = doorsOf(corridorPlan({ bedWidth: 1400, swingIntoCorridor: true }));
    expect(a.errors).toEqual([]);
    expect(a.warnings.join(" ")).toMatch(/swings into the path of/);
  });
});

describe("generic 2d", () => {
  it("builds and exports the sample plate", () => {
    const r = buildDesign("generic_2d", SAMPLE_PLATE, "Plate");
    if (!r.ok) throw new Error(r.errors.join("\n"));
    const { dxf } = exportDesign("generic_2d", SAMPLE_PLATE, "Plate", 1);
    const parsed = new DxfParser().parseSync(dxf)!;
    expect(parsed.entities.filter((e) => e.type === "CIRCLE")).toHaveLength(5);
  });
});
