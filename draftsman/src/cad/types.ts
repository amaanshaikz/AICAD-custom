import type { Drawing } from "./drawing";

export type BuildResult =
  | { ok: true; spec: unknown; drawing: Drawing; warnings: string[]; summary: string }
  | { ok: false; errors: string[] };

/**
 * A design type the assistant can produce. Adding a new kind of drawing means adding one
 * template: a spec schema, checks that explain problems in plain language, and a
 * generator that turns the spec into a Drawing.
 */
export interface DesignTemplate {
  type: string;
  label: string;
  /** Spec reference and design rules, inserted into the system prompt. */
  promptGuide: string;
  build(spec: unknown, title: string): BuildResult;
}
