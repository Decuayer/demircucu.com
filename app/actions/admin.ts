"use server";

import type { BlogPostStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth/guards";
import { actorOf, withAudit } from "@/lib/audit/record";
import { fieldChanges } from "@/lib/audit/redact";
import { invalidate } from "@/lib/cache/tags";
import { fail, ok, toActionFailure, type ActionResult } from "@/lib/actions/result";
import { id as idSchema } from "@/lib/validation/common";
import {
  blogPostSchema,
  experienceSchema,
  manualProjectSchema,
  projectSchema,
  type BlogPostInput,
  type ExperienceInput,
  type ProjectInput,
} from "@/lib/validation/content";
import { attachmentPaths, type Attachment } from "@/lib/media/attachments";
import { mediaPathsInHtml } from "@/lib/media/url";
import { clearMediaUsage, syncMediaUsage } from "@/lib/media/usage";
import { applyContentTags } from "@/lib/tags/content-tags";
import { z } from "zod";
import { emitEvent } from "@/lib/notifications/outbox";
import { dispatchAfterResponse } from "@/lib/notifications/dispatch";

function filesJson(files: Attachment[] | undefined) {
  return files ? (files as Prisma.InputJsonValue) : undefined;
}

const htmlPaths = (...html: (string | null | undefined)[]) =>
  html.flatMap((h) => mediaPathsInHtml(h));

/** Fields of the form that an update audit record compares. */
const changedFields = (data: object) => [...Object.keys(data), "files"];

// --- PROJECTS -------------------------------------------------------------------------------

export async function createProject(input: ProjectInput): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("content.manage");
    const { tagIds, hiddenTagIds, filesList, ...data } = manualProjectSchema.parse(input);
    const files: Attachment[] | undefined = filesList;
    const project = await withAudit(actorOf(actor), async (tx, audit) => {
      const created = await tx.project.create({
        data: { ...data, files: filesJson(files) },
        select: { id: true, slug: true },
      });
      audit({
        action: "project.created",
        targetType: "project",
        targetId: created.id,
        changes: fieldChanges(null, {
          slug: data.slug,
          titleTr: data.titleTr,
          titleEn: data.titleEn,
        }),
      });
      await applyContentTags(tx, "project", created.id, { tagIds, hiddenTagIds });
      await syncMediaUsage(tx, "PROJECT", created.id, {
        required: { files: attachmentPaths(files) },
        optional: { description: htmlPaths(data.descriptionTr, data.descriptionEn) },
      });
      return created;
    });
    invalidate({ entity: "project", slug: project.slug });
    return ok({ id: project.id });
  } catch (error) {
    return toActionFailure(error, "createProject");
  }
}

export async function updateProject(idInput: string, input: ProjectInput): Promise<ActionResult> {
  try {
    const actor = await requirePermission("content.manage");
    const id = idSchema.parse(idInput);
    const current = await prisma.project.findUnique({ where: { id }, select: { source: true } });
    if (!current) return fail("notFound");
    // GitHub projects fall back to repository data; manual ones need their own texts.
    const schema = current.source === "GITHUB" ? projectSchema : manualProjectSchema;
    const { tagIds, hiddenTagIds, filesList, ...data } = schema.parse(input);
    const files: Attachment[] | undefined = filesList;
    const { previous, project } = await withAudit(actorOf(actor), async (tx, audit) => {
      const previous = await tx.project.findUniqueOrThrow({ where: { id } });
      const project = await tx.project.update({
        where: { id },
        data: { ...data, files: filesJson(files) },
        select: { slug: true },
      });
      audit({
        action: "project.updated",
        targetType: "project",
        targetId: id,
        changes: fieldChanges(previous, { ...data, files }, changedFields(data)),
      });
      await applyContentTags(tx, "project", id, { tagIds, hiddenTagIds });
      await syncMediaUsage(tx, "PROJECT", id, {
        required: { files: attachmentPaths(files) },
        optional: { description: htmlPaths(data.descriptionTr, data.descriptionEn) },
      });
      return { previous, project };
    });
    invalidate({ entity: "project", slug: project.slug, previousSlug: previous.slug });
    return ok();
  } catch (error) {
    return toActionFailure(error, "updateProject");
  }
}

