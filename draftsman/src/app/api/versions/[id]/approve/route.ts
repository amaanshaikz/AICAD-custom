import { NextResponse, type NextRequest } from "next/server";
import { approveVersion, HttpError, isUuid } from "@/lib/data";
import { handle } from "@/lib/http";

export const POST = handle(async (_req: NextRequest, ctx: RouteContext<"/api/versions/[id]/approve">) => {
  const { id } = await ctx.params;
  if (!isUuid(id)) throw new HttpError(404, "Version not found");
  return NextResponse.json(await approveVersion(id), { status: 201 });
});
