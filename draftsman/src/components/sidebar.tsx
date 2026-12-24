"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Library, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Pencil, Plus, Trash2 } from "lucide-react";
import type { ChatSummary } from "@/lib/types";
import { Logo } from "./logo";

export function SidebarSkeleton() {
  return <aside className="hidden w-[260px] shrink-0 border-r border-line bg-panel md:block" />;
}

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/chats", { cache: "no-store" });
    if (res.ok) setChats(await res.json());
  }, []);

  useEffect(() => {
    // Fetching on mount and on change events is the intent here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    window.addEventListener("chats:changed", load);
    return () => window.removeEventListener("chats:changed", load);
  }, [load]);

  const activeId = pathname.startsWith("/chat/") ? pathname.split("/")[2] : null;

  if (collapsed) {
    return (
      <aside className="flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-line bg-panel py-3">
        <IconButton label="Open sidebar" onClick={() => setCollapsed(false)}>
          <PanelLeftOpen size={18} />
        </IconButton>
        <IconButton label="New design" onClick={() => router.push("/")}>
          <Plus size={18} />
        </IconButton>
        <IconButton label="Library" onClick={() => router.push("/library")}>
          <Library size={18} />
        </IconButton>
      </aside>
    );
  }

  return (
    <aside className="flex w-[260px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex items-center justify-between px-3 pt-3 pb-2">
        <Link href="/" className="flex items-center gap-2 rounded-md px-1.5 py-1 font-serif text-[17px] font-semibold">
          <Logo size={22} /> Draftsman
        </Link>
        <IconButton label="Close sidebar" onClick={() => setCollapsed(true)}>
          <PanelLeftClose size={18} />
        </IconButton>
      </div>

      <nav className="flex flex-col gap-0.5 px-2">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] font-medium text-ink hover:bg-hover"
        >
          <span className="grid size-6 place-items-center rounded-full bg-accent text-accent-ink">
            <Plus size={15} strokeWidth={2.5} />
          </span>
          New design
        </Link>
        <Link
          href="/library"
          className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px] hover:bg-hover ${
            pathname === "/library" ? "bg-hover font-medium" : ""
          }`}
        >
          <span className="grid size-6 place-items-center text-muted">
            <Library size={17} />
          </span>
          Library
        </Link>
      </nav>

      <div className="mt-4 px-4 pb-1 text-[12px] font-medium text-faint">Recents</div>
      <div className="scroll-thin flex-1 overflow-y-auto px-2 pb-3">
        {chats === null ? (
          <div className="space-y-2 px-2.5 pt-1">
            {[70, 55, 80].map((w) => (
              <div key={w} className="h-3.5 animate-pulse rounded bg-hover" style={{ width: `${w}%` }} />
            ))}
          </div>
        ) : chats.length === 0 ? (
          <p className="px-2.5 text-[13px] text-faint">Your designs will appear here.</p>
        ) : (
          chats.map((c) => (
            <ChatRow
              key={c.id}
              chat={c}
              active={c.id === activeId}
              onChanged={load}
              onDeleted={() => {
                load();
                if (c.id === activeId) router.push("/");
              }}
            />
          ))
        )}
      </div>
    </aside>
  );
}

function ChatRow({
  chat,
  active,
  onChanged,
  onDeleted,
}: {
  chat: ChatSummary;
  active: boolean;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(chat.title);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  async function rename() {
    setEditing(false);
    const t = title.trim();
    if (!t || t === chat.title) return setTitle(chat.title);
    await fetch(`/api/chats/${chat.id}`, { method: "PATCH", body: JSON.stringify({ title: t }) });
    onChanged();
  }

  async function remove() {
    setMenu(false);
    if (!confirm(`Delete “${chat.title}”? Approved designs stay in your Library.`)) return;
    await fetch(`/api/chats/${chat.id}`, { method: "DELETE" });
    onDeleted();
  }

  if (editing) {
    return (
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={rename}
        onKeyDown={(e) => {
          if (e.key === "Enter") rename();
          if (e.key === "Escape") {
            setTitle(chat.title);
            setEditing(false);
          }
        }}
        className="w-full rounded-lg border border-accent bg-card px-2.5 py-1.5 text-[13.5px] outline-none"
      />
    );
  }

  return (
    <div ref={ref} className="group relative">
      <Link
        href={`/chat/${chat.id}`}
        className={`block truncate rounded-lg py-1.5 pr-8 pl-2.5 text-[13.5px] ${
          active ? "bg-hover font-medium text-ink" : "text-ink/85 hover:bg-hover"
        }`}
        title={chat.title}
      >
        {chat.title}
      </Link>
      <button
        aria-label="Chat options"
        onClick={() => setMenu((m) => !m)}
        className={`absolute top-1/2 right-1 -translate-y-1/2 rounded-md p-1 text-muted hover:bg-line ${
          menu || active ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        }`}
      >
        <MoreHorizontal size={16} />
      </button>
      {menu && (
        <div className="absolute top-full right-0 z-20 mt-1 w-36 overflow-hidden rounded-xl border border-line bg-card py-1 shadow-lg">
          <MenuItem
            onClick={() => {
              setMenu(false);
              setEditing(true);
            }}
          >
            <Pencil size={14} /> Rename
          </MenuItem>
          <MenuItem onClick={remove} danger>
            <Trash2 size={14} /> Delete
          </MenuItem>
        </div>
      )}
    </div>
  );
}

function MenuItem({ children, onClick, danger }: { children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-hover ${danger ? "text-red-600" : ""}`}
    >
      {children}
    </button>
  );
}

export function IconButton({
  children,
  label,
  onClick,
  className = "",
  disabled,
}: {
  children: React.ReactNode;
  label: string;
  onClick?: () => void;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`grid size-8 place-items-center rounded-lg text-muted hover:bg-hover hover:text-ink disabled:opacity-40 ${className}`}
    >
      {children}
    </button>
  );
}
