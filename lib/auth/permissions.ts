import type { Role } from "@prisma/client";

/**
 * The one map from roles to permissions (G4). Guards check permissions, never roles, so a role
 * gains or loses a capability here only.
 *
 * MODERATOR reviews community posts and moderates comments; user management, settings and every
 * other admin capability are ADMIN only.
 */
export const PERMISSIONS = [
  "admin.access",
  "content.manage",
  "media.manage",
  "settings.manage",
  "analytics.view",
  "blog.review",
  "comments.moderate",
  "messages.manage",
  "users.manage",
  "audit.view",
  "notifications.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  USER: [],
  MODERATOR: ["admin.access", "blog.review", "comments.moderate"],
  ADMIN: PERMISSIONS,
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
