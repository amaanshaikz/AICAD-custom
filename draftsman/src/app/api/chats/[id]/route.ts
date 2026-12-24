import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { deleteChat, getChat, HttpError, isUuid, renameChat } from "@/lib/data";
import { handle } from "@/lib/http";

export const GET = handle(async (_req: NextRequest, ctx: RouteContext<"/api/chats/[id]">) => {
  const chat = await getChat((await ctx.params).id);
  if (!chat) throw new HttpError(404, "Chat not found");
  return NextResponse.json(chat);
});

export const PATCH = handle(async (req: NextRequest, ctx: RouteContext<"/api/chats/[id]">) => {
  const { id } = await ctx.params;
  if (!isUuid(id)) throw new HttpError(404, "Chat not found");
  const body = z.object({ title: z.string().trim().min(1).max(120) }).safeParse(await req.json());
  if (!body.success) throw new HttpError(400, "A title is required");
  await renameChat(id, body.data.title);
  return NextResponse.json({ ok: true });
});

export const DELETE = handle(async (_req: NextRequest, ctx: RouteContext<"/api/chats/[id]">) => {
  const { id } = await ctx.params;
  if (isUuid(id)) await deleteChat(id);
  return NextResponse.json({ ok: true });
});
