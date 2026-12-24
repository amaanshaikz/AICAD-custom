import type { BetaTool } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { z } from "zod";
import { DESIGN_TYPES } from "@/cad/registry";

export const ASK = "ask_questions";
export const SUBMIT = "submit_design";

export const TOOLS: BetaTool[] = [
  {
    name: ASK,
    description:
      "Ask the user for missing essentials before designing. The app shows the questions as clickable cards in the chat and returns the user's answers as this tool's result. Use it at most once before the first design, and only for things you can't reasonably decide yourself.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        intro: { type: "string", description: "One short sentence shown above the questions." },
        questions: {
          type: "array",
          minItems: 1,
          maxItems: 6,
          items: {
            type: "object",
            properties: {
              id: { type: "string", description: "Short snake_case id, e.g. plot_size." },
              question: { type: "string" },
              options: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 5 },
              multi_select: { type: "boolean", description: "Allow picking several options." },
              allow_custom: { type: "boolean", description: "Offer an 'Other' free-text answer. Default true." },
              default: { type: "string", description: "The option to use if the user skips; must be one of options." },
            },
            required: ["id", "question", "options"],
          },
        },
      },
      required: ["questions"],
    },
  },
  {
    name: SUBMIT,
    description:
      "Validate, draw and show a design in the preview panel. Returns the saved version number and any warnings, or a list of problems to fix before trying again.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        design_id: { type: "string", description: "Id of an existing design to revise. Omit to start a new design." },
        design_type: { type: "string", enum: DESIGN_TYPES },
        title: { type: "string", description: 'Short title, e.g. "2BHK Apartment, 30×40 ft".' },
        change_summary: { type: "string", description: "One line: what this version is, or what changed." },
        spec: { type: "object", description: "The complete spec for design_type, as documented in the system prompt." },
      },
      required: ["design_type", "title", "change_summary", "spec"],
    },
  },
];

export const Question = z.object({
  id: z.string().min(1).max(60),
  question: z.string().min(1).max(300),
  options: z.array(z.string().min(1).max(120)).min(2).max(6),
  multi_select: z.boolean().optional(),
  allow_custom: z.boolean().optional(),
  default: z.string().optional(),
});
export type Question = z.infer<typeof Question>;

export const AskInput = z.object({
  intro: z.string().max(400).optional(),
  questions: z.array(Question).min(1).max(6),
});
export type AskInput = z.infer<typeof AskInput>;

export const SubmitInput = z.object({
  design_id: z.string().optional(),
  design_type: z.string(),
  title: z.string().min(1).max(120),
  change_summary: z.string().max(400).default(""),
  spec: z.record(z.string(), z.unknown()),
});
export type SubmitInput = z.infer<typeof SubmitInput>;
