"use client";

import type { ReactNode } from "react";
import { UnsavedChangesProvider } from "@/components/admin/unsaved-changes";

/** Unsaved-changes guard for the profile forms (same behaviour as the admin forms). */
export function ProfileClientShell({ children }: { children: ReactNode }) {
  return (
    <UnsavedChangesProvider>
      <div className="min-w-0 space-y-6">{children}</div>
    </UnsavedChangesProvider>
  );
}
