import { requireUserPage } from "@/lib/auth/guards";
import { getUserActivity } from "@/lib/data/profile";
import { ActivityList } from "@/components/profile/activity-list";

export default async function ActivitySectionPage({
  params,
}: PageProps<"/[locale]/profile/activity">) {
  const { locale } = await params;
  const user = await requireUserPage(locale);
  const { likes, comments } = await getUserActivity(user.id);
  return <ActivityList likes={likes} comments={comments} />;
}
