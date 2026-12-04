import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Title row of an admin page (same look as the existing admin pages). */
export function PageHeader({
  title,
  description,
  icon: Icon,
  actions,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="space-y-1">
        <h1 className="flex items-center gap-3 text-2xl font-bold">
          {Icon && <Icon aria-hidden className="h-6 w-6 text-link" />}
          {title}
        </h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
