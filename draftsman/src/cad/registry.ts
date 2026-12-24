import { exportDxf } from "./export-dxf";
import { exportPdf } from "./export-pdf";
import { renderSvg } from "./render-svg";
import { floorPlanTemplate } from "./templates/floor-plan";
import { generic2DTemplate } from "./templates/generic-2d";
import type { BuildResult, DesignTemplate } from "./types";

export const TEMPLATES: DesignTemplate[] = [floorPlanTemplate, generic2DTemplate];
export const DESIGN_TYPES = TEMPLATES.map((t) => t.type) as [string, ...string[]];

export function getTemplate(type: string): DesignTemplate | undefined {
  return TEMPLATES.find((t) => t.type === type);
}

export function typeLabel(type: string): string {
  return getTemplate(type)?.label ?? type;
}

export type BuiltDesign = Extract<BuildResult, { ok: true }> & { svg: string };

/** Validates a spec and renders its preview. */
export function buildDesign(type: string, spec: unknown, title: string): BuiltDesign | { ok: false; errors: string[] } {
  const template = getTemplate(type);
  if (!template) return { ok: false, errors: [`Unknown design_type "${type}". Use one of: ${DESIGN_TYPES.join(", ")}.`] };
  let result: BuildResult;
  try {
    result = template.build(spec, title);
  } catch (err) {
    return { ok: false, errors: [`The drawing engine could not process this spec: ${(err as Error).message}`] };
  }
  if (!result.ok) return result;
  return { ...result, svg: renderSvg(result.drawing) };
}

/** Produces the CAD deliverables for an approved design. */
export function exportDesign(type: string, spec: unknown, title: string, version: number) {
  const built = buildDesign(type, spec, title);
  if (!built.ok) throw new Error(`Approved spec no longer builds: ${built.errors.join("; ")}`);
  return {
    svg: built.svg,
    dxf: exportDxf(built.drawing),
    pdf: exportPdf(built.drawing, { title, subtitle: typeLabel(type), version, date: new Date() }),
  };
}
