import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <h1 className="font-serif text-2xl">Not found</h1>
      <p className="text-muted">That chat or page doesn&apos;t exist (it may have been deleted).</p>
      <Link href="/" className="rounded-lg bg-accent px-4 py-2 text-sm text-accent-ink">
        Start a new design
      </Link>
    </div>
  );
}
