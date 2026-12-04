import type { Profile } from "@prisma/client";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { mediaUrl } from "@/lib/media/url";
import { displayInitial, getPublicDisplayName } from "@/lib/users/display-name";
import { formatDate } from "@/lib/i18n-utils";

/** Who is signed in: avatar, public name, @username, role and since when (G10). */
export async function IdentityCard({ user, locale }: { user: Profile; locale: string }) {
  const t = await getTranslations({ locale, namespace: "profile" });
  const displayName = getPublicDisplayName(user) ?? user.email;
  const avatar = mediaUrl(user.avatarPath);
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border/50 bg-card/50 p-4 sm:p-6">
      <span className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-2xl font-semibold text-link">
        {avatar ? (
          <Image
            src={avatar}
            alt={t("avatar.alt", { name: displayName })}
            fill
            sizes="64px"
            className="object-cover"
          />
        ) : (
          <span aria-hidden>{displayInitial(displayName) ?? "?"}</span>
        )}
      </span>
      <div className="min-w-0 space-y-1">
        <h1 className="truncate text-xl font-bold sm:text-2xl" data-testid="profile-display-name">
          {displayName}
        </h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {user.username && <span className="truncate">@{user.username}</span>}
          <Badge variant="outline">{t(`roles.${user.role}`)}</Badge>
          <span>{t("joined", { date: formatDate(user.createdAt) })}</span>
        </p>
      </div>
    </div>
  );
}
