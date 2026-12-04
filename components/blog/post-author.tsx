"use client";

import { useTranslations } from "next-intl";
import { User } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { displayInitial } from "@/lib/users/display-name";
import type { PublicAuthor } from "@/lib/data/present";

/**
 * Byline of a community post: avatar and public name, linking to the author's posts
 * (`/blog?author=<username>`). An author whose account was deleted shows as such, unlinked.
 */
export function PostAuthor({
  author,
  className,
}: {
  author: PublicAuthor | null;
  className?: string;
}) {
  const t = useTranslations("blog");
  const name = author?.name ?? t("deletedAuthor");
  const avatar = (
    <Avatar aria-hidden className="h-6 w-6 border border-border/50">
      {author?.avatarUrl && <AvatarImage src={author.avatarUrl} alt="" />}
      <AvatarFallback className="bg-muted text-xs text-link">
        {displayInitial(author?.name ?? null) ?? <User className="h-3 w-3" />}
      </AvatarFallback>
    </Avatar>
  );
  const body = (
    <>
      {avatar}
      <span className="truncate">{name}</span>
    </>
  );
  const classes = `relative z-10 inline-flex min-w-0 items-center gap-2 text-sm ${className ?? ""}`;
  return author?.username ? (
    <Link
      href={{ pathname: "/blog", query: { author: author.username } }}
      className={`${classes} hover:text-link hover:underline`}
      title={t("postsBy", { name })}
    >
      {body}
    </Link>
  ) : (
    <span className={classes}>{body}</span>
  );
}

/** "TR" / "EN" badge of a post written in one language. */
export function LanguageBadge({ language }: { language: "tr" | "en" }) {
  const t = useTranslations("blog.language");
  return (
    <abbr
      title={t(language)}
      className="rounded border border-border/60 px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase no-underline"
    >
      {language}
    </abbr>
  );
}