export async function deleteProject(idInput: string): Promise<ActionResult> {
  try {
    const actor = await requirePermission("content.manage");
    const id = idSchema.parse(idInput);
    const current = await prisma.project.findUnique({ where: { id }, select: { source: true } });
    if (!current) return fail("notFound");
    // A GitHub project would be imported again by the next sync; unpublish it instead.
    if (current.source === "GITHUB") return fail("conflict");
    const project = await withAudit(actorOf(actor), async (tx, audit) => {
      await clearMediaUsage(tx, "PROJECT", id);
      const deleted = await tx.project.delete({
        where: { id },
        select: { slug: true, titleTr: true, titleEn: true },
      });
      audit({
        action: "project.deleted",
        targetType: "project",
        targetId: id,
        changes: fieldChanges(deleted, null),
      });
      return deleted;
    });
    invalidate({ entity: "project", slug: project.slug });
    return ok();
  } catch (error) {
    return toActionFailure(error, "deleteProject");
  }
}

// --- EXPERIENCES ----------------------------------------------------------------------------

export async function createExperience(
  input: ExperienceInput,
): Promise<ActionResult<{ id: string }>> {
  try {
    const actor = await requirePermission("content.manage");
    const { tagIds, hiddenTagIds, filesList, endDate, ...data } = experienceSchema.parse(input);
    const files: Attachment[] | undefined = filesList;
    const experience = await withAudit(actorOf(actor), async (tx, audit) => {
      const created = await tx.experience.create({
        data: { ...data, endDate: endDate ?? null, files: filesJson(files) },
        select: { id: true },
      });
      audit({
        action: "experience.created",
        targetType: "experience",
        targetId: created.id,
        changes: fieldChanges(null, { company: data.company, positionEn: data.positionEn }),
      });
      await applyContentTags(tx, "experience", created.id, { tagIds, hiddenTagIds });
      await syncMediaUsage(tx, "EXPERIENCE", created.id, {
        required: { files: attachmentPaths(files) },
        optional: { details: htmlPaths(data.detailsTr, data.detailsEn) },
      });
      return created;
    });
    invalidate({ entity: "experience", id: experience.id });
    return ok({ id: experience.id });
  } catch (error) {
    return toActionFailure(error, "createExperience");
  }
}

export async function updateExperience(
  idInput: string,
  input: ExperienceInput,
): Promise<ActionResult> {
  try {
    const actor = await requirePermission("content.manage");
    const id = idSchema.parse(idInput);
    const { tagIds, hiddenTagIds, filesList, endDate, ...data } = experienceSchema.parse(input);
    const files: Attachment[] | undefined = filesList;
    await withAudit(actorOf(actor), async (tx, audit) => {
      const previous = await tx.experience.findUniqueOrThrow({ where: { id } });
      audit({
        action: "experience.updated",
        targetType: "experience",
        targetId: id,
        changes: fieldChanges(previous, { ...data, endDate: endDate ?? null, files }, [
          ...changedFields(data),
          "endDate",
        ]),
      });
      await tx.experience.update({
        where: { id },
        data: {
          ...data,
          // The form omits endDate for ongoing positions; clear it instead of keeping the old one.
          endDate: endDate ?? null,
          files: filesJson(files),
        },
      });
      await applyContentTags(tx, "experience", id, { tagIds, hiddenTagIds });
      await syncMediaUsage(tx, "EXPERIENCE", id, {
        required: { files: attachmentPaths(files) },
        optional: { details: htmlPaths(data.detailsTr, data.detailsEn) },
      });
    });
    invalidate({ entity: "experience", id });
    return ok();
  } catch (error) {
    return toActionFailure(error, "updateExperience");
  }
}

