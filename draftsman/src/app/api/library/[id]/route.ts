import { NextResponse, type NextRequest } from "next/server";
import { deleteLibraryItem } from "@/lib/data";
import { handle } from "@/lib/http";

export const DELETE = handle(async (_req: NextRequest, ctx: RouteContext<"/api/library/[id]">) => {
  await deleteLibraryItem((await ctx.params).id);
  return NextResponse.json({ ok: true });
});
