import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { runTurn, TurnError } from "@/ai/turn";
import { isUuid } from "@/lib/data";
import type { TurnEvent, TurnInput } from "@/lib/types";

const Body = z.object({
  text: z.string().max(20_000).optional(),
  refs: z.array(z.object({ id: z.string().max(200), label: z.string().max(200) })).max(20).optional(),
  answers: z
    .object({
      toolUseId: z.string().max(200),
      values: z.record(z.string(), z.union([z.string().max(2000), z.array(z.string().max(2000)).max(20)])),
    })
    .optional(),
});

/** Runs one chat turn and streams progress as server-sent events. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/chats/[id]/turn">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ error: "Chat not found" }, { status: 404 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || (!parsed.data.text?.trim() && !parsed.data.answers))
    return NextResponse.json({ error: "Send a message or answers." }, { status: 400 });
  const input: TurnInput = parsed.data;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (e: TurnEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          open = false; // client went away
        }
      };
      try {
        await runTurn(id, input, emit, req.signal);
      } catch (err) {
        if (!req.signal.aborted) {
          if (!(err instanceof TurnError)) console.error("[turn]", err);
          emit({ type: "error", message: friendlyError(err) });
        }
      } finally {
        emit({ type: "done" });
        open = false;
        try {
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

function friendlyError(err: unknown): string {
  const e = err as { status?: number; message?: string; name?: string; constructor?: { name?: string } };
  if (e?.constructor?.name === "CredentialsError" || /resolve authentication method/i.test(e?.message ?? ""))
    return "No Anthropic credentials found. Run `ant auth login` or set ANTHROPIC_API_KEY in .env, then restart the app. (Or set AI_MODE=mock to try it without Claude.)";
  if (e?.status === 401) return "Anthropic rejected the credentials (401). Check ANTHROPIC_API_KEY in .env, or run `ant auth login` again.";
  if (e?.status === 429) return "Rate limited by the Anthropic API. Wait a moment and try again.";
  if (e?.status === 529 || e?.status === 503) return "The Anthropic API is overloaded right now. Please try again shortly.";
  if (e?.status && e.status >= 400) return `Anthropic API error (${e.status}): ${e.message ?? "unknown"}`;
  return e?.message ?? "Something went wrong.";
}