export async function deleteExperience(idInput: string): Promise<ActionResult> {
  try {
    const actor = await requirePermission("content.manage");
    const id = idSchema.parse(idInput);
    await withAudit(actorOf(actor), async (tx, audit) => {
      await clearMediaUsage(tx, "EXPERIENCE", id);
      const deleted = await tx.experience.delete({
        where: { id },
        select: { company: true, positionEn: true },
      });
      audit({
        action: "experience.deleted",
        targetType: "experience",
        targetId: id,
        changes: fieldChanges(deleted, null),
      });
    });
    invalidate({ entity: "experience", id });
    return ok();
  } catch (error) {
    return toActionFailure(error, "deleteExperience");
  }
}

// --- BLOG POSTS -----------------------------------------------------------------------------

/** The admin form's published switch, for the owner's own posts (no review workflow). */
const ownerPostStatus = (published: boolean): BlogPostStatus => (published ? "PUBLISHED" : "DRAFT");

export async function createBlogPost(input: BlogPostInput): Promise<ActionResult<{ id: string }>> {
  try {
    const admin = await requirePermission("content.manage");
    const { tagIds, hiddenTagIds, filesList, published, ...data } = blogPostSchema.parse(input);
    const files: Attachment[] | undefined = filesList;
    const post = await withAudit(actorOf(admin), async (tx, audit) => {
      const created = await tx.blogPost.create({
        data: {
          ...data,
          status: ownerPostStatus(published),
          files: filesJson(files),
          authorId: admin.id,
        },
        select: { id: true, slug: true, status: true },
      });
      audit({
        action: "blog_post.created",
        targetType: "blog_post",
        targetId: created.id,
        changes: fieldChanges(null, {
          slug: created.slug,
          status: created.status,
          titleEn: data.titleEn,
        }),
      });
      await applyContentTags(tx, "blogPost", created.id, { tagIds, hiddenTagIds });
      await syncMediaUsage(tx, "BLOG_POST", created.id, {
        required: { files: attachmentPaths(files) },
        optional: { content: htmlPaths(data.contentTr, data.contentEn) },
      });
      return created;
    });
    invalidate({ entity: "post", slug: post.slug });
    return ok({ id: post.id });
  } catch (error) {
    return toActionFailure(error, "createBlogPost");
  }
}

export async function updateBlogPost(idInput: string, input: BlogPostInput): Promise<ActionResult> {
  try {
    const actor = await requirePermission("content.manage");
    const id = idSchema.parse(idInput);
    const { tagIds, hiddenTagIds, filesList, published, ...data } = blogPostSchema.parse(input);
    const files: Attachment[] | undefined = filesList;
    const { previous, post, eventId } = await withAudit(actorOf(actor), async (tx, audit) => {
      const previous = await tx.blogPost.findUniqueOrThrow({ where: { id } });
      const status = ownerPostStatus(published);
      const post = await tx.blogPost.update({
        where: { id },
        data: { ...data, status, files: filesJson(files) },
        select: { slug: true },
      });
      audit({
        action: "blog_post.updated",
        targetType: "blog_post",
        targetId: id,
        changes: fieldChanges(previous, { ...data, status, files }, [
          ...changedFields(data),
          "status",
        ]),
      });
      await applyContentTags(tx, "blogPost", id, { tagIds, hiddenTagIds });
      await syncMediaUsage(tx, "BLOG_POST", id, {
        required: { files: attachmentPaths(files) },
        optional: { content: htmlPaths(data.contentTr, data.contentEn) },
      });
      // A community post edited by an admin: the other reviewers hear about it.
      const eventId =
        previous.kind === "COMMUNITY"
          ? await emitEvent(
              tx,
              "blog.edited_by_admin",
              { postId: id, title: previous.titleTr ?? previous.titleEn ?? previous.slug },
              { actorId: actor.id, targetType: "blog_post", targetId: id },
            )
          : null;
      return { previous, post, eventId };
    });
    dispatchAfterResponse([eventId]);
    invalidate(
      { entity: "post", slug: post.slug, previousSlug: previous.slug },
      { entity: "postInteractions", postId: id },
    );
    return ok();
  } catch (error) {
    return toActionFailure(error, "updateBlogPost");
  }
}

