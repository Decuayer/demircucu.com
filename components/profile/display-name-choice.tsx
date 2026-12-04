"use client";

import type { DisplayNamePreference } from "@prisma/client";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { getPublicDisplayName } from "@/lib/users/display-name";

const OPTIONS: { value: DisplayNamePreference; key: "fullName" | "username" }[] = [
  { value: "FULL_NAME", key: "fullName" },
  { value: "USERNAME", key: "username" },
];

/**
 * Full name or username in public, with a live preview of what comments will show. Native
 * radio inputs in a fieldset (keyboard and screen readers for free).
 */
export function DisplayNameChoice({
  value,
  onChange,
  name,
  username,
}: {
  value: DisplayNamePreference;
  onChange: (value: DisplayNamePreference) => void;
  name: string;
  username: string;
}) {
  const t = useTranslations("profile.displayName");
  const preview = (preference: DisplayNamePreference) =>
    getPublicDisplayName({
      name,
      username: username.trim().toLowerCase() || null,
      displayNamePreference: preference,
    }) ?? "—";

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{t("legend")}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {OPTIONS.map((option) => (
          <label
            key={option.value}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              value === option.value
                ? "border-primary bg-accent/40"
                : "border-border hover:bg-accent/20",
            )}
          >
            <input
              type="radio"
              name="displayNamePreference"
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="mt-1 accent-primary"
            />
            <span className="min-w-0">
              <span className="block font-medium">{t(option.key)}</span>
              <span className="block truncate text-muted-foreground">{preview(option.value)}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {t("preview", { name: preview(value) })}
      </p>
    </fieldset>
  );
}
