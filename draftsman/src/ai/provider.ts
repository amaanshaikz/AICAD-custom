import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { SAMPLE_2BHK } from "@/cad/samples";
import type { Block } from "@/lib/types";
import { SYSTEM_PROMPT } from "./prompt";
import { ASK, SUBMIT, TOOLS } from "./tools";

export type StreamEvent =
  | { type: "block_start"; kind: "text" | "thinking" | "tool_use"; name?: string }
  | { type: "text"; delta: string }
  | { type: "thinking"; delta: string };

export interface ModelReply {
  content: Block[];
  stopReason: string | null;
  refusal?: string | null;
}

export interface RespondOptions {
  /** Drop earlier thinking that no longer matches the system prompt or tools, instead of failing. */
  dropStaleThinking?: boolean;
}

export interface Provider {
  respond(
    messages: BetaMessageParam[],
    on: (e: StreamEvent) => void,
    signal: AbortSignal,
    opts?: RespondOptions,
  ): Promise<ModelReply>;
}

/**
 * The 400 the API returns when replayed thinking was made under a different system prompt or
 * tool list (for example after an app update). The docs say to match this phrase only.
 */
export function isStaleThinkingError(err: unknown) {
  const e = err as { status?: number; message?: string };
  return e?.status === 400 && /The block is bound to a different conversation/.test(e.message ?? "");
}

export function getProvider(): Provider {
  return process.env.AI_MODE === "mock" ? mockProvider : anthropicProvider;
}

// ---------------------------------------------------------------- Claude

let client: Anthropic | null = null;

const anthropicProvider: Provider = {
  async respond(messages, on, signal, opts = {}) {
    // The SDK finds credentials itself: ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN or an `ant auth login` profile.
    client ??= new Anthropic();
    const stream = client.beta.messages.stream(
      {
        model: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
        max_tokens: 64000,
        system: [{ type: "text", text: SYSTEM_PROMPT }],
        tools: TOOLS,
        messages,
        // Adaptive thinking with readable summaries for the "Thought process" panel. Replayed
        // thinking must match the prompt it was made under; turn.ts switches a chat to
        // "drop_block" if an app update changed the prompt or tools since.
        thinking: {
          type: "adaptive",
          display: "summarized",
          block_binding: { prefix_mismatch_behavior: opts.dropStaleThinking ? "drop_block" : "error" },
        },
        output_config: { effort: (process.env.ANTHROPIC_EFFORT as "high") || "high" },
        // Cache the system prompt, tools and conversation prefix between turns.
        cache_control: { type: "ephemeral" },
        // If a safety classifier declines, retry on Anthropic's recommended fallback model.
        fallbacks: "default",
        betas: ["server-side-fallback-2026-07-01", "thinking-binding-controls-2026-08-01"],
      },
      { signal },
    );

    for await (const event of stream) {
      if (event.type === "content_block_start") {
        const b = event.content_block;
        if (b.type === "text" || b.type === "thinking") on({ type: "block_start", kind: b.type });
        else if (b.type === "tool_use") on({ type: "block_start", kind: "tool_use", name: b.name });
      } else if (event.type === "content_block_delta") {
        if (event.delta.type === "text_delta") on({ type: "text", delta: event.delta.text });
        else if (event.delta.type === "thinking_delta") on({ type: "thinking", delta: event.delta.thinking });
      }
    }
    const msg = await stream.finalMessage();
    return {
      content: msg.content as unknown as Block[],
      stopReason: msg.stop_reason,
      refusal: msg.stop_reason === "refusal" ? (msg.stop_details?.explanation ?? null) : null,
    };
  },
};

// ---------------------------------------------------------------- scripted mock

/**
 * A scripted assistant for trying the app without an API key (AI_MODE=mock). It asks
 * questions, submits the sample 2BHK, and makes simple revisions on request.
 */
