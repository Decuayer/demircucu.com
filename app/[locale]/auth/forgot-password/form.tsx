"use client";

import { ReadyFieldset } from "@/components/ready-fieldset";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Mail } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { requestPasswordReset } from "@/app/actions/auth";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { FormAlert, IconField, SubmitButton, useFieldErrors } from "@/components/auth/form-parts";

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const errorMessage = useActionErrorMessage();
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const fields = useFieldErrors();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    fields.set({});
    startTransition(async () => {
      const res = await requestPasswordReset({ email: form.get("email") }, locale);
      // Same message whether or not the address has an account.
      fields.set(res.error ? res.fieldErrors : {});
      setMessage(
        res.error
          ? { tone: "error", text: errorMessage(res.error) }
          : { tone: "success", text: t("resetEmailSent") },
      );
    });
  };

  return (
    <>
      {message && <FormAlert tone={message.tone}>{message.text}</FormAlert>}
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <ReadyFieldset className="space-y-4">
          <IconField
            id="email"
            label={t("email")}
            icon={Mail}
            type="email"
            autoComplete="email"
            placeholder={t("placeholders.email")}
            error={fields.message("email")}
            required
          />
          <SubmitButton pending={pending}>{t("sendResetLink")}</SubmitButton>
        </ReadyFieldset>
      </form>
      <div className="text-center text-sm">
        <Link href="/auth/login" className="text-link hover:underline">
          {t("backToLogin")}
        </Link>
      </div>
    </>
  );
}
