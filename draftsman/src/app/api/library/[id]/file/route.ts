import type { NextRequest } from "next/server";
import { getLibraryFile, HttpError } from "@/lib/data";
import { handle } from "@/lib/http";

const TYPES = {
  dxf: "application/dxf",
  pdf: "application/pdf",
  svg: "image/svg+xml",
  json: "application/json",
} as const;

/** Downloads an approved design: ?format=dxf|pdf|svg|json */
export const GET = handle(async (req: NextRequest, ctx: RouteContext<"/api/library/[id]/file">) => {
  const item = await getLibraryFile((await ctx.params).id);
  if (!item) throw new HttpError(404, "Not found");
  const format = (req.nextUrl.searchParams.get("format") ?? "dxf") as keyof typeof TYPES;
  if (!(format in TYPES)) throw new HttpError(400, "format must be dxf, pdf, svg or json");
  const body =
    format === "dxf" ? item.dxf : format === "pdf" ? new Uint8Array(item.pdf) : format === "svg" ? item.svg : JSON.stringify(item.spec, null, 2);
  const name = `${item.title.replace(/[×*]/g, "x").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "design"}-v${item.version}.${format}`;
  return new Response(body, {
    headers: {
      "Content-Type": TYPES[format],
      "Content-Disposition": `${req.nextUrl.searchParams.has("inline") ? "inline" : "attachment"}; filename="${name}"`,
    },
  });
});
