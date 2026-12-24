"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Building2, Cog, Home as HomeIcon, LayoutGrid } from "lucide-react";
import { Composer } from "@/components/composer";
import { Logo } from "@/components/logo";
import { chatsChanged } from "@/lib/events";

const SUGGESTIONS = [
  { icon: HomeIcon, label: "2BHK apartment", text: "Design a 2BHK apartment floor plan on a 30×40 ft plot with the entrance facing south." },
  { icon: Building2, label: "3-bed villa, 2 floors", text: "Design a 3-bedroom villa on two floors, on a 12 × 18 m plot, with a car porch and a balcony upstairs." },
  { icon: LayoutGrid, label: "Studio flat", text: "A compact studio apartment of about 35 m² with a kitchenette, bathroom and a small balcony." },
  { icon: Cog, label: "Mounting plate", text: "A 120 × 80 mm steel mounting plate, 6 mm thick, with four M8 corner holes and a 30 mm centre bore." },
];

export default function Home() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(text: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/chats", { method: "POST" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Could not create a chat");
      const chat = await res.json();
      // Hand the first message to the chat page, which sends it and streams the reply.
      sessionStorage.setItem(`draft:${chat.id}`, text);
      chatsChanged();
      router.push(`/chat/${chat.id}`);
    } catch (e) {
      setError(`${(e as Error).message}. Is the database running? (docker compose up -d db)`);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 pb-[12vh]">
      <div className="w-full max-w-[680px]">
        <h1 className="mb-8 flex items-center justify-center gap-3 text-center font-serif text-[34px] leading-tight text-ink sm:text-[40px]">
          <Logo size={36} />
          What are we designing today?
        </h1>
        <Composer onSend={start} busy={busy} autoFocus />
        {error && <p className="mt-3 text-center text-[13px] text-red-600">{error}</p>}
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s.label}
              disabled={busy}
              onClick={() => start(s.text)}
              className="flex items-center gap-1.5 rounded-xl border border-line bg-card/60 px-3 py-1.5 text-[13.5px] text-muted transition hover:border-line-strong hover:bg-card hover:text-ink disabled:opacity-50"
            >
              <s.icon size={15} /> {s.label}
            </button>
          ))}
        </div>
        <p className="mt-10 text-center text-[12.5px] text-faint">
          Describe it in your own words. Draftsman asks for anything it needs, shows a preview you can refine, and
          exports AutoCAD-ready DXF when you approve.
        </p>
      </div>
    </div>
  );
}
