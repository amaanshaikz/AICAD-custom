import "server-only";
import { and, asc, desc, eq, inArray, max } from "drizzle-orm";
import { db, schema } from "@/db";
import { exportDesign } from "@/cad/registry";
import type {
  Block,
  ChatDetail,
  ChatMessage,
  ChatSummary,
  DesignDTO,
  DesignVersionDTO,
  LibraryItemDTO,
  MessageMeta,
} from "./types";

const { chats, messages, designs, designVersions, libraryItems } = schema;

const iso = (d: Date) => d.toISOString();

function toMessage(m: typeof messages.$inferSelect): ChatMessage {
  return {
    id: m.id,
    role: m.role,
    content: m.content as Block[],
    meta: (m.meta as MessageMeta | null) ?? null,
    createdAt: iso(m.createdAt),
  };
}

function toVersion(v: typeof designVersions.$inferSelect, libraryItemId: string | null = null): DesignVersionDTO {
  return {
    id: v.id,
    designId: v.designId,
    version: v.version,
    summary: v.summary,
    warnings: v.warnings,
    svg: v.svg,
    spec: v.spec,
    createdAt: iso(v.createdAt),
    approvedAt: v.approvedAt ? iso(v.approvedAt) : null,
    libraryItemId,
  };
}

// ---------- chats ----------

export async function listChats(): Promise<ChatSummary[]> {
  const rows = await db.select().from(chats).orderBy(desc(chats.updatedAt)).limit(200);
  return rows.map((c) => ({ id: c.id, title: c.title, updatedAt: iso(c.updatedAt) }));
}

export async function createChat(): Promise<ChatSummary> {
  const [c] = await db.insert(chats).values({}).returning();
  return { id: c.id, title: c.title, updatedAt: iso(c.updatedAt) };
}

export async function getChat(id: string): Promise<ChatDetail | null> {
  if (!isUuid(id)) return null;
  const chat = await db.query.chats.findFirst({ where: eq(chats.id, id) });
  if (!chat) return null;
  const [msgs, ds] = await Promise.all([loadMessages(id), loadDesigns(id)]);
  return { id: chat.id, title: chat.title, updatedAt: iso(chat.updatedAt), messages: msgs, designs: ds };
}

export async function renameChat(id: string, title: string) {
  await db.update(chats).set({ title: title.slice(0, 120), autoTitle: 0 }).where(eq(chats.id, id));
}

export async function deleteChat(id: string) {
  await db.delete(chats).where(eq(chats.id, id));
}

export async function touchChat(id: string) {
  await db.update(chats).set({ updatedAt: new Date() }).where(eq(chats.id, id));
}

/** Sets an automatic title unless the user has renamed the chat. Returns the new title if changed. */
export async function autoTitle(id: string, title: string, onlyIfDefault = false): Promise<string | null> {
  const chat = await db.query.chats.findFirst({ where: eq(chats.id, id) });
  if (!chat || !chat.autoTitle) return null;
  if (onlyIfDefault && chat.title !== "New design") return null;
  const t = title.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!t || t === chat.title) return null;
  await db.update(chats).set({ title: t }).where(eq(chats.id, id));
  return t;
}

// ---------- messages ----------

export async function loadMessages(chatId: string): Promise<ChatMessage[]> {
  const rows = await db.select().from(messages).where(eq(messages.chatId, chatId)).orderBy(asc(messages.seq));
  return rows.map(toMessage);
}

export async function appendMessage(
  chatId: string,
  role: "user" | "assistant",
  content: Block[],
  meta: MessageMeta | null = null,
): Promise<ChatMessage> {
  const [m] = await db.insert(messages).values({ chatId, role, content, meta }).returning();
  return toMessage(m);
}

export async function setMessageMeta(id: string, meta: MessageMeta) {
  await db.update(messages).set({ meta }).where(eq(messages.id, id));
}

// ---------- designs ----------

export async function loadDesigns(chatId: string): Promise<DesignDTO[]> {
  const ds = await db.query.designs.findMany({
    where: eq(designs.chatId, chatId),
    orderBy: asc(designs.createdAt),
    with: { versions: { orderBy: asc(designVersions.version) } },
  });
  const ids = ds.flatMap((d) => d.versions.map((v) => v.id));
  const items = ids.length
    ? await db
        .select({ id: libraryItems.id, versionId: libraryItems.designVersionId })
        .from(libraryItems)
        .where(inArray(libraryItems.designVersionId, ids))
    : [];
  const byVersion = new Map(items.map((i) => [i.versionId, i.id]));
  return ds.map((d) => ({
    id: d.id,
    type: d.type,
    title: d.title,
    versions: d.versions.map((v) => toVersion(v, byVersion.get(v.id) ?? null)),
  }));
}

export async function getDesign(id: string): Promise<DesignDTO | null> {
  const d = await db.query.designs.findFirst({
    where: eq(designs.id, id),
    with: { versions: { orderBy: asc(designVersions.version) } },
  });
  return d ? { id: d.id, type: d.type, title: d.title, versions: d.versions.map((x) => toVersion(x)) } : null;
}

/**
 * Saves a new version. Revises `designId` when it belongs to this chat and has the same
 * type; otherwise starts a new design.
 */
