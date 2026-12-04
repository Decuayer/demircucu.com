import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, UserRound } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { adminGetUser } from "@/lib/data/admin";
import { isBanned, isOnboarded } from "@/lib/auth/account";
import { formatDate } from "@/lib/format-date";
import { mediaUrl } from "@/lib/media/url";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/admin/page-header";
import { AuditTable } from "@/components/admin/audit-table";
import {
  BanForm,
  DeleteUserForm,
  ProfileEditForm,
  RoleForm,
} from "@/components/admin/users/user-actions";

const MB = 1024 * 1024;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border/50 bg-card/50 p-4 sm:p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** One user (G4): profile, sign-in methods, posts, comments, quota, actions and audit timeline. */
export default async function AdminUserPage({ params }: PageProps<"/[locale]/admin/users/[id]">) {
  const { locale, id } = await params;
  const detail = await adminGetUser(id);
  if (!detail) notFound();
  const { profile, posts, comments, quota, history } = detail;
  const t = await getTranslations({ locale, namespace: "adminUsers" });
  const tp = await getTranslations({ locale, namespace: "myPosts" });
  const banned = isBanned(profile);
  const label = profile.username ? `@${profile.username}` : profile.email;
  const date = (value: Date | null) => (value ? formatDate(value, locale) : "—");

  return (
    <div className="space-y-6">
      <Link
        href="/admin/users"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" />
        {t("back")}
      </Link>
      <PageHeader title={profile.name ?? label} description={profile.email} icon={UserRound} />

      <Section title={t("overview")}>
        <div className="flex flex-wrap items-start gap-4">
          {mediaUrl(profile.avatarPath) && (
            // eslint-disable-next-line @next/next/no-img-element -- a small admin thumbnail
            <img
              src={mediaUrl(profile.avatarPath) ?? ""}
              alt=""
              className="h-16 w-16 rounded-full object-cover"
            />
          )}
          <dl className="grid flex-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">{t("username")}</dt>
              <dd>{profile.username ? `@${profile.username}` : "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("role")}</dt>
              <dd>{t(`roles.${profile.role}`)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("providers.label")}</dt>
              <dd>{profile.authProviders.join(", ") || "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("emailVerified")}</dt>
              <dd>{date(profile.emailVerifiedAt)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("joined")}</dt>
              <dd>{date(profile.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("lastSignIn")}</dt>
              <dd>{date(profile.lastSignInAt)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("onboarding")}</dt>
              <dd>
                {isOnboarded(profile)
                  ? date(profile.onboardingCompletedAt)
                  : t("statuses.onboardingIncomplete")}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t("status")}</dt>
              <dd>
                {banned ? (
                  <span className="space-y-1">
                    <Badge variant="destructive">{t("statuses.banned")}</Badge>
                    <span className="block text-xs">
                      {profile.bannedUntil
                        ? t("bannedUntil", { date: date(profile.bannedUntil) })
                        : t("permanent")}
                      {profile.banReason ? ` · ${profile.banReason}` : ""}
                    </span>
                  </span>
                ) : (
                  <Badge variant="secondary">{t("statuses.active")}</Badge>
                )}
              </dd>
            </div>
          </dl>
        </div>
      </Section>

      <Section title={t("editProfile")}>
        <ProfileEditForm
          userId={profile.id}
          hasAvatar={profile.avatarPath !== null}
          initial={{
            name: profile.name ?? "",
            username: profile.username ?? "",
            bio: profile.bio ?? "",
            displayNamePreference: profile.displayNamePreference,
          }}
        />
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={banned ? t("unban") : t("ban")}>
          <BanForm userId={profile.id} banned={banned} />
        </Section>
        <Section title={t("role")}>
          <RoleForm userId={profile.id} role={profile.role} />
        </Section>
      </div>

      <Section title={t("quota")}>
        <p className="text-sm">
          {t("quotaLine", {
            images: quota.imagesToday,
            imageLimit: quota.limits.dailyImageCount,
            stored: (quota.storedBytes / MB).toFixed(1),
            storageLimit: (quota.limits.storageQuotaBytes / MB).toFixed(0),
          })}
        </p>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title={t("posts")}>
          {posts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noPosts")}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {posts.map((post) => (
                <li key={post.id} className="flex flex-wrap items-center gap-2">
                  <Link
                    href={
                      post.kind === "COMMUNITY"
                        ? `/admin/blog/review/${post.id}`
                        : `/admin/blog/${post.id}/edit`
                    }
                    className="text-link hover:underline"
                  >
                    {post.titleTr || post.titleEn || post.slug}
                  </Link>
                  <Badge variant="outline">{tp(`status.${post.status}`)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title={t("comments")}>
          {comments.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("noComments")}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {comments.map((comment) => (
                <li key={comment.id} className="space-y-1">
                  <p className="line-clamp-2">{comment.content}</p>
                  <p className="text-xs text-muted-foreground">
                    {date(comment.createdAt)} · /blog/{comment.post.slug}
                    {comment.hidden ? ` · ${t("hidden")}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title={t("history")}>
        <AuditTable rows={history} locale={locale} caption={t("history")} />
      </Section>

      <section className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">{t("delete")}</h2>
        <DeleteUserForm userId={profile.id} label={label} />
      </section>
    </div>
  );
}
