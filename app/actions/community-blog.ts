"use server";

import { z } from "zod";
import { requirePermission, requireUser } from "@/lib/auth/guards";
import { ok, toActionFailure, type ActionResult } from "@/lib/actions/result";
import { id as idSchema } from "@/lib/validation/common";
import * as community from "@/lib/blog/community";
import { QuotaError } from "@/lib/quota/errors";
import { signalQuotaExceeded } from "@/lib/notifications/signals";

/**
 * Community posts: thin actions (authentication, input parsing, the service call). Writing needs
 * a signed-in user with a confirmed e-mail, finished onboarding and no ban; reviewing needs
 * `blog.review`, republishing `content.manage`.
 */
const writer = () => requireUser({ emailVerified: true, onboarded: true });

export async function createCommunityDraft(
  language: unknown,
  input: unknown,
): Promise<ActionResult<{ id: string; slug: string }>> {
  try {
    const author = await writer();
    const post = await community.createDraft(author, language, z.object({}).loose().parse(input));
    return ok({ id: post.id, slug: post.slug });
  } catch (error) {
    return toActionFailure(error, "createCommunityDraft");
  }
}

export async function saveCommunityDraft(postId: unknown, input: unknown): Promise<ActionResult> {
  try {
    const author = await writer();
    await community.saveDraft(author, idSchema.parse(postId), z.object({}).loose().parse(input));
    return ok();
  } catch (error) {
    return toActionFailure(error, "saveCommunityDraft");
  }
}

export async function submitCommunityPost(postId: unknown): Promise<ActionResult> {
  try {
    const author = await writer();
    try {
      await community.submitPost(author, idSchema.parse(postId));
    } catch (error) {
      if (error instanceof QuotaError) await signalQuotaExceeded(author.id, error.code);
      throw error;
    }
    return ok();
  } catch (error) {
    return toActionFailure(error, "submitCommunityPost");
  }
}

export async function withdrawCommunityPost(postId: unknown): Promise<ActionResult> {
  try {
    await community.withdrawPost(await writer(), idSchema.parse(postId));
    return ok();
  } catch (error) {
    return toActionFailure(error, "withdrawCommunityPost");
  }
}

/** Deleting one's own post needs no finished onboarding: only a signed-in, not banned author. */
export async function deleteCommunityPost(postId: unknown): Promise<ActionResult> {
  try {
    await community.deleteOwnPost(await requireUser(), idSchema.parse(postId));
    return ok();
  } catch (error) {
    return toActionFailure(error, "deleteCommunityPost");
  }
}

export async function startPostRevision(
  postId: unknown,
): Promise<ActionResult<{ revisionId: string }>> {
  try {
    const revision = await community.startRevision(await writer(), idSchema.parse(postId));
    return ok({ revisionId: revision.id });
  } catch (error) {
    return toActionFailure(error, "startPostRevision");
  }
}

export async function savePostRevision(revisionId: unknown, input: unknown): Promise<ActionResult> {
  try {
    await community.saveRevision(
      await writer(),
      idSchema.parse(revisionId),
      z.object({}).loose().parse(input),
    );
    return ok();
  } catch (error) {
    return toActionFailure(error, "savePostRevision");
  }
}

export async function submitPostRevision(revisionId: unknown): Promise<ActionResult> {
  try {
    const author = await writer();
    try {
      await community.submitRevision(author, idSchema.parse(revisionId));
    } catch (error) {
      if (error instanceof QuotaError) await signalQuotaExceeded(author.id, error.code);
      throw error;
    }
    return ok();
  } catch (error) {
    return toActionFailure(error, "submitPostRevision");
  }
}

export async function withdrawPostRevision(revisionId: unknown): Promise<ActionResult> {
  try {
    await community.withdrawRevision(await writer(), idSchema.parse(revisionId));
    return ok();
  } catch (error) {
    return toActionFailure(error, "withdrawPostRevision");
  }
}

const postDecision = z.enum(["approve", "requestChanges", "reject", "archive", "republish"]);
const revisionDecision = z.enum(["approve", "requestChanges", "reject"]);

export async function reviewCommunityPost(
  postId: unknown,
  decision: unknown,
  note?: unknown,
): Promise<ActionResult> {
  try {
    const action = postDecision.parse(decision);
    const reviewer = await requirePermission(
      action === "republish" ? "content.manage" : "blog.review",
    );
    await community.reviewPost(
      reviewer,
      idSchema.parse(postId),
      action,
      z.string().max(2000).optional().parse(note),
    );
    return ok();
  } catch (error) {
    return toActionFailure(error, "reviewCommunityPost");
  }
}

export async function reviewPostRevision(
  revisionId: unknown,
  decision: unknown,
  note?: unknown,
): Promise<ActionResult> {
  try {
    const reviewer = await requirePermission("blog.review");
    await community.reviewRevision(
      reviewer,
      idSchema.parse(revisionId),
      revisionDecision.parse(decision),
      z.string().max(2000).optional().parse(note),
    );
    return ok();
  } catch (error) {
    return toActionFailure(error, "reviewPostRevision");
  }
}
