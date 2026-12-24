"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, MousePointerClick, Square, X } from "lucide-react";
import type { Ref } from "@/lib/types";

export function Composer({
  onSend,
  onStop,
  busy = false,
  placeholder = "Describe what you want to design…",
  refs = [],
  onRemoveRef,
  autoFocus,
  initial = "",
}: {
  onSend: (text: string) => void;
  onStop?: () => void;
  busy?: boolean;
  placeholder?: string;
  refs?: Ref[];
  onRemoveRef?: (id: string) => void;
  autoFocus?: boolean;
  initial?: string;
}) {
  const [text, setText] = useState(initial);
  const ta = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 260)}px`;
  }, [text]);

  useEffect(() => {
    if (refs.length) ta.current?.focus();
  }, [refs.length]);

  function submit() {
    const t = text.trim();
    if (!t || busy) return;
    onSend(t);
    setText("");
  }

  return (
    <div className="rounded-[20px] border border-line-strong/70 bg-card shadow-[0_2px_12px_rgba(30,28,20,0.06)] transition focus-within:border-line-strong focus-within:shadow-[0_2px_18px_rgba(30,28,20,0.09)]">
      {refs.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3 pt-3">
          {refs.map((r) => (
            <span key={r.id} className="inline-flex items-center gap-1 rounded-full bg-accent-soft py-0.5 pr-1 pl-2 text-[12.5px] text-accent">
              <MousePointerClick size={12} />
              {r.label}
              <button aria-label={`Remove ${r.label}`} onClick={() => onRemoveRef?.(r.id)} className="rounded-full p-0.5 hover:bg-white/70">
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={ta}
        rows={1}
        autoFocus={autoFocus}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={refs.length ? "What should change here?" : placeholder}
        className="block max-h-[260px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] leading-6 outline-none placeholder:text-faint"
      />
      <div className="flex items-center justify-between px-3 pb-2.5">
        <span className="pl-1 text-[12px] text-faint">Enter to send · Shift+Enter for a new line</span>
        {busy ? (
          <button
            aria-label="Stop"
            onClick={onStop}
            className="grid size-8 place-items-center rounded-lg bg-ink text-white hover:bg-ink/85"
          >
            <Square size={12} fill="currentColor" />
          </button>
        ) : (
          <button
            aria-label="Send"
            onClick={submit}
            disabled={!text.trim()}
            className="grid size-8 place-items-center rounded-lg bg-accent text-accent-ink transition hover:brightness-110 disabled:bg-line-strong disabled:text-white"
          >
            <ArrowUp size={17} strokeWidth={2.5} />
          </button>
        )}
      </div>
    </div>
  );
}
