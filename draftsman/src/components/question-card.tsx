"use client";

import { useState } from "react";
import { MessageCircleQuestion } from "lucide-react";

export interface QuestionSpec {
  id: string;
  question: string;
  options: string[];
  multi_select?: boolean;
  allow_custom?: boolean;
  default?: string;
}

/** Clickable answers to the assistant's ask_questions call. */
export function QuestionCard({
  intro,
  questions,
  disabled,
  onSubmit,
}: {
  intro?: string;
  questions: QuestionSpec[];
  disabled?: boolean;
  onSubmit: (values: Record<string, string | string[]>) => void;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(questions.map((q) => [q.id, q.default && q.options.includes(q.default) ? [q.default] : []])),
  );
  const [custom, setCustom] = useState<Record<string, string>>({});

  const toggle = (q: QuestionSpec, opt: string) =>
    setPicked((p) => {
      const cur = p[q.id] ?? [];
      const next = q.multi_select ? (cur.includes(opt) ? cur.filter((o) => o !== opt) : [...cur, opt]) : [opt];
      return { ...p, [q.id]: next };
    });

  function submit() {
    const values: Record<string, string | string[]> = {};
    for (const q of questions) {
      const own = custom[q.id]?.trim();
      const chosen = picked[q.id] ?? [];
      if (q.multi_select) values[q.id] = own ? [...chosen, own] : chosen;
      else values[q.id] = own || chosen[0] || "";
    }
    onSubmit(values);
  }

  return (
    <div className="max-w-xl rounded-2xl border border-line bg-card p-4 shadow-[0_1px_6px_rgba(30,28,20,0.05)]">
      <div className="mb-3 flex items-center gap-2 text-[13.5px] font-medium">
        <MessageCircleQuestion size={16} className="text-accent" />
        {intro || "A few details"}
      </div>
      <div className="space-y-4">
        {questions.map((q) => (
          <fieldset key={q.id} disabled={disabled}>
            <legend className="mb-1.5 text-[14px]">{q.question}</legend>
            <div className="flex flex-wrap gap-1.5">
              {q.options.map((opt) => {
                const on = (picked[q.id] ?? []).includes(opt) && !custom[q.id]?.trim();
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setCustom((c) => ({ ...c, [q.id]: "" }));
                      toggle(q, opt);
                    }}
                    className={`rounded-full border px-3 py-1 text-[13px] transition disabled:opacity-60 ${
                      on ? "border-accent bg-accent-soft text-accent" : "border-line bg-canvas hover:border-line-strong"
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
              {q.allow_custom !== false && (
                <input
                  value={custom[q.id] ?? ""}
                  onChange={(e) => setCustom((c) => ({ ...c, [q.id]: e.target.value }))}
                  onKeyDown={(e) => e.key === "Enter" && submit()}
                  placeholder="Other…"
                  className={`w-36 rounded-full border px-3 py-1 text-[13px] outline-none ${
                    custom[q.id]?.trim() ? "border-accent bg-accent-soft" : "border-line bg-canvas focus:border-line-strong"
                  }`}
                />
              )}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-end gap-2">
        <button
          disabled={disabled}
          onClick={() => onSubmit({})}
          className="rounded-lg px-3 py-1.5 text-[13.5px] text-muted hover:bg-hover disabled:opacity-50"
        >
          Use defaults
        </button>
        <button
          disabled={disabled}
          onClick={submit}
          className="rounded-lg bg-accent px-3.5 py-1.5 text-[13.5px] font-medium text-accent-ink hover:brightness-110 disabled:opacity-50"
        >
          Continue
        </button>
      </div>
    </div>
  );
}
