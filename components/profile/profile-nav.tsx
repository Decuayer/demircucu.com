"use client";

import { useTranslations } from "next-intl";
import {
  Bell,
  Heart,
  KeyRound,
  PenLine,
  ShieldCheck,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export const PROFILE_SECTIONS = [
  { key: "profile", href: "/profile", icon: UserRound },
  { key: "account", href: "/profile/account", icon: KeyRound },
  { key: "posts", href: "/profile/posts", icon: PenLine },
  { key: "activity", href: "/profile/activity", icon: Heart },
  { key: "notifications", href: "/profile/notifications", icon: Bell },
  { key: "security", href: "/profile/security", icon: ShieldCheck },
  { key: "danger", href: "/profile/danger", icon: TriangleAlert },
] as const;

/**
 * Section menu: a sticky list on the left on wide screens, a horizontally scrolling row of tabs
 * on phones (scrolls inside itself; the page never scrolls sideways). Each section is its own
 * route, so deep links and the back button work.
 */
export function ProfileNav() {
  const t = useTranslations("profile");
  const pathname = usePathname();
  return (
    <nav aria-label={t("sectionsLabel")} className="lg:sticky lg:top-24">
      <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0">
        {PROFILE_SECTIONS.map((section) => {
          // A section stays marked on its sub-pages (the editor under My posts).
          const active =
            pathname === section.href ||
            (section.href !== "/profile" && pathname.startsWith(`${section.href}/`));
          const Icon = section.icon;
          return (
            <li key={section.key} className="shrink-0">
              <Link
                href={section.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  active
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                  section.key === "danger" &&
                    !active &&
                    "text-destructive/80 hover:text-destructive",
                )}
              >
                <Icon aria-hidden className="h-4 w-4" />
                {t(`sections.${section.key}`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
