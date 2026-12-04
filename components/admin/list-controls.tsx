import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Server-side list controls for the admin lists: a GET form (works before JavaScript, keeps the
 * whole state in the URL) and page links that keep the other parameters.
 */

export type Query = Record<string, string | string[] | undefined>;

/** The first value of a query parameter. */
export function param(query: Query, key: string): string | undefined {
  const value = query[key];
  return Array.isArray(value) ? value[0] : value || undefined;
}

export function withParams(query: Query, changes: Record<string, string | number | null>) {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first) next.set(key, first);
  }
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === "") next.delete(key);
    else next.set(key, String(value));
  }
  return Object.fromEntries(next.entries());
}

export async function SearchForm({
  label,
  q,
  hideSearch = false,
  children,
}: {
  label: string;
  q?: string;
  /** Filters only (no text search). */
  hideSearch?: boolean;
  /** Filter selects; their `name` is the query parameter. */
  children?: ReactNode;
}) {
  const t = await getTranslations("adminLists");
  return (
    <form role="search" aria-label={label} method="get" className="flex flex-wrap items-end gap-3">
      {!hideSearch && (
        <div className="min-w-48 flex-1 space-y-1">
          <label htmlFor="list-q" className="text-sm font-medium">
            {t("search")}
          </label>
          <div className="relative">
            <Search
              aria-hidden
              className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              id="list-q"
              name="q"
              type="search"
              defaultValue={q}
              placeholder={t("searchPlaceholder")}
              className="h-9 w-full rounded-md border border-input bg-background pr-3 pl-9 text-sm"
            />
          </div>
        </div>
      )}
      {children}
      <button type="submit" className={buttonVariants({ size: "sm", className: "h-9" })}>
        {t("apply")}
      </button>
    </form>
  );
}

export function FilterSelect({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value?: string;
  options: { value: string; label: string }[];
}) {
  const id = `filter-${name}`;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        name={name}
        defaultValue={value ?? ""}
        className="block h-9 rounded-md border border-input bg-background px-2 text-sm"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export async function Pagination({
  pathname,
  query,
  page,
  pageSize,
  total,
}: {
  pathname: string;
  query: Query;
  page: number;
  pageSize: number;
  total: number;
}) {
  const t = await getTranslations("adminLists");
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const link = (target: number) => ({
    pathname,
    query: withParams(query, { page: target === 1 ? null : target }),
  });
  const disabled = "pointer-events-none opacity-50";
  return (
    <nav
      aria-label={t("pagination")}
      className="flex flex-wrap items-center justify-between gap-3 text-sm"
    >
      <p className="text-muted-foreground" aria-live="polite">
        {t("summary", { total, page, pages })}
      </p>
      <div className="flex gap-2">
        <Link
          href={link(page - 1)}
          aria-disabled={page <= 1 || undefined}
          tabIndex={page <= 1 ? -1 : undefined}
          className={cn(buttonVariants({ size: "sm", variant: "outline" }), page <= 1 && disabled)}
        >
          <ChevronLeft aria-hidden className="mr-1 h-4 w-4" />
          {t("previous")}
        </Link>
        <Link
          href={link(page + 1)}
          aria-disabled={page >= pages || undefined}
          tabIndex={page >= pages ? -1 : undefined}
          className={cn(
            buttonVariants({ size: "sm", variant: "outline" }),
            page >= pages && disabled,
          )}
        >
          {t("next")}
          <ChevronRight aria-hidden className="ml-1 h-4 w-4" />
        </Link>
      </div>
    </nav>
  );
}
