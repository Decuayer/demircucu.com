"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AtSign } from "lucide-react";
import { IconField } from "@/components/auth/form-parts";
import { USERNAME_MAX } from "@/lib/users/username-rules";

export type UsernameStatus =
  "idle" | "current" | "checking" | "available" | "taken" | "reserved" | "invalid" | "rateLimited";

/** Debounce of the live check: one request after the user stops typing. */
export const USERNAME_CHECK_DELAY_MS = 400;

async function check(username: string, signal: AbortSignal): Promise<UsernameStatus> {
  const response = await fetch(
    `/api/username/availability?${new URLSearchParams({ username }).toString()}`,
    { signal, headers: { accept: "application/json" } },
  );
  if (response.status === 429) return "rateLimited";
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok || typeof body !== "object" || body === null) return "invalid";
  if ("available" in body && body.available === true) return "available";
  if ("reason" in body && (body.reason === "taken" || body.reason === "reserved"))
    return body.reason;
  return "invalid";
}

/**
 * Username input with a live, debounced availability check (`GET /api/username/availability`).
 * The server decides in the end; the status only helps while typing.
 */
export function UsernameField({
  value,
  onChange,
  current,
  error,
  describedBy,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  /** The user's own current username: shown as "current", never checked. */
  current?: string | null;
  error?: string;
  describedBy?: string;
  disabled?: boolean;
}) {
  const t = useTranslations("profile.username");
  const [result, setResult] = useState<{ for: string; status: UsernameStatus } | null>(null);
  const normalized = value.trim().toLowerCase();
  const isCurrent = Boolean(current) && normalized === current;

  useEffect(() => {
    if (!normalized || isCurrent) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      check(normalized, controller.signal)
        .then((status) => setResult({ for: normalized, status }))
        .catch(() => undefined);
    }, USERNAME_CHECK_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [normalized, isCurrent]);

  const status: UsernameStatus = !normalized
    ? "idle"
    : isCurrent
      ? "current"
      : result?.for === normalized
        ? result.status
        : "checking";
  const tone =
    status === "available" || status === "current"
      ? "text-success"
      : status === "checking" || status === "idle"
        ? "text-muted-foreground"
        : "text-destructive";

  return (
    <div className="space-y-1">
      <IconField
        id="username"
        label={t("label")}
        icon={AtSign}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={USERNAME_MAX}
        required
        placeholder={t("placeholder")}
        error={error}
        disabled={disabled}
        aria-describedby={["username-status", describedBy].filter(Boolean).join(" ")}
      />
      <p id="username-status" role="status" aria-live="polite" className={`text-xs ${tone}`}>
        {status === "idle" ? t("hint") : t(status)}
      </p>
    </div>
  );
}
