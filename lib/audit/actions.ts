/**
 * Audit action catalog (G7): dotted `<subject>.<verb>` keys. Every audit record uses one of
 * these; docs/audit-log.md lists them with their meaning.
 */
export const AUDIT_ACTIONS = [
  // Access and authentication
  "auth.access_denied",
  "auth.sign_up",
  "auth.login_succeeded",
  "auth.login_failed",
  "auth.logout",
  "auth.password_reset_requested",
  "auth.password_changed",
  "auth.identity_link_started",
  "auth.identity_unlinked",
  "auth.onboarding_completed",
  // Accounts
  "user.profile_updated",
  "user.username_changed",
  "user.banned",
  "user.unbanned",
  "user.role_changed",
  "user.deleted",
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
  // Community posts
  "blog_post.draft_created",
  "blog_post.draft_saved",
  "blog_post.submitted",
  "blog_post.withdrawn",
  "blog_post.approved",
  "blog_post.changes_requested",
  "blog_post.rejected",
  "blog_post.archived",
  "blog_post.republished",
  "blog_post.revision_started",
  "blog_post.revision_saved",
  "blog_post.revision_submitted",
  "blog_post.revision_withdrawn",
  "blog_post.revision_approved",
  "blog_post.revision_changes_requested",
  "blog_post.revision_rejected",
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
  "contact_message.archived",
  "contact_message.unarchived",
  // Media
  "media.uploaded",
  "media.deleted",
  "media.github_unused_deleted",
  "media.user_unused_deleted",
  // Settings and jobs
  "settings.site_updated",
  "settings.github_sync_updated",
  "settings.notification_channel_updated",
  "settings.notification_channel_tested",
  "settings.notification_channel_enabled",
  "settings.notification_channel_disabled",
  "settings.notification_channel_cleared",
  "settings.notification_preferences_updated",
  "notification.delivery_retried",
  "system.job_completed",
  "system.job_failed",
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
  "user",
  "notification_channel",
  "notification_delivery",
  "job",
] as const;

export type AuditTarget = (typeof AUDIT_TARGETS)[number];
