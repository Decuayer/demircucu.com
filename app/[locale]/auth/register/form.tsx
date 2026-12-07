"use client";

import { ReadyFieldset } from "@/components/ready-fieldset";
import { type ReactNode, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Lock, Mail, User } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { signUp } from "@/app/actions/auth";
import { PASSWORD_MIN_LENGTH } from "@/lib/validation/password-rules";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { FormAlert, IconField, SubmitButton, useFieldErrors } from "@/components/auth/form-parts";
import { PENDING_EMAIL_KEY } from "@/components/auth/pending-email";

export function RegisterForm({ social }: { social?: ReactNode }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [error, setError] = useState<string | null>(null);
  const fields = useFieldErrors();
  const [pending, startTransition] = useTransition();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    setError(null);
    fields.set({});
    startTransition(async () => {
      const res = await signUp(
        {
          name: form.get("name"),
          email,
          password: form.get("password"),
          confirmPassword: form.get("confirmPassword"),
        },
        locale,
      );
      if (res.error) {
        fields.set(res.fieldErrors);
        setError(errorMessage(res.error));
        return;
      }
      if (res.needsConfirmation) {
        try {
          sessionStorage.setItem(PENDING_EMAIL_KEY, email);
        } catch {
          // Storage unavailable (private mode): the page asks for the address instead.
        }
        router.push("/auth/check-email");
      } else {
        router.push("/");
        router.refresh();
      }
    });
  };

  return (
    <>
      {error && <FormAlert tone="error">{error}</FormAlert>}
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <ReadyFieldset className="space-y-4">
          <IconField
            id="name"
            label={t("name")}
            icon={User}
            autoComplete="name"
            maxLength={80}
            required
            placeholder={t("placeholders.name")}
            error={fields.message("name")}
          />
          <IconField
            id="email"
            label={t("email")}
            icon={Mail}
            type="email"
            autoComplete="email"
            required
            placeholder={t("placeholders.email")}
            error={fields.message("email")}
          />
          <IconField
            id="password"
            label={t("password")}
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
          <SubmitButton pending={pending}>{t("registerButton")}</SubmitButton>
        </ReadyFieldset>
      </form>
      {social}
      <div className="text-center text-sm text-muted-foreground">
        {t("hasAccount")}{" "}
        <Link href="/auth/login" className="font-medium text-link hover:underline">
          {t("loginButton")}
        </Link>
      </div>
    </>
  );
}
