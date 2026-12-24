"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CircleCheck,
  Download,
  FileCode2,
  Loader2,
  Maximize2,
  Minus,
  MousePointerClick,
  Plus,
  Stamp,
  X,
} from "lucide-react";
import type { DesignDTO, DesignVersionDTO, LibraryItemDTO, Ref } from "@/lib/types";
import { IconButton } from "./sidebar";

const TYPE_LABEL: Record<string, string> = { floor_plan: "Floor plan", generic_2d: "2D drawing" };

export function PreviewPanel({
  design,
  version,
  selected,
  busy,
  onVersion,
  onClose,
  onToggleRef,
  onApproved,
}: {
  design: DesignDTO;
  version: DesignVersionDTO;
  selected: Ref[];
  busy: boolean;
  onVersion: (id: string) => void;
  onClose: () => void;
  onToggleRef: (ref: Ref) => void;
  onApproved: (versionId: string, item: LibraryItemDTO) => void;
}) {
  const [tab, setTab] = useState<"preview" | "spec">("preview");
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = design.versions[design.versions.length - 1];

  async function approve() {
    setApproving(true);
    setError(null);
    try {
      const res = await fetch(`/api/versions/${version.id}/approve`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Approval failed");
      onApproved(version.id, body);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setApproving(false);
    }
  }

  return (
    <section className="flex h-full min-w-0 flex-col bg-card">
      <header className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14.5px] font-medium">{design.title}</div>
          <div className="text-[12px] text-muted">{TYPE_LABEL[design.type] ?? design.type}</div>
        </div>
        <div className="flex rounded-lg bg-panel p-0.5 text-[13px]">
          {(["preview", "spec"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-md px-2.5 py-1 capitalize ${tab === t ? "bg-card font-medium shadow-sm" : "text-muted hover:text-ink"}`}
            >
              {t === "spec" ? "Spec" : "Preview"}
            </button>
          ))}
        </div>
        <select
          value={version.id}
          onChange={(e) => onVersion(e.target.value)}
          className="rounded-lg border border-line bg-canvas px-2 py-1 text-[13px] outline-none"
          aria-label="Version"
        >
          {[...design.versions].reverse().map((v) => (
            <option key={v.id} value={v.id}>
              v{v.version}
              {v.approvedAt ? " ✓" : ""}
              {v.id === latest.id ? " (latest)" : ""}
            </option>
          ))}
        </select>
        <IconButton label="Close preview" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </header>

      {tab === "preview" ? (
        <SvgViewer svg={version.svg} selected={selected} onRegion={onToggleRef} />
      ) : (
        <pre className="scroll-thin flex-1 overflow-auto bg-canvas p-4 font-mono text-[12px] leading-5 text-ink/90">
          {JSON.stringify(version.spec, null, 2)}
        </pre>
      )}

      {version.warnings.length > 0 && tab === "preview" && (
        <div className="scroll-thin max-h-28 overflow-y-auto border-t border-amber-200 bg-amber-50 px-4 py-2 text-[12.5px] text-amber-900">
          {version.warnings.map((w, i) => (
            <div key={i} className="flex gap-1.5">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {w}
            </div>
          ))}
        </div>
      )}

      <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
        {version.approvedAt && version.libraryItemId ? (
          <>
            <span className="mr-auto flex items-center gap-1.5 text-[13.5px] font-medium text-emerald-700">
              <CircleCheck size={16} /> Approved · saved to Library
            </span>
            <FileLink id={version.libraryItemId} format="dxf" primary />
            <FileLink id={version.libraryItemId} format="pdf" />
            <FileLink id={version.libraryItemId} format="svg" />
          </>
        ) : (
          <>
            <span className="mr-auto text-[12.5px] text-muted">
              {version.id !== latest.id
                ? `Viewing v${version.version} (latest is v${latest.version})`
                : "Happy with it? Approve to generate the CAD files."}
            </span>
            {error && <span className="text-[12.5px] text-red-600">{error}</span>}
            <button
              onClick={approve}
              disabled={approving || busy}
              className="flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[13.5px] font-medium text-accent-ink hover:brightness-110 disabled:opacity-50"
            >
              {approving ? <Loader2 size={15} className="animate-spin" /> : <Stamp size={15} />}
              Approve &amp; generate CAD
            </button>
          </>
        )}
      </footer>
    </section>
  );
}

function FileLink({ id, format, primary }: { id: string; format: "dxf" | "pdf" | "svg"; primary?: boolean }) {
  return (
    <a
      href={`/api/library/${id}/file?format=${format}`}
      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium ${
        primary ? "bg-accent text-accent-ink hover:brightness-110" : "border border-line hover:bg-hover"
      }`}
    >
      {primary ? <Download size={14} /> : <FileCode2 size={14} />}
      {format.toUpperCase()}
    </a>
  );
}

/** Pan (drag), zoom (wheel or buttons) and click-to-select for a drawing. */
function SvgViewer({ svg, selected, onRegion }: { svg: string; selected: Ref[]; onRegion: (ref: Ref) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  // Highlight selected regions.
  useEffect(() => {
    const ids = new Set(selected.map((r) => r.id));
    content.current?.querySelectorAll<SVGElement>("[data-region]").forEach((el) => {
      el.classList.toggle("sel", ids.has(el.dataset.region ?? ""));
    });
  }, [svg, selected]);

  // Wheel zoom around the cursor (non-passive so the page doesn't scroll).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      setView((v) => {
        const k = Math.min(20, Math.max(0.3, v.k * Math.exp(-e.deltaY * 0.0015)));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const zoom = (f: number) => {
    const r = box.current!.getBoundingClientRect();
    setView((v) => {
      const k = Math.min(20, Math.max(0.3, v.k * f));
      return { k, x: r.width / 2 - ((r.width / 2 - v.x) * k) / v.k, y: r.height / 2 - ((r.height / 2 - v.y) * k) / v.k };
    });
  };

  return (
    <div className="relative min-h-0 flex-1 bg-[radial-gradient(circle,#e7e4db_1px,transparent_1px)] [background-size:18px_18px]">
      <div
        ref={box}
        className="absolute inset-0 cursor-grab overflow-hidden active:cursor-grabbing"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
          (e.target as Element).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
          if (d.moved) setView((v) => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && !d.moved) {
            // A click, not a drag: select the region under the pointer.
            const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<SVGElement>("[data-region]");
            if (el?.dataset.region) onRegion({ id: el.dataset.region, label: el.querySelector("title")?.textContent ?? el.dataset.region });
          }
        }}
      >
        <div
          ref={content}
          className="drawing absolute inset-4 origin-top-left rounded-lg shadow-[0_1px_8px_rgba(30,28,20,0.08)]"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
      <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full border border-line bg-card/90 px-2.5 py-1 text-[12px] text-muted backdrop-blur">
        <MousePointerClick size={13} /> Click a room to mention it · drag to pan · scroll to zoom
      </div>
      <div className="absolute right-3 bottom-3 flex flex-col overflow-hidden rounded-xl border border-line bg-card/95 shadow-sm">
        <IconButton label="Zoom in" onClick={() => zoom(1.3)}>
          <Plus size={16} />
        </IconButton>
        <IconButton label="Zoom out" onClick={() => zoom(1 / 1.3)}>
          <Minus size={16} />
        </IconButton>
        <IconButton label="Fit to view" onClick={() => setView({ k: 1, x: 0, y: 0 })}>
          <Maximize2 size={15} />
        </IconButton>
      </div>
    </div>
  );
}
