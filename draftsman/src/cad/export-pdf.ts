import { jsPDF } from "jspdf";
import { EM_PER_CAP } from "./render-svg";
import { bounds, layerMap, MM_PER_UNIT, primitives, tessellateArc, type Drawing, type Pt } from "./drawing";

/** Standard drawing scales (1:N) tried from largest to smallest. */
const SCALES = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 200, 250, 500, 1000, 1250, 2000, 2500, 5000, 10000];
const PT_PER_MM = 72 / 25.4;

export interface PdfMeta {
  title: string;
  subtitle: string;
  version: number;
  date: Date;
}

/**
 * A3 landscape sheet with the drawing at the largest standard scale that fits, and a
 * title block along the bottom.
 */
export function exportPdf(drawing: Drawing, meta: PdfMeta): Buffer {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a3" });
  const W = 420;
  const H = 297;
  const margin = 10;
  const blockH = 20;

  // Sheet border and title block.
  doc.setDrawColor(20).setLineWidth(0.5);
  doc.rect(margin, margin, W - 2 * margin, H - 2 * margin);
  const by = H - margin - blockH;
  doc.setLineWidth(0.3).line(margin, by, W - margin, by);

  // Drawing area.
  const area = { x: margin + 8, y: margin + 8, w: W - 2 * margin - 16, h: by - margin - 16 };
  const b = bounds(drawing);
  const mmPerUnit = MM_PER_UNIT[drawing.units];
  const modelW = (b.maxX - b.minX) * mmPerUnit;
  const modelH = (b.maxY - b.minY) * mmPerUnit;
  const scale =
    SCALES.find((s) => modelW / s <= area.w && modelH / s <= area.h) ??
    Math.ceil(Math.max(modelW / area.w, modelH / area.h));
  const k = mmPerUnit / scale; // paper mm per drawing unit
  const ox = area.x + (area.w - modelW / scale) / 2;
  const oy = area.y + (area.h - modelH / scale) / 2;
  const X = (p: Pt) => ox + (p[0] - b.minX) * k;
  const Y = (p: Pt) => oy + (b.maxY - p[1]) * k;

  const layers = layerMap(drawing);
  const prims = primitives(drawing);

  for (const e of prims) {
    if (e.kind !== "fill") continue;
    doc.setFillColor(e.color);
    for (const ring of e.rings) {
      ring.forEach((p, i) => (i === 0 ? doc.moveTo(X(p), Y(p)) : doc.lineTo(X(p), Y(p))));
      doc.close();
    }
    doc.fillEvenOdd();
  }

  for (const e of prims) {
    if (e.kind === "fill") continue;
    const layer = layers.get(e.layer);
    doc.setDrawColor(layer?.stroke ?? "#111111");
    doc.setLineWidth(Math.max(0.1, (layer?.weight ?? 1) * 0.18));
    doc.setLineDashPattern(layer?.dashed ? [2, 1.2] : [], 0);
    switch (e.kind) {
      case "line":
        doc.line(X(e.a), Y(e.a), X(e.b), Y(e.b));
        break;
      case "polyline":
      case "arc": {
        const pts = e.kind === "arc" ? tessellateArc(e.c, e.r, e.start, e.end) : e.pts;
        pts.forEach((p, i) => (i === 0 ? doc.moveTo(X(p), Y(p)) : doc.lineTo(X(p), Y(p))));
        if (e.kind === "polyline" && e.closed) doc.close();
        doc.stroke();
        break;
      }
      case "circle":
        doc.circle(X(e.c), Y(e.c), e.r * k, "S");
        break;
      case "text": {
        const size = e.height * k * PT_PER_MM * EM_PER_CAP; // cap height -> font size
        if (size < 2) break; // unreadably small at this scale
        doc.setTextColor(layer?.stroke ?? "#111111").setFont("helvetica", "normal").setFontSize(size);
        doc.text(e.value, X(e.at), Y(e.at), {
          align: e.align ?? "left",
          baseline: e.valign === "middle" ? "middle" : "alphabetic",
          angle: e.rotation ?? 0,
        });
        break;
      }
    }
  }
  doc.setLineDashPattern([], 0);

  // Title block text.
  doc.setTextColor(20);
  doc.setFont("helvetica", "bold").setFontSize(14).text(meta.title, margin + 5, by + 9);
  doc.setFont("helvetica", "normal").setFontSize(9).text(meta.subtitle, margin + 5, by + 15);
  const cells: [string, string][] = [
    ["SCALE", `1:${scale} @ A3`],
    ["UNITS", drawing.units],
    ["VERSION", `v${meta.version}`],
    ["DATE", meta.date.toISOString().slice(0, 10)],
  ];
  let cx = W - margin - cells.length * 38;
  for (const [label, value] of cells) {
    doc.setDrawColor(20).setLineWidth(0.3).line(cx, by, cx, H - margin);
    doc.setFontSize(7).setTextColor(110).text(label, cx + 3, by + 6);
    doc.setFontSize(11).setTextColor(20).text(value, cx + 3, by + 14);
    cx += 38;
  }

  return Buffer.from(doc.output("arraybuffer"));
}
