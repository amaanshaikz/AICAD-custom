import { arcSweep, bounds, layerMap, polar, primitives, type Drawing, type Pt } from "./drawing";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Entity text height is CAD cap height; a font's em box is about 1.4× its cap height. */
export const EM_PER_CAP = 1.4;

const n = (v: number) => (Math.round(v * 100) / 100).toString();

/** SVG y runs down, CAD y runs up: flip every y. */
const P = (p: Pt) => `${n(p[0])} ${n(-p[1])}`;

const ringPath = (ring: Pt[]) => `M${ring.map(P).join("L")}Z`;

/**
 * Renders a Drawing as a standalone SVG string. Clickable regions carry
 * `data-region="<id>"` so the preview can turn clicks into chat references.
 */
export function renderSvg(drawing: Drawing): string {
  const b = bounds(drawing);
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  const pad = Math.max(w, h) * 0.04;
  const vb = [b.minX - pad, -b.maxY - pad, w + pad * 2, h + pad * 2];
  const layers = layerMap(drawing);
  const out: string[] = [];

  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(n).join(" ")}" ` +
      `width="100%" height="100%" preserveAspectRatio="xMidYMid meet" ` +
      `font-family="Helvetica, Arial, sans-serif">`,
    `<title>${esc(drawing.title)}</title>`,
    `<style>.rg{fill:transparent;cursor:pointer;transition:fill .12s}` +
      `.rg:hover{fill:rgba(37,99,235,.08)}.rg.sel{fill:rgba(37,99,235,.16);stroke:#2563eb;stroke-width:2px;vector-effect:non-scaling-stroke}</style>`,
    `<rect x="${n(vb[0])}" y="${n(vb[1])}" width="${n(vb[2])}" height="${n(vb[3])}" fill="#ffffff"/>`,
  );

  // Fills first so lines sit on top of them.
  const prims = primitives(drawing);
  for (const e of prims) {
    if (e.kind !== "fill") continue;
    out.push(`<path d="${e.rings.map(ringPath).join("")}" fill="${e.color}" fill-rule="evenodd"/>`);
  }

  for (const e of prims) {
    if (e.kind === "fill") continue;
    const layer = layers.get(e.layer);
    const stroke = layer?.stroke ?? "#111";
    const sw = layer?.weight ?? 1;
    const dash = layer?.dashed ? ` stroke-dasharray="6 4"` : "";
    const line = ` fill="none" stroke="${stroke}" stroke-width="${sw}" vector-effect="non-scaling-stroke" stroke-linecap="round"${dash}`;
    switch (e.kind) {
      case "line":
        out.push(`<path d="M${P(e.a)}L${P(e.b)}"${line}/>`);
        break;
      case "polyline":
        out.push(`<path d="M${e.pts.map(P).join("L")}${e.closed ? "Z" : ""}"${line}/>`);
        break;
      case "circle":
        out.push(`<circle cx="${n(e.c[0])}" cy="${n(-e.c[1])}" r="${n(e.r)}"${line}/>`);
        break;
      case "arc": {
        const sweep = arcSweep(e.start, e.end);
        if (sweep >= 360) {
          out.push(`<circle cx="${n(e.c[0])}" cy="${n(-e.c[1])}" r="${n(e.r)}"${line}/>`);
          break;
        }
        const s = polar(e.c, e.r, e.start);
        const t = polar(e.c, e.r, e.end);
        // CCW in CAD space is CCW on screen after the flip, which is sweep-flag 0 in SVG.
        out.push(
          `<path d="M${P(s)}A${n(e.r)} ${n(e.r)} 0 ${sweep > 180 ? 1 : 0} 0 ${P(t)}"${line}/>`,
        );
        break;
      }
      case "text": {
        const anchor = e.align === "center" ? "middle" : e.align === "right" ? "end" : "start";
        const baseline = e.valign === "middle" ? ` dominant-baseline="central"` : "";
        const rot = e.rotation ? ` transform="rotate(${n(-e.rotation)} ${n(e.at[0])} ${n(-e.at[1])})"` : "";
        out.push(
          `<text x="${n(e.at[0])}" y="${n(-e.at[1])}" font-size="${n(e.height)}" ` +
            `fill="${stroke}" text-anchor="${anchor}"${baseline}${rot}>${esc(e.value)}</text>`,
        );
        break;
      }
    }
  }

  for (const r of drawing.regions) {
    out.push(
      `<path class="rg" data-region="${esc(r.id)}" d="${ringPath(r.ring)}"><title>${esc(r.label)}</title></path>`,
    );
  }

  out.push(`</svg>`);
  return out.join("\n");
}
