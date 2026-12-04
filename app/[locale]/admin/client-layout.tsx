"use client";

import { UnsavedChangesProvider } from "@/components/admin/unsaved-changes";
import { createContext, useContext, useState } from "react";
import type { Permission } from "@/lib/auth/permissions";
import { NotificationBell } from "@/components/admin/notification-bell";
import { Link, usePathname } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Briefcase,
  Code2,
  Newspaper,
  Mail,
  Menu,
  Settings,
  Shield,
  Image as ImageIcon,
  MessageSquare,
  Tags,
  BarChart3,
  Bell,
  ClipboardCheck,
  ScrollText,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useHydrated } from "@/lib/react/use-hydrated";

const adminNavItems = [
  { href: "/admin", key: "dashboard", icon: LayoutDashboard, permission: "analytics.view" },
  { href: "/admin/analytics", key: "analytics", icon: BarChart3, permission: "analytics.view" },
  { href: "/admin/experiences", key: "experiences", icon: Briefcase, permission: "content.manage" },
  { href: "/admin/projects", key: "projects", icon: Code2, permission: "content.manage" },
  { href: "/admin/blog", key: "blog", icon: Newspaper, permission: "content.manage" },
  { href: "/admin/blog/review", key: "review", icon: ClipboardCheck, permission: "blog.review" },
  { href: "/admin/tags", key: "tags", icon: Tags, permission: "content.manage" },
  { href: "/admin/media", key: "media", icon: ImageIcon, permission: "media.manage" },
  {
    href: "/admin/comments",
    key: "comments",
    icon: MessageSquare,
    permission: "comments.moderate",
  },
  { href: "/admin/contacts", key: "messages", icon: Mail, permission: "messages.manage" },
  { href: "/admin/users", key: "users", icon: Users, permission: "users.manage" },
  { href: "/admin/notifications", key: "notifications", icon: Bell, permission: "admin.access" },
  { href: "/admin/audit", key: "audit", icon: ScrollText, permission: "audit.view" },
  { href: "/admin/settings", key: "settings", icon: Settings, permission: "settings.manage" },
] as const satisfies readonly {
  href: string;
  key: string;
  icon: LucideIcon;
  permission: Permission;
}[];

type NavItem = (typeof adminNavItems)[number];

/** The nav item for a path: exact for the dashboard, otherwise the longest matching prefix. */
export function activeAdminItem(pathname: string): NavItem | undefined {
  let best: NavItem | undefined;
  for (const item of adminNavItems) {
    const match =
      item.href === "/admin"
        ? pathname === "/admin"
        : pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (match && (!best || item.href.length > best.href.length)) best = item;
  }
  return best;
}

/** The menu shows what the role may open (the pages check again). */
const PermissionsContext = createContext<readonly Permission[]>([]);

function useVisibleItems(): NavItem[] {
  const permissions = useContext(PermissionsContext);
  return adminNavItems.filter((item) => permissions.includes(item.permission));
}

function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations("admin");
  const active = activeAdminItem(usePathname());
  const items = useVisibleItems();
  return (
    <nav aria-label={t("adminNav")} className="flex-1 space-y-1 p-4">
      {items.map((item) => {
        const isActive = item === active;
        return (
          <Link
            key={item.key}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
              isActive
                ? "bg-muted text-link"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <item.icon aria-hidden className="h-4 w-4" />
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}

function PanelHeading({ bell = false }: { bell?: boolean }) {
  const t = useTranslations("admin");
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted">
        <Shield aria-hidden className="h-5 w-5 text-link" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{t("adminPanel")}</p>
        <p className="text-xs text-muted-foreground">demircucu.com</p>
      </div>
      {bell && <NotificationBell />}
    </div>
  );
}

/** Below md: a bar with the current section and a button that opens the admin menu. */
function MobileAdminBar() {
  const t = useTranslations("admin");
  const [open, setOpen] = useState(false);
  const active = activeAdminItem(usePathname());
  // A tap before the page is interactive would be lost; disabled until then, like the admin forms.
  const hydrated = useHydrated();
  return (
    <div className="sticky top-16 z-40 flex items-center gap-3 border-b border-border bg-background/95 px-4 py-2 backdrop-blur md:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          disabled={!hydrated}
          render={<Button variant="outline" size="sm" className="gap-2" />}
        >
          <Menu aria-hidden className="h-4 w-4" />
          {t("adminNav")}
        </SheetTrigger>
        <SheetContent side="left" className="w-72 p-0">
          <SheetTitle className="sr-only">{t("adminNav")}</SheetTitle>
          <div className="border-b border-border p-6">
            <PanelHeading />
          </div>
          <AdminNav onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      {active && (
        <span
          className="min-w-0 flex-1 truncate text-sm font-medium"
          data-testid="admin-current-section"
        >
          {t(active.key)}
        </span>
      )}
      <NotificationBell />
    </div>
  );
}

export default function AdminLayout({
  children,
  permissions = [],
}: {
  children: React.ReactNode;
  /** The signed-in role's permissions (lib/auth/permissions.ts). */
  permissions?: readonly Permission[];
}) {
  // The unsaved-changes guard listens on the whole document, so the site header's links are held
  // too while an admin form is dirty.
  return (
    <PermissionsContext.Provider value={permissions}>
      <UnsavedChangesProvider>
        <div className="flex min-h-[calc(100vh-4rem)]">
          <aside className="hidden w-64 flex-col border-r border-border/40 bg-card/30 md:flex">
            <div className="border-b border-border/40 p-6">
              <PanelHeading bell />
            </div>
            <AdminNav />
          </aside>

          <div className="min-w-0 flex-1">
            <MobileAdminBar />
            <div className="overflow-auto p-4 md:p-8">{children}</div>
          </div>
        </div>
      </UnsavedChangesProvider>
    </PermissionsContext.Provider>
  );
}