export async function deleteBlogPost(idInput: string): Promise<ActionResult> {
  try {
    const actor = await requirePermission("content.manage");
    const id = idSchema.parse(idInput);
    const post = await withAudit(actorOf(actor), async (tx, audit) => {
      await clearMediaUsage(tx, "BLOG_POST", id);
      const deleted = await tx.blogPost.delete({
        where: { id },
        select: { slug: true, titleEn: true, status: true },
      });
      audit({
        action: "blog_post.deleted",
        targetType: "blog_post",
        targetId: id,
        changes: fieldChanges(deleted, null),
      });
      return deleted;
    });
    invalidate({ entity: "post", slug: post.slug }, { entity: "postInteractions", postId: id });
    return ok();
  } catch (error) {
    return toActionFailure(error, "deleteBlogPost");
  }
}

// --- COMMENT MODERATION ---------------------------------------------------------------------

const moderationSchema = z.object({ id: idSchema, hidden: z.boolean() });

export async function setCommentHidden(
  input: z.input<typeof moderationSchema>,
): Promise<ActionResult> {
  try {
    const actor = await requirePermission("comments.moderate");
    const { id, hidden } = moderationSchema.parse(input);
    const comment = await withAudit(actorOf(actor), async (tx, audit) => {
      const previous = await tx.comment.findUniqueOrThrow({
        where: { id },
        select: { hidden: true },
      });
      const updated = await tx.comment.update({
        where: { id },
        data: { hidden },
        select: { postId: true },
      });
      audit({
        action: hidden ? "comment.hidden" : "comment.shown",
        targetType: "comment",
        targetId: id,
        changes: fieldChanges(previous, { hidden }),
      });
      return updated;
    });
    invalidate({ entity: "postInteractions", postId: comment.postId });
    return ok();
  } catch (error) {
    return toActionFailure(error, "setCommentHidden");
  }
}

export async function deleteComment(idInput: string): Promise<ActionResult> {
  try {
    const actor = await requirePermission("comments.moderate");
    const id = idSchema.parse(idInput);
    const comment = await withAudit(actorOf(actor), async (tx, audit) => {
      const deleted = await tx.comment.delete({
        where: { id },
        select: { postId: true, authorId: true, content: true },
      });
      audit({
        action: "comment.deleted",
        targetType: "comment",
        targetId: id,
        changes: fieldChanges(deleted, null),
      });
      return deleted;
    });
    invalidate({ entity: "postInteractions", postId: comment.postId });
    return ok();
  } catch (error) {
    return toActionFailure(error, "deleteComment");
  }
}

// --- CONTACT MESSAGES -----------------------------------------------------------------------

const readSchema = z.object({ id: idSchema, read: z.boolean() });

export async function setContactMessageRead(
  input: z.input<typeof readSchema>,
): Promise<ActionResult> {
  try {
    const actor = await requirePermission("messages.manage");
    const { id, read } = readSchema.parse(input);
    await withAudit(actorOf(actor), async (tx, audit) => {
      await tx.contactMessage.update({ where: { id }, data: { read } });
      audit({
        action: read ? "contact_message.marked_read" : "contact_message.marked_unread",
        targetType: "contact_message",
        targetId: id,
      });
    });
    invalidate({ entity: "contactMessage" });
    return ok();
  } catch (error) {
    return toActionFailure(error, "setContactMessageRead");
  }
}

export async function deleteContactMessage(idInput: string): Promise<ActionResult> {
  try {
    const actor = await requirePermission("messages.manage");
    const id = idSchema.parse(idInput);
    await withAudit(actorOf(actor), async (tx, audit) => {
      // The record keeps only the id: the message's personal data is not copied into the log.
      await tx.contactMessage.delete({ where: { id } });
      audit({ action: "contact_message.deleted", targetType: "contact_message", targetId: id });
    });
    invalidate({ entity: "contactMessage" });
    return ok();
  } catch (error) {
    return toActionFailure(error, "deleteContactMessage");
  }
}
