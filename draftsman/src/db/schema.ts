import { relations } from "drizzle-orm";
import {
  bigserial,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const chats = pgTable("chats", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull().default("New design"),
  /** True until the user renames the chat; lets the app retitle it from the first design. */
  autoTitle: integer("auto_title").notNull().default(1),
  /** 1 once a prompt/tool change made this chat's older thinking blocks invalid; they are then dropped. */
  dropStaleThinking: integer("drop_stale_thinking").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One row per API message. `content` holds the Claude content blocks exactly as sent or
 * received, so the conversation can be replayed to the API unchanged (append-only history).
 */
export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigserial("seq", { mode: "number" }).notNull(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => chats.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["user", "assistant"] }).notNull(),
    content: jsonb("content").notNull(),
    /** App data attached to a message, e.g. results of tools already run while questions wait. */
    meta: jsonb("meta"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("messages_chat_seq").on(t.chatId, t.seq)],
);

export const designs = pgTable("designs", {
  id: uuid("id").primaryKey().defaultRandom(),
  chatId: uuid("chat_id")
    .notNull()
    .references(() => chats.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const designVersions = pgTable(
  "design_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    designId: uuid("design_id")
      .notNull()
      .references(() => designs.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    spec: jsonb("spec").notNull(),
    svg: text("svg").notNull(),
    summary: text("summary").notNull().default(""),
    warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("design_versions_design_version").on(t.designId, t.version)],
);

/**
 * Approved designs. Self-contained on purpose: deleting the chat keeps the approved files.
 */
export const libraryItems = pgTable("library_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  designId: uuid("design_id").references(() => designs.id, { onDelete: "set null" }),
  designVersionId: uuid("design_version_id").references(() => designVersions.id, {
    onDelete: "set null",
  }),
  chatId: uuid("chat_id").references(() => chats.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  type: text("type").notNull(),
  version: integer("version").notNull(),
  spec: jsonb("spec").notNull(),
  svg: text("svg").notNull(),
  dxf: text("dxf").notNull(),
  pdf: bytea("pdf").notNull(),
  approvedAt: timestamp("approved_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chatsRelations = relations(chats, ({ many }) => ({
  messages: many(messages),
  designs: many(designs),
}));
export const messagesRelations = relations(messages, ({ one }) => ({
  chat: one(chats, { fields: [messages.chatId], references: [chats.id] }),
}));
export const designsRelations = relations(designs, ({ one, many }) => ({
  chat: one(chats, { fields: [designs.chatId], references: [chats.id] }),
  versions: many(designVersions),
}));
export const designVersionsRelations = relations(designVersions, ({ one }) => ({
  design: one(designs, { fields: [designVersions.designId], references: [designs.id] }),
}));
