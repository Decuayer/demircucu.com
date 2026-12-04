import { z } from "zod";
import type {
  NotificationChannelKind,
  NotificationSection,
  NotificationSeverity,
} from "@prisma/client";
import type { Permission } from "@/lib/auth/permissions";

/**
 * The notification event catalog (G6): one typed definition per event. Payloads hold ids and
 * short labels only (never message texts, e-mail addresses or other personal data); everything
 * a channel shows is looked up when it is rendered. Texts: `notifications.events.<key>` in
 * messages/*.json. Adding an event needs no migration: preferences store the key as text.
 */

export type Recipients =
  /** Staff with the section's permission (admins, moderators for blog and comments). */
  | { kind: "staff" }
  /** The author of the blog post the event is about (e-mail only). */
  | { kind: "author" };

/** Payloads are flat records of JSON primitives (stored as is in `NotificationEvent.payload`). */
export type Payload = { [key: string]: string | number | boolean };

export interface EventDefinition<Schema extends z.ZodType<Payload>> {
  section: NotificationSection;
  severity: NotificationSeverity;
  payload: Schema;
  recipients: Recipients;
  /** Channels on unless the recipient switched them off. */
  defaultChannels: readonly NotificationChannelKind[];
  /** Deep link (path under the locale) for the notification. */
  link: (payload: z.output<Schema>) => string;
  /** Values for the message texts; labels only. */
  params: (payload: z.output<Schema>) => Record<string, string | number>;
  /** Same key within the grouping window: one in-app notification with a count. */
  groupKey?: (payload: z.output<Schema>) => string;
}

export interface ResolvedEvent {
  payload: Payload;
  link: string;
  params: Record<string, string | number>;
  groupKey: string | null;
}

/** A definition plus `resolve`, which validates a stored or new payload and derives the rest. */
function define<Schema extends z.ZodType<Payload>>(definition: EventDefinition<Schema>) {
  return {
    ...definition,
    resolve(raw: unknown): ResolvedEvent {
      const payload = definition.payload.parse(raw);
      return {
        payload,
        link: definition.link(payload),
        params: definition.params(payload),
        groupKey: definition.groupKey ? definition.groupKey(payload) : null,
      };
    },
  };
}

const id = z.string().min(1).max(64);
const label = z.string().max(200);

export const SECTION_PERMISSION: Readonly<Record<NotificationSection, Permission>> = {
  MESSAGES: "messages.manage",
  COMMENTS: "comments.moderate",
  BLOG: "blog.review",
  USERS: "users.manage",
  SECURITY: "users.manage",
  SYSTEM: "settings.manage",
};

export const EVENTS = {
  "contact_message.received": define({
    section: "MESSAGES",
    severity: "INFO",
    payload: z.object({ messageId: id }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP", "EMAIL"],
    link: () => "/admin/contacts",
    params: () => ({}),
    groupKey: () => "contact_message.received",
  }),
  "comment.created": define({
    section: "COMMENTS",
    severity: "INFO",
    payload: z.object({ commentId: id, postId: id, postTitle: label }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP"],
    link: () => "/admin/comments",
    params: (p) => ({ post: p.postTitle }),
    groupKey: (p) => `comment.created:${p.postId}`,
  }),
  "blog.submitted": define({
    section: "BLOG",
    severity: "INFO",
    payload: z.object({ postId: id, title: label }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP", "EMAIL"],
    link: () => "/admin/blog/review",
    params: (p) => ({ title: p.title }),
  }),
  "blog.revision_submitted": define({
    section: "BLOG",
    severity: "INFO",
    payload: z.object({ postId: id, revisionId: id, title: label }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP", "EMAIL"],
    link: () => "/admin/blog/review",
    params: (p) => ({ title: p.title }),
  }),
  "blog.published": define({
    section: "BLOG",
    severity: "INFO",
    payload: z.object({ postId: id, slug: label, title: label }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP"],
    link: (p) => `/blog/${p.slug}`,
    params: (p) => ({ title: p.title }),
  }),
  "blog.edited_by_admin": define({
    section: "BLOG",
    severity: "INFO",
    payload: z.object({ postId: id, title: label }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP"],
    link: (p) => `/admin/blog/${p.postId}/edit`,
    params: (p) => ({ title: p.title }),
  }),
  "blog.author_status_changed": define({
    section: "BLOG",
    severity: "INFO",
    payload: z.object({
      postId: id,
      title: label,
      decision: z.enum(["approved", "changesRequested", "rejected", "archived", "republished"]),
      revision: z.boolean(),
    }),
    recipients: { kind: "author" },
    defaultChannels: ["EMAIL"],
    link: () => "/profile/posts",
    params: (p) => ({ title: p.title, decision: p.decision }),
  }),
  "user.registered": define({
    section: "USERS",
    severity: "INFO",
    payload: z.object({ userId: id, method: z.string().max(40) }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP"],
    link: (p) => `/admin/users/${p.userId}`,
    params: (p) => ({ method: p.method }),
    groupKey: () => "user.registered",
  }),
  "user.banned": define({
    section: "USERS",
    severity: "WARNING",
    payload: z.object({ userId: id, permanent: z.boolean() }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP", "EMAIL"],
    link: (p) => `/admin/users/${p.userId}`,
    params: (p) => ({ permanent: p.permanent ? 1 : 0 }),
  }),
  "user.role_changed": define({
    section: "USERS",
    severity: "WARNING",
    payload: z.object({ userId: id, role: z.enum(["USER", "MODERATOR", "ADMIN"]) }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP", "EMAIL"],
    link: (p) => `/admin/users/${p.userId}`,
    params: (p) => ({ role: p.role }),
  }),
  "security.admin_login_failed_burst": define({
    section: "SECURITY",
    severity: "CRITICAL",
    payload: z.object({ userId: id, failures: z.number().int().min(1) }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP", "EMAIL", "SMS", "WHATSAPP"],
    link: () => "/admin/audit",
    params: (p) => ({ failures: p.failures }),
  }),
  "quota.exceeded_repeatedly": define({
    section: "USERS",
    severity: "WARNING",
    payload: z.object({ userId: id, quota: z.string().max(40) }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP"],
    link: (p) => `/admin/users/${p.userId}`,
    params: (p) => ({ quota: p.quota }),
  }),
  "github_sync.failed": define({
    section: "SYSTEM",
    severity: "WARNING",
    payload: z.object({ runId: id, status: z.enum(["ERROR", "PARTIAL"]) }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP", "EMAIL"],
    link: () => "/admin/projects",
    params: (p) => ({ status: p.status }),
  }),
  "system.job_failed": define({
    section: "SYSTEM",
    severity: "CRITICAL",
    payload: z.object({ job: z.string().max(60), step: z.string().max(60) }),
    recipients: { kind: "staff" },
    defaultChannels: ["IN_APP", "EMAIL"],
    link: () => "/admin/notifications/deliveries",
    params: (p) => ({ job: p.job, step: p.step }),
  }),
} as const;

export type EventType = keyof typeof EVENTS;
export type EventPayload<T extends EventType> = z.input<(typeof EVENTS)[T]["payload"]>;

export const EVENT_TYPES: EventType[] = Object.keys(EVENTS).filter(isEventType);

export function isEventType(value: string): value is EventType {
  return Object.hasOwn(EVENTS, value);
}

export const CHANNELS: readonly NotificationChannelKind[] = ["IN_APP", "EMAIL", "SMS", "WHATSAPP"];
export const SECTIONS: readonly NotificationSection[] = [
  "MESSAGES",
  "COMMENTS",
  "BLOG",
  "USERS",
  "SECURITY",
  "SYSTEM",
];
