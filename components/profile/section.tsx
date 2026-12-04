import { Skeleton } from "@/components/ui/skeleton";
import type { ReactNode } from "react";

/** One independently saved block of a profile section. */
export function SettingsBlock({
  title,
  description,
  tone = "default",
  children,
}: {
  title: string;
  description?: string;
  tone?: "default" | "danger";
  children: ReactNode;
}) {
  return (
    <section
      className={
        tone === "danger"
          ? "space-y-4 rounded-xl border border-destructive/40 bg-destructive/5 p-4 sm:p-6"
          : "space-y-4 rounded-xl border border-border/50 bg-card/50 p-4 sm:p-6"
      }
    >
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** Placeholder while a section loads. */
export function SectionSkeleton() {
  return (
    <div className="space-y-4 rounded-xl border border-border/50 p-4 sm:p-6" aria-hidden>
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-4 w-72" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-9 w-full" />
    </div>
  );
}
