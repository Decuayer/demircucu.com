import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Empty result (phase 9): a short title, one sentence and, when there is one, the way out (clear
 * the filter, see all skills). Used where a list or a page can legitimately be empty, instead of a
 * bare line of grey text. `role="status"`: a filter that empties the list is announced.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      data-testid="empty-state"
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center",
        className,
      )}
    >
      <span
        aria-hidden
        className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground"
      >
        <Icon className="h-6 w-6" />
      </span>
      <p className="text-h4">{title}</p>
      {description && <p className="max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
