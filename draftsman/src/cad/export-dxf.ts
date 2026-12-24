import {
  DxfWriter,
  HatchBoundaryPaths,
  HatchPolylineBoundary,
  HatchPredefinedPatterns,
  LWPolylineFlags,
  TextHorizontalAlignment,
  TextVerticalAlignment,
  Units as DxfUnits,
  pattern,
  point2d,
  point3d,
  vertex,
} from "@tarikjabiri/dxf";
import { primitives, type Drawing, type Units } from "./drawing";

const UNITS: Record<Units, DxfUnits> = {
  mm: DxfUnits.Millimeters,
  cm: DxfUnits.Centimeters,
  m: DxfUnits.Meters,
  in: DxfUnits.Inches,
  ft: DxfUnits.Feet,
};

/** Dash length of the DASHED linetype, in millimetres of model space. */
const DASH_MM: Record<Units, number> = { mm: 1, cm: 0.1, m: 0.001, in: 1 / 25.4, ft: 1 / 304.8 };

/** DXF text is ASCII-safe only with AutoCAD's \U+XXXX escapes for other characters. */
const dxfText = (s: string) =>
  s.replace(/[^\x20-\x7e]/g, (ch) => `\\U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`);

/**
 * Writes the drawing as an AutoCAD-compatible DXF (opens directly in AutoCAD, BricsCAD,
 * LibreCAD, DraftSight...). Layers, units and colours are preserved; dimensions are
 * written as plain lines and text so they look identical in every program.
 */
export function exportDxf(drawing: Drawing): string {
  const dxf = new DxfWriter();
  dxf.setUnits(UNITS[drawing.units]);
  const metric = drawing.units === "mm" || drawing.units === "cm" || drawing.units === "m";
  dxf.setVariable("$MEASUREMENT", { 70: metric ? 1 : 0 });

  const k = DASH_MM[drawing.units];
  dxf.addLType("DASHED", "Dashed __ __ __", [600 * k, -300 * k]);

  for (const l of drawing.layers) {
    dxf.addLayer(l.name, l.aci, l.dashed ? "DASHED" : "Continuous");
  }

  for (const e of primitives(drawing)) {
    const opts = { layerName: e.layer };
    switch (e.kind) {
      case "line":
        dxf.addLine(point3d(e.a[0], e.a[1]), point3d(e.b[0], e.b[1]), opts);
        break;
      case "polyline":
        dxf.addLWPolyline(
          e.pts.map((p) => ({ point: point2d(p[0], p[1]) })),
          { ...opts, flags: e.closed ? LWPolylineFlags.Closed : LWPolylineFlags.None },
        );
        break;
      case "circle":
        dxf.addCircle(point3d(e.c[0], e.c[1]), e.r, opts);
        break;
      case "arc":
        dxf.addArc(point3d(e.c[0], e.c[1]), e.r, e.start, e.end, opts);
        break;
      case "text": {
        const at = point3d(e.at[0], e.at[1]);
        const horizontalAlignment =
          e.align === "center"
            ? TextHorizontalAlignment.Center
            : e.align === "right"
              ? TextHorizontalAlignment.Right
              : TextHorizontalAlignment.Left;
        const verticalAlignment =
          e.valign === "middle" ? TextVerticalAlignment.Middle : TextVerticalAlignment.BaseLine;
        const aligned =
          horizontalAlignment !== TextHorizontalAlignment.Left ||
          verticalAlignment !== TextVerticalAlignment.BaseLine;
        dxf.addText(at, e.height, dxfText(e.value), {
          ...opts,
          rotation: e.rotation ?? 0,
          horizontalAlignment,
          verticalAlignment,
          // DXF uses the second alignment point for anything other than left/baseline.
          ...(aligned ? { secondAlignmentPoint: at } : {}),
        });
        break;
      }
      case "fill": {
        if (e.previewOnly) break;
        const paths = new HatchBoundaryPaths();
        for (const ring of e.rings) {
          paths.addPolylineBoundary(new HatchPolylineBoundary(ring.map((p) => vertex(p[0], p[1]))));
        }
        dxf.addHatch(paths, pattern({ name: HatchPredefinedPatterns.SOLID }), opts);
        break;
      }
    }
  }

  return dxf.stringify();
}
