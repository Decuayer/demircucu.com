"use client";

import { useHydrated } from "@/lib/react/use-hydrated";
import { cn } from "@/lib/utils";

/**
 * Disables every field and button inside until the page is interactive (lib/react/use-hydrated.ts),
 * so nothing typed or submitted before that is lost or sent as a GET with the fields in the URL.
 * `display: contents` by default. A form that spaces its children (`space-y-*` applies to direct
 * children) passes that class here instead, since the fields are now the fieldset's children.
 */
export function ReadyFieldset({
  className = "contents",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const hydrated = useHydrated();
  return (
    <fieldset
      disabled={!hydrated}
      aria-busy={hydrated ? undefined : true}
      data-ready={hydrated ? "true" : "false"}
      className={cn("m-0 min-w-0 border-0 p-0", className)}
    >
      {children}
    </fieldset>
  );
}
