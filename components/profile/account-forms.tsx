"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { IconField, useFieldErrors } from "@/components/auth/form-parts";
import { linkProvider, unlinkProvider, updatePassword } from "@/app/actions/auth";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { PASSWORD_MIN_LENGTH } from "@/lib/validation/password-rules";
import { navigateTo } from "@/lib/react/navigate";
import type { OAuthProvider } from "@/lib/auth/providers";

export function PasswordForm() {
  const t = useTranslations("profile.account");
  const ta = useTranslations("auth");
  const errorMessage = useActionErrorMessage();
  const fields = useFieldErrors();
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    fields.set({});
    startTransition(async () => {
      const res = await updatePassword({
        password: data.get("password"),
        confirmPassword: data.get("confirmPassword"),
      });
      if (res.error) {
        fields.set(res.fieldErrors);
        toast.error(errorMessage(res.error));
        return;
      }
      form.reset();
      toast.success(t("passwordUpdated"));
    });
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <IconField
        id="password"
        label={ta("newPassword")}
        icon={Lock}
        type="password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN_LENGTH}
        required
        placeholder={ta("placeholders.newPassword", { min: PASSWORD_MIN_LENGTH })}
        error={fields.message("password")}
        aria-describedby="password-requirements"
      />
      <p id="password-requirements" className="text-xs text-muted-foreground">
        {ta("passwordRequirements", { min: PASSWORD_MIN_LENGTH })}
      </p>
      <IconField
        id="confirmPassword"
        label={ta("confirmPassword")}
        icon={Lock}
        type="password"
        autoComplete="new-password"
        required
        placeholder={ta("placeholders.confirmPassword")}
        error={fields.message("confirmPassword")}
      />
      <Button type="submit" disabled={pending} aria-busy={pending}>
        {t("updatePassword")}
      </Button>
    </form>
  );
}

/**
 * Sign-in methods of the account. Connecting goes through the provider (manual linking);
 * the last method can never be removed (the server refuses it as well).
 */
export function LinkedAccounts({
  providers,
  connected,
  hasPassword,
}: {
  providers: OAuthProvider[];
  connected: string[];
  hasPassword: boolean;
}) {
  const t = useTranslations("profile");
  const locale = useLocale();
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [busy, setBusy] = useState<OAuthProvider | null>(null);
  const [, startTransition] = useTransition();
  const methods = connected.length;

  const connect = (provider: OAuthProvider) => {
    setBusy(provider);
    startTransition(async () => {
      const res = await linkProvider(provider, locale);
      if (res.error || !res.url) {
        toast.error(errorMessage(res.error));
        setBusy(null);
        return;
      }
      navigateTo(res.url);
    });
  };

  const disconnect = (provider: OAuthProvider) => {
    setBusy(provider);
    startTransition(async () => {
      const res = await unlinkProvider(provider);
      setBusy(null);
      if (res.error) toast.error(errorMessage(res.error));
      else {
        toast.success(t("account.disconnected"));
        router.refresh();
      }
    });
  };

  return (
    <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
      {hasPassword && (
        <li className="flex items-center justify-between gap-3 p-3 text-sm">
          <span className="font-medium">{t("account.emailPassword")}</span>
          <Badge variant="outline">{t("account.connected")}</Badge>
        </li>
      )}
      {providers.map((provider) => {
        const isConnected = connected.includes(provider);
        const last = isConnected && methods <= 1;
        return (
          <li
            key={provider}
            className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm"
          >
            <span className="flex items-center gap-2">
              <span className="font-medium">{t(`providers.${provider}`)}</span>
              <span className="text-muted-foreground">
                {isConnected ? t("account.connected") : t("account.notConnected")}
              </span>
            </span>
            {isConnected ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy !== null || last}
                onClick={() => disconnect(provider)}
              >
                {t("account.disconnect")}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={busy !== null}
                onClick={() => connect(provider)}
              >
                {t("account.connect")}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
