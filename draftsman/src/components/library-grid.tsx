"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, Library, MessageSquare, Trash2 } from "lucide-react";
import type { LibraryItemDTO } from "@/lib/types";

const TYPE_LABEL: Record<string, string> = { floor_plan: "Floor plan", generic_2d: "2D drawing" };

export function LibraryGrid({ initial }: { initial: LibraryItemDTO[] }) {
  const [items, setItems] = useState(initial);

  async function remove(item: LibraryItemDTO) {
    if (!confirm(`Remove “${item.title}” v${item.version} from the Library? Its files will be deleted.`)) return;
    await fetch(`/api/library/${item.id}`, { method: "DELETE" });
    setItems((xs) => xs.filter((x) => x.id !== item.id));
  }

  if (!items.length) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line-strong py-20 text-center">
        <Library size={28} className="text-faint" />
        <p className="text-muted">No approved designs yet.</p>
        <Link href="/" className="rounded-lg bg-accent px-4 py-2 text-[14px] text-accent-ink hover:brightness-110">
          Start a design
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">
      {items.map((item) => (
        <article key={item.id} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-card transition hover:shadow-md">
          <a
            href={`/api/library/${item.id}/file?format=pdf&inline`}
            target="_blank"
            rel="noreferrer"
            className="thumb drawing block aspect-[4/3] border-b border-line bg-white p-2"
            title="Open the PDF"
            dangerouslySetInnerHTML={{ __html: item.svg }}
          />
          <div className="flex flex-1 flex-col gap-3 p-4">
            <div>
              <h2 className="truncate text-[15px] font-medium" title={item.title}>
                {item.title}
              </h2>
              <p className="text-[12.5px] text-muted">
                {TYPE_LABEL[item.type] ?? item.type} · v{item.version} · {new Date(item.approvedAt).toLocaleDateString()}
              </p>
            </div>
            <div className="mt-auto flex flex-wrap items-center gap-1.5">
              <a
                href={`/api/library/${item.id}/file?format=dxf`}
                className="flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[12.5px] font-medium text-accent-ink hover:brightness-110"
              >
                <Download size={13} /> DXF
              </a>
              {(["pdf", "svg"] as const).map((f) => (
                <a key={f} href={`/api/library/${item.id}/file?format=${f}`} className="rounded-lg border border-line px-2.5 py-1.5 text-[12.5px] hover:bg-hover">
                  {f.toUpperCase()}
                </a>
              ))}
              <span className="ml-auto flex">
                {item.chatId && (
                  <Link href={`/chat/${item.chatId}`} title="Open the chat" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-ink">
                    <MessageSquare size={15} />
                  </Link>
                )}
                <button onClick={() => remove(item)} title="Remove from Library" className="grid size-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-red-600">
                  <Trash2 size={15} />
                </button>
              </span>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
