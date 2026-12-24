"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MousePointerClick, PanelRightOpen } from "lucide-react";
import { chatsChanged } from "@/lib/events";
import type { Block, ChatDetail, ChatMessage, DesignDTO, LibraryItemDTO, Ref, TurnEvent, TurnInput } from "@/lib/types";
import { Composer } from "./composer";
import { Logo } from "./logo";
import { AnsweredList, DesignCard, DesignErrors, ErrorNote, Markdown, StatusLine, Thinking } from "./message-parts";
import { PreviewPanel } from "./preview-panel";
import { QuestionCard, type QuestionSpec } from "./question-card";

const ASK = "ask_questions";
const SUBMIT = "submit_design";

type DraftBlock = { kind: "text" | "thinking" | "tool_use"; text: string; name?: string };
type ToolUse = Block & { id: string; name: string; input: Record<string, unknown> };

export function ChatView({ initial, mock }: { initial: ChatDetail; mock: boolean }) {
  const chatId = initial.id;
  const [messages, setMessages] = useState<ChatMessage[]>(initial.messages);
  const [designs, setDesigns] = useState<DesignDTO[]>(initial.designs);
  const [title, setTitle] = useState(initial.title);
  const [draft, setDraft] = useState<DraftBlock[] | null>(null);
  const [pendingUser, setPendingUser] = useState<{ text: string; refs: Ref[] } | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refs, setRefs] = useState<Ref[]>([]);
  const [open, setOpen] = useState<{ designId: string; versionId: string } | null>(() => {
    const d = initial.designs[initial.designs.length - 1];
    return d ? { designId: d.id, versionId: d.versions[d.versions.length - 1].id } : null;
  });
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    document.title = `${title} · Draftsman`;
  }, [title]);

  // Keep the view pinned to the bottom while new content streams in, unless the user scrolled up.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, draft, status, pendingUser, error]);

  const reload = useCallback(async () => {
    const res = await fetch(`/api/chats/${chatId}`, { cache: "no-store" });
    if (!res.ok) return;
    const chat: ChatDetail = await res.json();
    setMessages(chat.messages);
    setDesigns(chat.designs);
  }, [chatId]);

  const handle = useCallback((e: TurnEvent) => {
    switch (e.type) {
      case "user_message":
        setPendingUser(null);
        setMessages((m) => (m.some((x) => x.id === e.message.id) ? m : [...m, e.message]));
        break;
      case "block_start":
        setDraft((d) => [...(d ?? []), { kind: e.kind, text: "", name: e.name }]);
        break;
      case "text":
      case "thinking":
        setDraft((d) => {
          const blocks = [...(d ?? [])];
          const last = blocks[blocks.length - 1];
          if (last?.kind === e.type) blocks[blocks.length - 1] = { ...last, text: last.text + e.delta };
          else blocks.push({ kind: e.type, text: e.delta });
          return blocks;
        });
        break;
      case "assistant_message":
        setDraft(null);
        setMessages((m) => [...m, e.message]);
        break;
      case "message_meta":
        setMessages((m) => m.map((x) => (x.id === e.id ? { ...x, meta: e.meta } : x)));
        break;
      case "design":
        setDesigns((ds) => (ds.some((d) => d.id === e.design.id) ? ds.map((d) => (d.id === e.design.id ? e.design : d)) : [...ds, e.design]));
        setOpen({ designId: e.design.id, versionId: e.design.versions[e.design.versions.length - 1].id });
        break;
      case "status":
        setStatus(e.label);
        break;
      case "title":
        setTitle(e.title);
        chatsChanged();
        break;
      case "error":
        setError(e.message);
        break;
    }
  }, []);

  const send = useCallback(
    async (input: TurnInput) => {
      if (abort.current) return;
      const ac = new AbortController();
      abort.current = ac;
      setBusy(true);
      setError(null);
      stick.current = true;
      if (input.text) setPendingUser({ text: input.text, refs: input.refs ?? [] });
      setRefs([]);
      try {
        const res = await fetch(`/api/chats/${chatId}/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
          signal: ac.signal,
        });
        if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? `Request failed (${res.status})`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let i: number;
          while ((i = buf.indexOf("\n\n")) >= 0) {
            const line = buf.slice(0, i).split("\n").find((l) => l.startsWith("data: "));
            buf = buf.slice(i + 2);
            if (line) handle(JSON.parse(line.slice(6)) as TurnEvent);
          }
        }
      } catch (err) {
        if (!ac.signal.aborted) setError((err as Error).message);
      } finally {
        abort.current = null;
        setBusy(false);
        setDraft(null);
        setPendingUser(null);
        setStatus(null);
        chatsChanged();
        if (ac.signal.aborted) reload();
      }
    },
    [chatId, handle, reload],
  );

  // First message handed over from the home screen.
  useEffect(() => {
    const key = `draft:${chatId}`;
    const text = sessionStorage.getItem(key);
    if (text) {
      sessionStorage.removeItem(key);
      // Starting the hand-over from sessionStorage (an external store) is this effect's job.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      send({ text });
    }
  }, [chatId, send]);

  // Which questions were answered, and by what.
  const answers = useMemo(() => {
    const map: Record<string, Record<string, string | string[]>> = {};
    for (const m of messages) Object.assign(map, m.meta?.answers ?? {});
    return map;
  }, [messages]);

  const openDesign = designs.find((d) => d.id === open?.designId);
  const openVersion = openDesign?.versions.find((v) => v.id === open?.versionId) ?? openDesign?.versions[openDesign.versions.length - 1];
  const lastId = messages[messages.length - 1]?.id;

  function toggleRef(ref: Ref) {
    setRefs((r) => (r.some((x) => x.id === ref.id) ? r.filter((x) => x.id !== ref.id) : [...r, ref]));
  }

  function approved(versionId: string, item: LibraryItemDTO) {
    setDesigns((ds) =>
      ds.map((d) => ({
        ...d,
        versions: d.versions.map((v) => (v.id === versionId ? { ...v, approvedAt: item.approvedAt, libraryItemId: item.id } : v)),
      })),
    );
  }

  function renderAssistant(m: ChatMessage) {
    return m.content.map((b, i) => {
      const key = `${m.id}:${i}`;
      if (b.type === "thinking") return b.thinking ? <Thinking key={key} text={String(b.thinking)} /> : null;
      if (b.type === "text") return b.text ? <Markdown key={key} text={String(b.text)} /> : null;
      if (b.type !== "tool_use") return null;
      const use = b as ToolUse;
      if (use.name === ASK) {
        const questions = (use.input.questions ?? []) as QuestionSpec[];
        if (answers[use.id]) return <AnsweredList key={key} questions={questions} answers={answers[use.id]} />;
        if (m.id === lastId && m.meta?.tools?.[use.id]?.kind === "questions")
          return (
            <QuestionCard
              key={key}
              intro={use.input.intro as string | undefined}
              questions={questions}
              disabled={busy}
              onSubmit={(values) => send({ answers: { toolUseId: use.id, values } })}
            />
          );
        return <AnsweredList key={key} questions={questions} />;
      }
      if (use.name === SUBMIT) {
        const outcome = m.meta?.tools?.[use.id];
        if (outcome?.kind === "design")
          return (
            <DesignCard
              key={key}
              outcome={outcome}
              design={designs.find((d) => d.id === outcome.designId)}
              active={open?.versionId === outcome.versionId}
              onOpen={() => setOpen({ designId: outcome.designId, versionId: outcome.versionId })}
            />
          );
        if (outcome?.kind === "design_error") return <DesignErrors key={key} errors={outcome.errors} />;
      }
      return null;
    });
  }

  function renderUser(m: ChatMessage) {
    const text =
      m.meta?.text ??
      m.content
        .filter((b) => b.type === "text")
        .map((b) => String(b.text).replace(/^\[Pointing at:[^\]]*\]\n/, ""))
        .join("\n");
    if (!text) return null;
    return <UserBubble key={m.id} text={text} refs={m.meta?.refs ?? []} />;
  }

  const empty = messages.length === 0 && !pendingUser && !busy;

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 px-4">
          <h1 className="min-w-0 flex-1 truncate text-[14.5px] font-medium">{title}</h1>
          {mock && (
            <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11.5px] text-amber-800" title="AI_MODE=mock">
              Demo mode · scripted replies
            </span>
          )}
          {!open && designs.length > 0 && (
            <button
              onClick={() => {
                const d = designs[designs.length - 1];
                setOpen({ designId: d.id, versionId: d.versions[d.versions.length - 1].id });
              }}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] text-muted hover:bg-hover hover:text-ink"
            >
              <PanelRightOpen size={16} /> Preview
            </button>
          )}
        </header>

        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="scroll-thin min-h-0 flex-1 overflow-y-auto"
        >
          <div className="mx-auto w-full max-w-3xl space-y-5 px-5 pt-4 pb-8">
            {empty && <p className="pt-16 text-center text-muted">Describe what you want to design to get started.</p>}
            {messages.map((m) => (m.role === "user" ? renderUser(m) : <div key={m.id} className="space-y-3">{renderAssistant(m)}</div>))}
            {pendingUser && <UserBubble text={pendingUser.text} refs={pendingUser.refs} />}
            {busy && (
              <div className="space-y-3">
                {draft?.map((b, i) =>
                  b.kind === "thinking" ? (
                    <Thinking key={i} text={b.text} live={i === draft.length - 1} />
                  ) : b.kind === "text" ? (
                    b.text ? <Markdown key={i} text={b.text} streaming={i === draft.length - 1} /> : null
                  ) : (
                    <StatusLine key={i} label={b.name === SUBMIT ? "Drafting the design…" : "Preparing a few questions…"} />
                  ),
                )}
                {status ? (
                  <StatusLine label={status} />
                ) : (
                  !draft?.length && (
                    <div className="flex items-center gap-2 text-muted">
                      <span className="animate-pulse">
                        <Logo size={20} />
                      </span>
                    </div>
                  )
                )}
              </div>
            )}
            {error && <ErrorNote message={error} />}
          </div>
        </div>

        <div className="mx-auto w-full max-w-3xl px-4 pb-4">
          {refs.length === 0 && openVersion && openDesign?.type === "floor_plan" && !busy && (
            <p className="mb-1.5 flex items-center justify-center gap-1 text-[12px] text-faint">
              <MousePointerClick size={12} /> Tip: click rooms in the preview to point at them
            </p>
          )}
          <Composer
            onSend={(text) => send({ text, refs })}
            onStop={() => abort.current?.abort()}
            busy={busy}
            refs={refs}
            onRemoveRef={(id) => setRefs((r) => r.filter((x) => x.id !== id))}
            placeholder={designs.length ? "Ask for changes…" : "Reply…"}
            autoFocus
          />
        </div>
      </div>

      {openDesign && openVersion && (
        <div className="fixed inset-0 z-30 border-l border-line lg:static lg:z-auto lg:w-[56%] lg:max-w-[1000px] lg:min-w-[420px]">
          <PreviewPanel
            design={openDesign}
            version={openVersion}
            selected={refs}
            busy={busy}
            onVersion={(versionId) => setOpen({ designId: openDesign.id, versionId })}
            onClose={() => setOpen(null)}
            onToggleRef={toggleRef}
            onApproved={approved}
          />
        </div>
      )}
    </div>
  );
}

function UserBubble({ text, refs }: { text: string; refs: Ref[] }) {
  return (
    <div className="flex flex-col items-end gap-1">
      {refs.length > 0 && (
        <div className="flex flex-wrap justify-end gap-1">
          {refs.map((r) => (
            <span key={r.id} className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[12px] text-accent">
              <MousePointerClick size={11} /> {r.label}
            </span>
          ))}
        </div>
      )}
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#ece9e0] px-4 py-2.5 text-[15px] leading-6 whitespace-pre-wrap">{text}</div>
    </div>
  );
}
