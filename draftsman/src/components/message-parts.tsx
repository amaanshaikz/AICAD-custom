"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, Check, ChevronRight, CircleCheck, Loader2, PencilRuler, Wrench } from "lucide-react";
import type { DesignDTO, ToolOutcome } from "@/lib/types";

export function Markdown({ text, streaming }: { text: string; streaming?: boolean }) {
  return (
    <div className={`md text-[15px] ${streaming ? "caret" : ""}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  );
}

/** Collapsible summary of the model's reasoning, like Claude's "Thought process". */
export function Thinking({ text, live }: { text: string; live?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-[13.5px]">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 text-muted hover:text-ink">
        <ChevronRight size={14} className={`transition ${open ? "rotate-90" : ""}`} />
        {live ? (
          <span className="flex items-center gap-1.5">
            Thinking <Loader2 size={12} className="animate-spin" />
          </span>
        ) : (
          "Thought process"
        )}
      </button>
      {open && text && (
        <div className="mt-2 ml-1.5 border-l-2 border-line pl-4 whitespace-pre-wrap text-muted">{text}</div>
      )}
    </div>
  );
}

export function StatusLine({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 text-[13.5px] text-muted">
      <Loader2 size={14} className="animate-spin" /> {label}
    </div>
  );
}

/** Inline card for a design version, like Claude's artifact cards. */
export function DesignCard({
  outcome,
  design,
  active,
  onOpen,
}: {
  outcome: Extract<ToolOutcome, { kind: "design" }>;
  design?: DesignDTO;
  active: boolean;
  onOpen: () => void;
}) {
  const v = design?.versions.find((x) => x.id === outcome.versionId);
  return (
    <button
      onClick={onOpen}
      className={`group flex w-full max-w-md items-center gap-3 rounded-xl border bg-card p-2.5 pr-4 text-left transition hover:border-line-strong hover:shadow-sm ${
        active ? "border-accent/60 ring-2 ring-accent/15" : "border-line"
      }`}
    >
      <div className="thumb drawing grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-white">
        {v ? <div className="h-full w-full p-0.5" dangerouslySetInnerHTML={{ __html: v.svg }} /> : <PencilRuler size={18} className="text-muted" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-medium">{outcome.title}</div>
        <div className="flex items-center gap-1.5 text-[12.5px] text-muted">
          Version {outcome.version}
          {v?.summary ? <span className="truncate">· {v.summary}</span> : null}
        </div>
      </div>
      {v?.approvedAt ? (
        <span className="flex items-center gap-1 text-[12px] font-medium text-emerald-700">
          <CircleCheck size={14} /> Approved
        </span>
      ) : (
        <span className="text-[12.5px] text-faint group-hover:text-muted">Open</span>
      )}
    </button>
  );
}

/** Shown when a submitted spec failed validation and the assistant is correcting it. */
export function DesignErrors({ errors }: { errors: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="text-[13px] text-muted">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5 hover:text-ink">
        <Wrench size={13} /> Checked the design and found {errors.length} issue{errors.length > 1 ? "s" : ""} to fix
        <ChevronRight size={13} className={`transition ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <ul className="mt-1.5 ml-5 list-disc space-y-1">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13.5px] text-red-800">
      <AlertTriangle size={15} className="mt-0.5 shrink-0" /> <span>{message}</span>
    </div>
  );
}

export function AnsweredList({
  questions,
  answers,
}: {
  questions: { id: string; question: string; default?: string }[];
  answers?: Record<string, string | string[]>;
}) {
  return (
    <div className="max-w-xl rounded-xl border border-line bg-card/70 px-4 py-3 text-[13.5px]">
      {questions.map((q) => {
        const a = answers?.[q.id];
        const text = Array.isArray(a) ? a.join(", ") : a;
        return (
          <div key={q.id} className="flex gap-2 py-0.5">
            <Check size={14} className="mt-1 shrink-0 text-emerald-600" />
            <span className="text-muted">{q.question}</span>
            <span className="ml-auto pl-3 text-right font-medium">{text || (answers ? q.default ?? "—" : "Skipped")}</span>
          </div>
        );
      })}
    </div>
  );
}
