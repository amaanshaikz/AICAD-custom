import { Suspense } from "react";
import { LibraryGrid } from "@/components/library-grid";
import { listLibrary } from "@/lib/data";

export const metadata = { title: "Library · Draftsman" };

export default function LibraryPage() {
  return (
    <div className="scroll-thin flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl px-6 py-10">
        <h1 className="font-serif text-[30px]">Library</h1>
        <p className="mt-1 mb-8 text-[14px] text-muted">Approved designs, ready to download as DXF (AutoCAD), PDF or SVG.</p>
        <Suspense fallback={<GridSkeleton />}>
          <LibraryLoader />
        </Suspense>
      </div>
    </div>
  );
}

async function LibraryLoader() {
  return <LibraryGrid initial={await listLibrary()} />;
}

function GridSkeleton() {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-5">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-64 animate-pulse rounded-2xl bg-hover" />
      ))}
    </div>
  );
}
