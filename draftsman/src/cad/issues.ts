import type { z } from "zod";

/** Turns zod issues into short "path: message" lines the assistant can act on. */
export function formatIssues(error: z.ZodError, root = "spec"): string[] {
  return error.issues.slice(0, 25).map((i) => {
    const path = [root, ...i.path.map((p) => (typeof p === "number" ? `[${p}]` : `.${String(p)}`))].join("").replace(/\.\[/g, "[");
    return `${path}: ${i.message}`;
  });
}
