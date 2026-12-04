"use client";

import type { DisplayNamePreference } from "@prisma/client";
import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { User } from "lucide-react";
import { ReadyFieldset } from "@/components/ready-fieldset";
import { FormAlert, IconField, SubmitButton, useFieldErrors } from "@/components/auth/form-parts";
import { UsernameField } from "@/components/profile/username-field";
import { DisplayNameChoice } from "@/components/profile/display-name-choice";
import { completeOnboarding } from "@/app/actions/onboarding";
import { resumeOnboardedSession } from "@/app/actions/profile";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { navigateTo } from "@/lib/react/navigate";

export function OnboardingForm({
  next,
  proposedUsername,
  name: initialName,
  nameFromProvider,
  displayNamePreference,
}: {
  next: string;
  proposedUsername: string;
  name: string;
  nameFromProvider: boolean;
  displayNamePreference: DisplayNamePreference;
}) {
  const t = useTranslations("onboarding");
  const ta = useTranslations("auth");
  const errorMessage = useActionErrorMessage();
  const fields = useFieldErrors();
  const [username, setUsername] = useState(proposedUsername);
  const [name, setName] = useState(initialName);
  const [preference, setPreference] = useState(displayNamePreference);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    fields.set({});
    startTransition(async () => {
      const res = await completeOnboarding({ username, name, displayNamePreference: preference });
      if (res.error) {
        fields.set(res.fieldErrors);
        setError(errorMessage(res.error));
        return;
      }
      // A full load: the header and every cached shell pick up the new session token.
      navigateTo(next);
    });
  };

  return (
    <>
      {error && <FormAlert tone="error">{error}</FormAlert>}
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <ReadyFieldset className="space-y-5">
          <UsernameField
            value={username}
            onChange={setUsername}
            error={fields.message("username")}
          />
          <div className="space-y-1">
            <IconField
              id="name"
              label={ta("name")}
              icon={User}
              autoComplete="name"
              maxLength={80}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={ta("placeholders.name")}
              error={fields.message("name")}
              aria-describedby={nameFromProvider ? "name-hint" : undefined}
            />
            {nameFromProvider && (
              <p id="name-hint" className="text-xs text-muted-foreground">
                {t("nameHint")}
              </p>
            )}
          </div>
          <DisplayNameChoice
            value={preference}
            onChange={setPreference}
            name={name}
            username={username}
          />
          <SubmitButton pending={pending}>{t("submit")}</SubmitButton>
        </ReadyFieldset>
      </form>
    </>
  );
}

/** Writes the missing session claim, then continues where the user was going. */
export function ResumeSession({ next }: { next: string }) {
  const t = useTranslations("onboarding");
  useEffect(() => {
    void resumeOnboardedSession().finally(() => navigateTo(next));
  }, [next]);
  return (
    <p role="status" className="text-center text-sm text-muted-foreground">
      {t("resuming")}
    </p>
  );
}
