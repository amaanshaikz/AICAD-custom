/** Types shared by the server and the browser. */

/** A Claude content block as stored (text, thinking, tool_use, tool_result, fallback...). */
export type Block = { type: string } & Record<string, unknown>;

export type ToolOutcome =
  | { kind: "design"; designId: string; versionId: string; version: number; title: string }
  | { kind: "design_error"; errors: string[] }
  | { kind: "questions" }
  | { kind: "error"; message: string };

export interface MessageMeta {
  /** What happened when each tool_use in this assistant message ran. */
  tools?: Record<string, ToolOutcome>;
  /** Results of tools already run while questions wait for the user's answers. */
  pendingResults?: Block[];
  /** Question answers carried by this user message, by tool_use id. */
  answers?: Record<string, Record<string, string | string[]>>;
  /** Drawing references the user attached to this message. */
  refs?: Ref[];
  /** The visible text the user typed (without the [Pointing at] prefix). */
  text?: string;
}

export interface Ref {
  id: string;
  label: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: Block[];
  meta: MessageMeta | null;
  createdAt: string;
}

export interface DesignVersionDTO {
  id: string;
  designId: string;
  version: number;
  summary: string;
  warnings: string[];
  svg: string;
  spec: unknown;
  createdAt: string;
  approvedAt: string | null;
  /** Library entry holding the exported files, once approved. */
  libraryItemId: string | null;
}

export interface DesignDTO {
  id: string;
  type: string;
  title: string;
  versions: DesignVersionDTO[];
}

export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface ChatDetail extends ChatSummary {
  messages: ChatMessage[];
  designs: DesignDTO[];
}

export interface LibraryItemDTO {
  id: string;
  title: string;
  type: string;
  version: number;
  svg: string;
  chatId: string | null;
  approvedAt: string;
}

export interface TurnInput {
  text?: string;
  refs?: Ref[];
  answers?: { toolUseId: string; values: Record<string, string | string[]> };
}

export type TurnEvent =
  | { type: "user_message"; message: ChatMessage }
  | { type: "block_start"; kind: "text" | "thinking" | "tool_use"; name?: string }
  | { type: "text"; delta: string }
  | { type: "thinking"; delta: string }
  | { type: "assistant_message"; message: ChatMessage }
  | { type: "message_meta"; id: string; meta: MessageMeta }
  | { type: "design"; design: DesignDTO }
  | { type: "status"; label: string | null }
  | { type: "title"; title: string }
  | { type: "error"; message: string }
  | { type: "done" };