export async function saveVersion(args: {
  chatId: string;
  designId?: string;
  type: string;
  title: string;
  spec: unknown;
  svg: string;
  summary: string;
  warnings: string[];
}): Promise<{ design: DesignDTO; version: DesignVersionDTO }> {
  return db.transaction(async (tx) => {
    let designId: string | undefined;
    if (args.designId && isUuid(args.designId)) {
      const existing = await tx.query.designs.findFirst({
        where: and(eq(designs.id, args.designId), eq(designs.chatId, args.chatId)),
      });
      if (existing && existing.type === args.type) designId = existing.id;
    }
    if (designId) {
      await tx.update(designs).set({ title: args.title, updatedAt: new Date() }).where(eq(designs.id, designId));
    } else {
      const [d] = await tx.insert(designs).values({ chatId: args.chatId, type: args.type, title: args.title }).returning();
      designId = d.id;
    }
    const [{ value: last }] = await tx
      .select({ value: max(designVersions.version) })
      .from(designVersions)
      .where(eq(designVersions.designId, designId));
    const [v] = await tx
      .insert(designVersions)
      .values({
        designId,
        version: (last ?? 0) + 1,
        spec: args.spec,
        svg: args.svg,
        summary: args.summary,
        warnings: args.warnings,
      })
      .returning();
    const d = await tx.query.designs.findFirst({
      where: eq(designs.id, designId),
      with: { versions: { orderBy: asc(designVersions.version) } },
    });
    return {
      design: { id: d!.id, type: d!.type, title: d!.title, versions: d!.versions.map((x) => toVersion(x)) },
      version: toVersion(v),
    };
  });
}

/** Approves a version: generates DXF/PDF/SVG and stores them in the Library. */
export async function approveVersion(versionId: string): Promise<LibraryItemDTO> {
  const v = await db.query.designVersions.findFirst({
    where: eq(designVersions.id, versionId),
    with: { design: true },
  });
  if (!v) throw new HttpError(404, "Version not found");
  const existing = await db.query.libraryItems.findFirst({ where: eq(libraryItems.designVersionId, versionId) });
  if (existing) return toLibrary(existing);

  const files = exportDesign(v.design.type, v.spec, v.design.title, v.version);
  const now = new Date();
  const item = await db.transaction(async (tx) => {
    await tx.update(designVersions).set({ approvedAt: now }).where(eq(designVersions.id, versionId));
    const [row] = await tx
      .insert(libraryItems)
      .values({
        designId: v.designId,
        designVersionId: v.id,
        chatId: v.design.chatId,
        title: v.design.title,
        type: v.design.type,
        version: v.version,
        spec: v.spec,
        svg: files.svg,
        dxf: files.dxf,
        pdf: files.pdf,
        approvedAt: now,
      })
      .returning();
    return row;
  });
  return toLibrary(item);
}

// ---------- library ----------

function toLibrary(r: typeof libraryItems.$inferSelect): LibraryItemDTO {
  return {
    id: r.id,
    title: r.title,
    type: r.type,
    version: r.version,
    svg: r.svg,
    chatId: r.chatId,
    approvedAt: iso(r.approvedAt),
  };
}

export async function listLibrary(): Promise<LibraryItemDTO[]> {
  const rows = await db
    .select({
      id: libraryItems.id,
      title: libraryItems.title,
      type: libraryItems.type,
      version: libraryItems.version,
      svg: libraryItems.svg,
      chatId: libraryItems.chatId,
      approvedAt: libraryItems.approvedAt,
    })
    .from(libraryItems)
    .orderBy(desc(libraryItems.approvedAt));
  return rows.map((r) => ({ ...r, approvedAt: iso(r.approvedAt) }));
}

export async function libraryVersionIds(): Promise<string[]> {
  const rows = await db.select({ id: libraryItems.designVersionId }).from(libraryItems);
  return rows.map((r) => r.id).filter((x): x is string => !!x);
}

export async function getLibraryFile(id: string) {
  if (!isUuid(id)) return null;
  return (await db.query.libraryItems.findFirst({ where: eq(libraryItems.id, id) })) ?? null;
}

export async function deleteLibraryItem(id: string) {
  if (!isUuid(id)) return;
  const item = await db.query.libraryItems.findFirst({ where: eq(libraryItems.id, id) });
  if (!item) return;
  await db.transaction(async (tx) => {
    await tx.delete(libraryItems).where(eq(libraryItems.id, id));
    if (item.designVersionId)
      await tx.update(designVersions).set({ approvedAt: null }).where(eq(designVersions.id, item.designVersionId));
  });
}

// ---------- helpers ----------

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function isUuid(v: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
}

/** Whether this chat must ask the API to drop thinking blocks that no longer match the prompt. */
export async function getDropStaleThinking(chatId: string) {
  const [row] = await db.select({ v: schema.chats.dropStaleThinking }).from(schema.chats).where(eq(schema.chats.id, chatId));
  return row?.v === 1;
}

export async function setDropStaleThinking(chatId: string) {
  await db.update(schema.chats).set({ dropStaleThinking: 1 }).where(eq(schema.chats.id, chatId));
}
