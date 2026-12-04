import "server-only";
import type { Prisma, Profile } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { actorOf, withAudit } from "@/lib/audit/record";
import { invalidate } from "@/lib/cache/tags";
import { id } from "@/lib/validation/common";
import { escapeLike } from "@/lib/db/like";

/**
 * Admin lists of comments and contact messages (G5): server-side search (case-insensitive
 * substring, which suits these small tables; see docs/architecture.md), filters, sort and pages,
 * all from the query string, and bulk actions that write one audit record per item.
 */

type Actor = Pick<Profile, "id" | "role">;
const range = (from?: Date, to?: Date) =>
  from || to ? { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } : undefined;
const insensitive = (q: string) => ({ contains: escapeLike(q), mode: "insensitive" as const });

const paging = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
  dir: z.enum(["asc", "desc"]).default("desc"),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
};

export const commentListSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["visible", "hidden"]).optional(),
  postId: id.optional(),
  authorId: z.string().max(64).optional(),
  ...paging,
});

export async function listComments(input: z.input<typeof commentListSchema>) {
  const query = commentListSchema.parse(input);
  const where: Prisma.CommentWhereInput = {
    ...(query.q
      ? {
          OR: [
            { content: insensitive(query.q) },
            { author: { name: insensitive(query.q) } },
            { author: { username: insensitive(query.q) } },
            { author: { email: insensitive(query.q) } },
          ],
        }
      : {}),
    ...(query.status ? { hidden: query.status === "hidden" } : {}),
    ...(query.postId ? { postId: query.postId } : {}),
    ...(query.authorId ? { authorId: query.authorId } : {}),
    ...(range(query.from, query.to) ? { createdAt: range(query.from, query.to) } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.comment.findMany({
      where,
      orderBy: [{ createdAt: query.dir }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        content: true,
        hidden: true,
        createdAt: true,
        postId: true,
        author: {
          select: {
            id: true,
            name: true,
            username: true,
            email: true,
            displayNamePreference: true,
          },
        },
        post: { select: { slug: true, titleTr: true, titleEn: true } },
      },
    }),
    prisma.comment.count({ where }),
  ]);
  return { rows, total, page: query.page, pageSize: query.pageSize };
}

export const messageListSchema = z.object({
  q: z.string().trim().max(100).optional(),
  read: z.enum(["read", "unread"]).optional(),
  archived: z.enum(["archived", "active"]).optional(),
  ...paging,
});

export async function listMessages(input: z.input<typeof messageListSchema>) {
  const query = messageListSchema.parse(input);
  const where: Prisma.ContactMessageWhereInput = {
    ...(query.q
      ? {
          OR: (["name", "email", "subject", "message"] as const).map((field) => ({
            [field]: insensitive(query.q ?? ""),
          })),
        }
      : {}),
    ...(query.read ? { read: query.read === "read" } : {}),
    ...(query.archived ? { archivedAt: query.archived === "archived" ? { not: null } : null } : {}),
    ...(range(query.from, query.to) ? { createdAt: range(query.from, query.to) } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.contactMessage.findMany({
      where,
      orderBy: [{ createdAt: query.dir }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.contactMessage.count({ where }),
  ]);
  return { rows, total, page: query.page, pageSize: query.pageSize };
}

export const bulkSchema = z.object({ ids: z.array(id).min(1).max(200) });

export type CommentBulkAction = "hide" | "show" | "delete";
export type MessageBulkAction = "markRead" | "markUnread" | "archive" | "unarchive" | "delete";

/** Hides, shows or deletes comments; returns how many were changed. */
export async function bulkComments(
  actor: Actor,
  action: CommentBulkAction,
  input: z.input<typeof bulkSchema>,
) {
  const { ids } = bulkSchema.parse(input);
  const affected = await withAudit(actorOf(actor), async (tx, audit) => {
    const rows = await tx.comment.findMany({
      where: { id: { in: ids } },
      select: { id: true, postId: true, hidden: true, authorId: true, content: true },
    });
    if (action === "delete") {
      await tx.comment.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });
    } else {
      await tx.comment.updateMany({
        where: { id: { in: rows.map((row) => row.id) } },
        data: { hidden: action === "hide" },
      });
    }
    for (const row of rows) {
      audit({
        action:
          action === "delete"
            ? "comment.deleted"
            : action === "hide"
              ? "comment.hidden"
              : "comment.shown",
        targetType: "comment",
        targetId: row.id,
        metadata: { bulk: true, ...(action === "delete" ? { authorId: row.authorId } : {}) },
      });
    }
    return rows;
  });
  for (const postId of new Set(affected.map((row) => row.postId))) {
    invalidate({ entity: "postInteractions", postId });
  }
  return affected.length;
}

const MESSAGE_AUDIT = {
  markRead: "contact_message.marked_read",
  markUnread: "contact_message.marked_unread",
  archive: "contact_message.archived",
  unarchive: "contact_message.unarchived",
  delete: "contact_message.deleted",
} as const;

/** Bulk actions on contact messages; the record keeps ids only, never the sender's data. */
export async function bulkMessages(
  actor: Actor,
  action: MessageBulkAction,
  input: z.input<typeof bulkSchema>,
) {
  const { ids } = bulkSchema.parse(input);
  const count = await withAudit(actorOf(actor), async (tx, audit) => {
    const rows = await tx.contactMessage.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    const where = { id: { in: rows.map((row) => row.id) } };
    switch (action) {
      case "delete":
        await tx.contactMessage.deleteMany({ where });
        break;
      case "markRead":
      case "markUnread":
        await tx.contactMessage.updateMany({ where, data: { read: action === "markRead" } });
        break;
      case "archive":
      case "unarchive":
        await tx.contactMessage.updateMany({
          where,
          data: { archivedAt: action === "archive" ? new Date() : null },
        });
        break;
    }
    for (const row of rows) {
      audit({
        action: MESSAGE_AUDIT[action],
        targetType: "contact_message",
        targetId: row.id,
        metadata: { bulk: true },
      });
    }
    return rows.length;
  });
  invalidate({ entity: "contactMessage" });
  return count;
}
