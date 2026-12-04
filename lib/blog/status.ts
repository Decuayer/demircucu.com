import type { BlogPostStatus, RevisionStatus } from "@prisma/client";

/**
 * The community post lifecycle (docs/community-blog.md): every allowed transition, in one place.
 * Services ask `postTransition` / `revisionTransition`; anything not listed is refused.
 *
 * `by`: who may do it. "author" is the post's own author; "reviewer" needs `blog.review`
 * (MODERATOR, ADMIN); "admin" needs `content.manage` (ADMIN).
 */
export type Actor = "author" | "reviewer" | "admin";

export const POST_ACTIONS = [
  "submit",
  "withdraw",
  "approve",
  "requestChanges",
  "reject",
  "archive",
  "republish",
] as const;
export type PostAction = (typeof POST_ACTIONS)[number];

export const POST_TRANSITIONS: Readonly<
  Record<PostAction, { from: readonly BlogPostStatus[]; to: BlogPostStatus; by: Actor }>
> = {
  submit: { from: ["DRAFT", "CHANGES_REQUESTED", "REJECTED"], to: "PENDING_REVIEW", by: "author" },
  withdraw: { from: ["PENDING_REVIEW"], to: "DRAFT", by: "author" },
  approve: { from: ["PENDING_REVIEW"], to: "PUBLISHED", by: "reviewer" },
  requestChanges: { from: ["PENDING_REVIEW"], to: "CHANGES_REQUESTED", by: "reviewer" },
  reject: { from: ["PENDING_REVIEW"], to: "REJECTED", by: "reviewer" },
  archive: { from: ["PUBLISHED"], to: "ARCHIVED", by: "reviewer" },
  republish: { from: ["ARCHIVED"], to: "PUBLISHED", by: "admin" },
};

/** Statuses in which the author edits the post itself (a PUBLISHED post is edited by revision). */
export const AUTHOR_EDITABLE: readonly BlogPostStatus[] = [
  "DRAFT",
  "CHANGES_REQUESTED",
  "REJECTED",
];

export const REVISION_ACTIONS = [
  "submit",
  "withdraw",
  "approve",
  "requestChanges",
  "reject",
  "supersede",
] as const;
export type RevisionAction = (typeof REVISION_ACTIONS)[number];

export const REVISION_TRANSITIONS: Readonly<
  Record<
    RevisionAction,
    { from: readonly RevisionStatus[]; to: RevisionStatus; by: Actor | "system" }
  >
> = {
  submit: { from: ["DRAFT", "CHANGES_REQUESTED"], to: "PENDING_REVIEW", by: "author" },
  withdraw: { from: ["PENDING_REVIEW"], to: "DRAFT", by: "author" },
  approve: { from: ["PENDING_REVIEW"], to: "APPROVED", by: "reviewer" },
  requestChanges: { from: ["PENDING_REVIEW"], to: "CHANGES_REQUESTED", by: "reviewer" },
  reject: { from: ["PENDING_REVIEW"], to: "REJECTED", by: "reviewer" },
  supersede: {
    from: ["DRAFT", "PENDING_REVIEW", "CHANGES_REQUESTED"],
    to: "SUPERSEDED",
    by: "system",
  },
};

/** A revision that is still being worked on or reviewed (at most one per post). */
export const OPEN_REVISION: readonly RevisionStatus[] = [
  "DRAFT",
  "PENDING_REVIEW",
  "CHANGES_REQUESTED",
];
export const AUTHOR_EDITABLE_REVISION: readonly RevisionStatus[] = ["DRAFT", "CHANGES_REQUESTED"];

/** The target status, or null when the action is not allowed from `from`. */
export function postTransition(action: PostAction, from: BlogPostStatus): BlogPostStatus | null {
  const rule = POST_TRANSITIONS[action];
  return rule.from.includes(from) ? rule.to : null;
}

export function revisionTransition(
  action: RevisionAction,
  from: RevisionStatus,
): RevisionStatus | null {
  const rule = REVISION_TRANSITIONS[action];
  return rule.from.includes(from) ? rule.to : null;
}
