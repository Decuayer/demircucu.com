"use client";

import { ReadyFieldset } from "@/components/ready-fieldset";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { updatePassword } from "@/app/actions/auth";
import { PASSWORD_MIN_LENGTH } from "@/lib/validation/password-rules";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { FormAlert, IconField, SubmitButton, useFieldErrors } from "@/components/auth/form-parts";

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const fields = useFieldErrors();
  const [pending, startTransition] = useTransition();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    fields.set({});
    startTransition(async () => {
      const res = await updatePassword({
        password: form.get("password"),
        confirmPassword: form.get("confirmPassword"),
      });
      if (res.error) {
        setExpired(res.error === "unauthenticated");
        fields.set(res.fieldErrors);
        setError(res.error === "unauthenticated" ? t("resetLinkExpired") : errorMessage(res.error));
        return;
      }
      router.push("/");
      router.refresh();
    });
  };

  return (
    <>
      {error && <FormAlert tone="error">{error}</FormAlert>}
      {expired ? (
        <div className="text-center text-sm">
          <Link href="/auth/forgot-password" className="text-link hover:underline">
            {t("requestNewLink")}
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <ReadyFieldset className="space-y-4">
            <IconField
              id="password"
              label={t("newPassword")}
              icon={Lock}
              type="password"
              autoComplete="new-password"
              minLength={PASSWORD_MIN_LENGTH}
              required
              placeholder={t("placeholders.newPassword", { min: PASSWORD_MIN_LENGTH })}
              aria-describedby="password-requirements"
              error={fields.message("password")}
            />
            <p id="password-requirements" className="text-xs text-muted-foreground">
              {t("passwordRequirements", { min: PASSWORD_MIN_LENGTH })}
            </p>
            <IconField
              id="confirmPassword"
              label={t("confirmPassword")}
              icon={Lock}
              type="password"
              autoComplete="new-password"
              required
              placeholder={t("placeholders.confirmPassword")}
              error={fields.message("confirmPassword")}
            />
            <SubmitButton pending={pending}>{t("savePassword")}</SubmitButton>
          </ReadyFieldset>
        </form>
      )}
    </>
  );
}
