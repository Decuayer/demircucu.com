import { connection } from "next/server";
import { getDashboard } from "@/lib/analytics/queries";
import { parseRange, toDay } from "@/lib/analytics/range";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { redirect } from "@/i18n/navigation";
import DashboardClient from "./dashboard-client";

export default async function AdminDashboardPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin">) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  // The dashboard is analytics; a moderator starts at the review queue.
  const user = await getCurrentUser();
  if (!user || !hasPermission(user.role, "analytics.view")) {
    return redirect({ href: "/admin/blog/review", locale });
  }
  // Ranges are relative to the request time.
  await connection();
  const now = new Date();
  const range = parseRange(query, now);
  const data = await getDashboard(range, locale === "en" ? "en" : "tr");
  return <DashboardClient data={data} range={range} today={toDay(now)} />;
}
