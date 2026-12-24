import type { DesignTemplate } from "@/cad/types";
import { formatIssues } from "@/cad/issues";
import { analyze } from "./analyze";
import { generateFloorPlan } from "./generate";
import { FloorPlanSpec } from "./schema";

export const floorPlanTemplate: DesignTemplate = {
  type: "floor_plan",
  label: "Floor plan",
  promptGuide: `
### design_type "floor_plan" — apartments, houses, offices, any building floor plan

Spec (all lengths in millimetres; convert feet with 1 ft = 304.8 mm):
{
  "units": "mm",
  "display_units": "mm" | "m" | "ft",     // how dimensions are labelled; use "ft" if the user thinks in feet
  "plot": { "width": number, "depth": number, "entrance": "north"|"south"|"east"|"west" (optional) },
  "walls": { "exterior": 230, "interior": 115 },   // wall thicknesses, optional
  "floors": [{
    "name": "Ground Floor",
    "rooms":   [{ "id": "living", "name": "Living Room", "kind": <kind>, "x": number, "y": number, "w": number, "h": number }],
    "doors":   [{ "between": ["living", "kitchen"], "width": 900, "swing_into": "kitchen" (optional) },
                { "between": ["entry", "outside"], "width": 1000, "side": "south" (optional) }],
    "windows": [{ "room": "living", "side": "south", "width": 1800 }]
  }]
}
kind is one of: living, dining, kitchen, bedroom, bathroom, toilet, corridor, entry, stair, utility, storage, study, balcony, garage, other.

Geometry rules (the validator enforces these and tells you exactly what to fix):
- Coordinates: origin at the plot's south-west corner, x grows east, y grows north. "plot.width" is along x, "plot.depth" along y.
- Every room is an axis-aligned rectangle (x, y = its south-west corner). Room rectangles are the wall centre-line grid: neighbouring rooms share an edge exactly (e.g. living x 0..4500 and kitchen x 4500..7500). Never leave thin gaps between rooms that should share a wall, and never overlap rooms.
- Keep rooms inside the plot, at least half the exterior wall (115 mm by default) from every plot edge. Leave setbacks if the user mentions them.
- For L-shaped or irregular spaces, use several rectangles (e.g. a corridor plus rooms).
- A door between two rooms needs a shared edge at least (door width + exterior wall + 100 mm) long. It is placed near one end of that edge, clear of other doors' swings (centred when the edge is short), and opens into the room being entered rather than the corridor; set swing_into only to override that. An entrance is a door between a room and "outside" on an outside wall; it opens inwards.
- Windows go on a room's outside wall; that side needs (window width + exterior wall + 100 mm) of outside wall.
- Every room must be reachable through doors from the entrance. Corridors and living rooms usually connect everything.
- Multi-storey: one entry in "floors" per level, each with a room of kind "stair" in the same position on every floor (stairs need about 1000 × 3000 mm for a straight flight, or 2400 × 2600 mm for a dog-leg).

Good practice: bedrooms ≥ 9 m² (≥ 2.7 m wide), master bedroom 12-16 m², living ≥ 12 m², kitchen ≥ 5 m², bathroom ≥ 2.5 m² (1.5 × 1.7 m min), corridors ≥ 1000 mm wide, doors 900 (rooms), 750 (bathrooms), 1000 (entrance). Put windows on every habitable room. Group wet areas (kitchen, bathrooms) near each other. Keep bedrooms away from the entrance when you can; give the living room the best outside wall.`.trim(),

  build(raw, title) {
    const parsed = FloorPlanSpec.safeParse(raw);
    if (!parsed.success) return { ok: false, errors: formatIssues(parsed.error) };
    const spec = parsed.data;
    const analysis = analyze(spec);
    if (analysis.errors.length) return { ok: false, errors: analysis.errors };
    const drawing = generateFloorPlan(spec, analysis, title);
    const rooms = spec.floors.reduce((n, f) => n + f.rooms.length, 0);
    const area = spec.floors.reduce((s, f) => s + f.rooms.reduce((a, r) => a + r.w * r.h, 0), 0) / 1e6;
    const summary = `${spec.floors.length} floor${spec.floors.length > 1 ? "s" : ""}, ${rooms} rooms, about ${area.toFixed(0)} m² of rooms (centre-line), plot ${spec.plot.width} × ${spec.plot.depth} mm.`;
    return { ok: true, spec, drawing, warnings: analysis.warnings, summary };
  },
};