const mockProvider: Provider = {
  async respond(messages, on, signal) {
    const blocks = messages.flatMap((m) => (Array.isArray(m.content) ? (m.content as unknown as Block[]) : []));
    const toolUses = blocks.filter((b) => b.type === "tool_use") as (Block & { id: string; name: string; input: Record<string, unknown> })[];
    const last = messages[messages.length - 1];
    const lastBlocks = (Array.isArray(last.content) ? last.content : []) as unknown as Block[];
    const lastResult = lastBlocks.find((b) => b.type === "tool_result") as (Block & { tool_use_id: string; is_error?: boolean }) | undefined;
    const asked = toolUses.some((t) => t.name === ASK);
    const submits = toolUses.filter((t) => t.name === SUBMIT);
    const id = () => `toolu_mock_${Math.random().toString(36).slice(2, 12)}`;

    const say = async (text: string) => {
      on({ type: "block_start", kind: "text" });
      for (const chunk of text.match(/[\s\S]{1,12}/g) ?? []) {
        if (signal.aborted) throw new Error("aborted");
        on({ type: "text", delta: chunk });
        await new Promise((r) => setTimeout(r, 18));
      }
    };

    const resultFor = lastResult && toolUses.find((t) => t.id === lastResult.tool_use_id);
    if (resultFor?.name === SUBMIT) {
      const text = lastResult!.is_error
        ? "I couldn't make that change valid in mock mode. Try another request."
        : submits.length === 1
          ? "Here's a first layout: living room and kitchen at the front facing the south entrance, a passage leading to the master bedroom (with attached bath and wardrobe), and a second bedroom with a common bath off the dining area.\n\nClick any room in the preview to point at it, ask for changes, or **Approve** when you're happy."
          : "Done. The updated version is in the preview. Anything else to change?";
      await say(text);
      return { content: [{ type: "text", text }], stopReason: "end_turn" };
    }

    if (!asked) {
      const text = "Happy to design that. A few quick details first:";
      await say(text);
      on({ type: "block_start", kind: "tool_use", name: ASK });
      const input = {
        intro: "Pick an option for each, or type your own.",
        questions: [
          { id: "plot", question: "What is the plot size?", options: ["30 × 40 ft", "40 × 60 ft", "9 × 12 m"], default: "30 × 40 ft", allow_custom: true },
          { id: "floors", question: "How many floors?", options: ["Ground only", "Ground + 1"], default: "Ground only" },
          { id: "bedrooms", question: "Bedrooms and bathrooms?", options: ["2 bed, 2 bath", "3 bed, 2 bath", "1 bed, 1 bath"], default: "2 bed, 2 bath", allow_custom: true },
          { id: "entrance", question: "Which side faces the road / entrance?", options: ["South", "North", "East", "West"], default: "South" },
        ],
      };
      return { content: [{ type: "text", text }, { type: "tool_use", id: id(), name: ASK, input }], stopReason: "tool_use" };
    }

    const text = submits.length === 0 ? "Thanks! Laying out the plan now." : "On it.";
    await say(text);
    on({ type: "block_start", kind: "tool_use", name: SUBMIT });
    await new Promise((r) => setTimeout(r, 400));
    const spec = JSON.parse(JSON.stringify(SAMPLE_2BHK));
    let summary = "First layout";
    let designId: string | undefined;
    if (submits.length) {
      const prev = submits[submits.length - 1].input;
      designId = blocks
        .filter((b) => b.type === "tool_result")
        .map((b) => /design_id: (\S+)/.exec(JSON.stringify(b.content ?? ""))?.[1])
        .filter(Boolean)
        .pop();
      Object.assign(spec, prev.spec);
      // Simple, visible revision: toggle the label units.
      spec.display_units = spec.display_units === "ft" ? "m" : "ft";
      summary = `Dimensions shown in ${spec.display_units === "ft" ? "feet" : "metres"}`;
    }
    return {
      content: [
        { type: "text", text },
        { type: "tool_use", id: id(), name: SUBMIT, input: { design_id: designId, design_type: "floor_plan", title: "2BHK Apartment, 30×40 ft", change_summary: summary, spec } },
      ],
      stopReason: "tool_use",
    };
  },
};
