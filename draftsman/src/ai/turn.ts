import "server-only";
import type { BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { buildDesign } from "@/cad/registry";
import {
  appendMessage,
  autoTitle,
  getChat,
  getDropStaleThinking,
  loadMessages,
  saveVersion,
  setDropStaleThinking,
  setMessageMeta,
  touchChat,
} from "@/lib/data";
import type { Block, ChatMessage, MessageMeta, ToolOutcome, TurnEvent, TurnInput } from "@/lib/types";
import { formatIssues } from "@/cad/issues";
import { getProvider, isStaleThinkingError, type Provider, type StreamEvent } from "./provider";
import { ASK, AskInput, SUBMIT, SubmitInput } from "./tools";

const MAX_STEPS = 8; // model calls per user turn (covers several self-corrections)

type ToolUse = Block & { type: "tool_use"; id: string; name: string; input: unknown };

const running = new Set<string>();

export class TurnError extends Error {}

/**
 * Calls the model. If the API rejects earlier thinking because the system prompt or tools
 * changed since it was written (an app update), switch the chat to dropping such thinking
 * and try once more. The request is rejected before anything streams, so nothing repeats.
 */
async function respondKeepingThinking(
  ask: (drop: boolean) => ReturnType<Provider["respond"]>,
  drop: boolean,
  onSwitch: () => Promise<void>,
) {
  try {
    return await ask(drop);
  } catch (err) {
    if (drop || !isStaleThinkingError(err)) throw err;
    await onSwitch();
    return ask(true);
  }
}

/**
 * Runs one user turn: saves the user's message, then calls the model, runs its tools and
 * feeds results back until it finishes or asks the user questions.
 *
 * History is append-only and every assistant message is stored exactly as returned, so the
 * conversation replays to the API unchanged (required for thinking blocks and caching).
 */
export async function runTurn(chatId: string, input: TurnInput, emit: (e: TurnEvent) => void, signal: AbortSignal) {
  if (running.has(chatId)) throw new TurnError("This chat is already working on a reply.");
  running.add(chatId);
  try {
    const chat = await getChat(chatId);
    if (!chat) throw new TurnError("Chat not found.");

    const userMsg = await appendMessage(chatId, "user", ...buildUserContent(chat.messages, input));
    emit({ type: "user_message", message: userMsg });
    if (input.text) {
      const t = await autoTitle(chatId, input.text, true);
      if (t) emit({ type: "title", title: t });
    }

    const provider = getProvider();
    let dropStale = await getDropStaleThinking(chatId);
    for (let step = 0; step < MAX_STEPS; step++) {
      if (signal.aborted) return;
      const history = toApiMessages(await loadMessages(chatId));
      const ask = (drop: boolean) => provider.respond(history, (e: StreamEvent) => emit(e), signal, { dropStaleThinking: drop });
      const reply = await respondKeepingThinking(ask, dropStale, async () => {
        console.warn(`[turn] chat ${chatId}: earlier thinking no longer matches the prompt; dropping it from now on`);
        dropStale = true;
        await setDropStaleThinking(chatId);
      });

      if (reply.stopReason === "refusal") {
        // Partial output from a declined request is incomplete: don't keep it.
        emit({ type: "error", message: reply.refusal ?? "The model declined this request. Try rephrasing it." });
        return;
      }
      const content = sanitize(reply.content);
      const toolUses = content.filter((b): b is ToolUse => b.type === "tool_use");
      if (reply.stopReason === "max_tokens" && toolUses.length) {
        emit({ type: "error", message: "The reply was cut off before the design was finished. Ask again, perhaps for a simpler first version." });
        return;
      }
      if (!content.length) {
        emit({ type: "error", message: "The model returned an empty reply. Please try again." });
        return;
      }

      const assistant = await appendMessage(chatId, "assistant", content);
      emit({ type: "assistant_message", message: assistant });
      if (!toolUses.length) break;

      const results: Block[] = [];
      const outcomes: Record<string, ToolOutcome> = {};
      let waitingForAnswers = false;

      for (const use of toolUses) {
        if (use.name === ASK) {
          const parsed = AskInput.safeParse(use.input);
          if (parsed.success) {
            outcomes[use.id] = { kind: "questions" };
            waitingForAnswers = true;
          } else {
            outcomes[use.id] = { kind: "error", message: "Invalid questions" };
            results.push(toolResult(use.id, `Invalid ask_questions input:\n${formatIssues(parsed.error, "input").join("\n")}`, true));
          }
        } else if (use.name === SUBMIT) {
          emit({ type: "status", label: "Drawing the design…" });
          const { outcome, result, design } = await submitDesign(chatId, use);
          outcomes[use.id] = outcome;
          results.push(result);
          if (design) emit({ type: "design", design });
          if (outcome.kind === "design" && outcome.version === 1) {
            const t = await autoTitle(chatId, outcome.title);
            if (t) emit({ type: "title", title: t });
          }
          emit({
            type: "status",
            label: outcome.kind === "design_error" ? `Fixing ${outcome.errors.length} issue${outcome.errors.length > 1 ? "s" : ""}…` : null,
          });
        } else {
          outcomes[use.id] = { kind: "error", message: `Unknown tool ${use.name}` };
          results.push(toolResult(use.id, `There is no tool named ${use.name}.`, true));
        }
      }

      const meta: MessageMeta = { tools: outcomes, ...(waitingForAnswers ? { pendingResults: results } : {}) };
      await setMessageMeta(assistant.id, meta);
      emit({ type: "message_meta", id: assistant.id, meta });

      if (waitingForAnswers) break; // the user's answers start the next turn
      const resultsMsg = await appendMessage(chatId, "user", results);
      emit({ type: "user_message", message: resultsMsg });
    }
  } finally {
    await touchChat(chatId).catch(() => {});
    running.delete(chatId);
    emit({ type: "status", label: null });
  }
}

async function submitDesign(chatId: string, use: ToolUse) {
  const parsed = SubmitInput.safeParse(use.input);
  if (!parsed.success) {
    const errors = formatIssues(parsed.error, "input");
    return { outcome: { kind: "design_error", errors } as ToolOutcome, result: toolResult(use.id, problems(errors), true) };
  }
  const { design_id, design_type, title, change_summary, spec } = parsed.data;
  const built = buildDesign(design_type, spec, title);
  if (!built.ok) {
    return { outcome: { kind: "design_error", errors: built.errors } as ToolOutcome, result: toolResult(use.id, problems(built.errors), true) };
  }
  const { design, version } = await saveVersion({
    chatId,
    designId: design_id,
    type: design_type,
    title,
    spec: built.spec,
    svg: built.svg,
    summary: change_summary,
    warnings: built.warnings,
  });
  const lines = [
    `Saved. design_id: ${design.id} version: ${version.version}. The user now sees it in the preview.`,
    `Summary: ${built.summary}`,
    built.warnings.length ? `Warnings (shown to the user; fix them if they matter, or mention them):\n- ${built.warnings.join("\n- ")}` : "No warnings.",
  ];
  return {
    outcome: { kind: "design", designId: design.id, versionId: version.id, version: version.version, title } as ToolOutcome,
    result: toolResult(use.id, lines.join("\n")),
    design,
  };
}

const problems = (errors: string[]) =>
  `The design was not saved. Fix every problem below and call submit_design again with the full corrected spec:\n- ${errors.join("\n- ")}`;

function toolResult(id: string, text: string, isError = false): Block {
  return { type: "tool_result", tool_use_id: id, content: text, ...(isError ? { is_error: true } : {}) };
}

/**
 * The user's new message. If the previous assistant message is still waiting on tool
 * results (questions), they are completed first: every tool_use must get its tool_result.
 */
function buildUserContent(history: ChatMessage[], input: TurnInput): [Block[], MessageMeta] {
  const blocks: Block[] = [];
  const meta: MessageMeta = {};
  const last = history[history.length - 1];
  if (last?.role === "assistant") {
    const uses = last.content.filter((b): b is ToolUse => b.type === "tool_use");
    const pending = last.meta?.pendingResults ?? [];
    const done = new Set(pending.map((b) => b.tool_use_id));
    blocks.push(...pending);
    for (const use of uses) {
      if (done.has(use.id)) continue;
      if (use.name === ASK && input.answers?.toolUseId === use.id) {
        blocks.push(toolResult(use.id, formatAnswers(use.input as AskInput, input.answers.values)));
        meta.answers = { [use.id]: input.answers.values };
      } else {
        blocks.push(
          toolResult(use.id, input.text ? "The user didn't answer the questions directly and wrote a message instead (below). Use it, and decide anything still missing yourself." : "No answer given; use sensible defaults."),
        );
      }
    }
  }
  if (input.text?.trim()) {
    const refs = input.refs ?? [];
    const prefix = refs.length ? `[Pointing at: ${refs.map((r) => `${r.label} (id ${r.id.split(":").pop()})`).join(", ")}]\n` : "";
    blocks.push({ type: "text", text: prefix + input.text.trim() });
    meta.text = input.text.trim();
    if (refs.length) meta.refs = refs;
  }
  if (!blocks.length) throw new TurnError("Nothing to send.");
  return [blocks, meta];
}

function formatAnswers(ask: AskInput, values: Record<string, string | string[]>) {
  const lines = ask.questions.map((q) => {
    const v = values[q.id];
    const answer = Array.isArray(v) ? v.join(", ") : v;
    return `- ${q.question} → ${answer?.trim() ? answer : q.default ? `${q.default} (default)` : "no preference; you decide"}`;
  });
  return `The user's answers:\n${lines.join("\n")}`;
}

/**
 * After a server-side fallback, blocks the declining model produced before the last
 * `fallback` marker must not be replayed or acted on (thinking and client tool calls).
 */
function sanitize(content: Block[]): Block[] {
  const lastFallback = content.map((b) => b.type).lastIndexOf("fallback");
  if (lastFallback < 0) return content;
  const drop = new Set(["thinking", "redacted_thinking", "connector_text", "tool_use"]);
  return content.filter((b, i) => i >= lastFallback || !drop.has(b.type));
}

/** Stored messages → API messages. Consecutive same-role messages are merged. */
function toApiMessages(msgs: ChatMessage[]): BetaMessageParam[] {
  const out: { role: "user" | "assistant"; content: Block[] }[] = [];
  for (const m of msgs) {
    const prev = out[out.length - 1];
    if (prev && prev.role === m.role) {
      prev.content = [...prev.content, ...m.content];
      // Tool results must come first in a user message.
      if (m.role === "user") prev.content.sort((a, b) => Number(b.type === "tool_result") - Number(a.type === "tool_result"));
    } else {
      out.push({ role: m.role, content: [...m.content] });
    }
  }
  return out as unknown as BetaMessageParam[];
}
