/**
 * Audit action catalog (G7): dotted `<subject>.<verb>` keys. Every audit record uses one of
 * these; docs/audit-log.md lists them with their meaning.
 */
export const AUDIT_ACTIONS = [
  // Access
  "auth.access_denied",
  // Content (admin)
  "project.created",
  "project.updated",
  "project.deleted",
  "project.flags_updated",
  "project.moved",
  "experience.created",
  "experience.updated",
  "experience.deleted",
  "blog_post.created",
  "blog_post.updated",
  "blog_post.deleted",
  "tag.created",
  "tag.updated",
  "tag.reordered",
  "tag.alias_added",
  "tag.alias_removed",
  "tag.merged",
  "tag.deleted",
  // Moderation
  "comment.hidden",
  "comment.shown",
  "comment.deleted",
  "contact_message.marked_read",
  "contact_message.marked_unread",
  "contact_message.deleted",
  // Media
  "media.uploaded",
  "media.deleted",
  "media.github_unused_deleted",
  // Settings and jobs
  "settings.site_updated",
  "settings.github_sync_updated",
  "github_sync.started",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** What an audit record is about (`targetType`). */
export const AUDIT_TARGETS = [
  "project",
  "experience",
  "blog_post",
  "tag",
  "comment",
  "contact_message",
  "media_file",
  "site_settings",
  "github_sync",
  "permission",
] as const;

export type AuditTarget = (typeof AUDIT_TARGETS)[number];
