import { NextResponse } from "next/server";
import { authorizeRoute } from "@/lib/auth/route";
import { unreadCount } from "@/lib/notifications/inbox";

/**
 * Unread count for the bell in the admin header: light polling, only on admin pages and while
 * the tab is visible (no realtime infrastructure).
 */
export async function GET() {
  const authorization = await authorizeRoute("admin.access");
  if (!authorization.ok) return authorization.response;
  return NextResponse.json(
    { unread: await unreadCount(authorization.profile.id) },
    { headers: { "cache-control": "private, no-store" } },
  );
}
