"use client";

import type { DisplayNamePreference } from "@prisma/client";
import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { IconField, useFieldErrors } from "@/components/auth/form-parts";
import { UsernameField } from "@/components/profile/username-field";
import { DisplayNameChoice } from "@/components/profile/display-name-choice";
import {
  UnsavedBadge,
  useFormBaseline,
  useUnsavedChanges,
} from "@/components/admin/unsaved-changes";
import { removeAvatar, setAvatar, updateProfileDetails } from "@/app/actions/profile";
import { changeUsername } from "@/app/actions/onboarding";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { uploadUserImage } from "@/lib/media/user-upload-client";
import { USER_IMAGE_TYPES } from "@/lib/media/user-image-types";
import { mediaUrl } from "@/lib/media/url";

export const BIO_MAX = 500;

export function SaveButton({ pending, disabled }: { pending: boolean; disabled?: boolean }) {
  const t = useTranslations("profile");
  return (
    <Button type="submit" disabled={pending || disabled} aria-busy={pending}>
      {pending ? t("saving") : t("save")}
    </Button>
  );
}

export function AvatarForm({
  avatarPath,
  displayName,
}: {
  avatarPath: string | null;
  displayName: string;
}) {
  const t = useTranslations("profile.avatar");
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const url = mediaUrl(avatarPath);

  const upload = (file: File) =>
    startTransition(async () => {
      const uploaded = await uploadUserImage(file, "AVATAR");
      if (!uploaded.ok) {
        toast.error(errorMessage(uploaded.error));
        return;
      }
      const res = await setAvatar(uploaded.file.id);
      if (res.error) toast.error(errorMessage(res.error));
      else {
        toast.success(t("updated"));
        router.refresh();
      }
    });

  const remove = () =>
    startTransition(async () => {
      const res = await removeAvatar();
      if (res.error) toast.error(errorMessage(res.error));
      else {
        toast.success(t("removed"));
        router.refresh();
      }
    });

  return (
    <div className="flex flex-wrap items-center gap-4">
      <span className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-3xl font-semibold text-link">
        {url ? (
          <Image
            src={url}
            alt={t("alt", { name: displayName })}
            fill
            sizes="80px"
            className="object-cover"
          />
        ) : (
          <User aria-hidden className="h-8 w-8" />
        )}
      </span>
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept={USER_IMAGE_TYPES.join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            data-testid="avatar-input"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) upload(file);
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => input.current?.click()}
          >
            {pending ? t("uploading") : url ? t("change") : t("upload")}
          </Button>
          {url && (
            <Button type="button" variant="ghost" disabled={pending} onClick={remove}>
              {t("remove")}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">{t("hint")}</p>
      </div>
    </div>
  );
}

export function DetailsForm({
  initial,
  username,
}: {
  initial: { name: string; displayNamePreference: DisplayNamePreference; bio: string };
  username: string;
}) {
  const t = useTranslations("profile");
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const fields = useFieldErrors();
  const [values, setValues] = useState(initial);
  const { dirty, markSaved } = useFormBaseline(values);
  useUnsavedChanges(dirty);
  const [pending, startTransition] = useTransition();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    fields.set({});
    startTransition(async () => {
      const res = await updateProfileDetails(values);
      if (res.error) {
        fields.set(res.fieldErrors);
        toast.error(errorMessage(res.error));
        return;
      }
      markSaved();
      toast.success(t("saved"));
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <IconField
        id="name"
        label={t("details.name")}
        icon={User}
        autoComplete="name"
        maxLength={80}
        required
        value={values.name}
        onChange={(event) => setValues({ ...values, name: event.target.value })}
        placeholder={t("details.namePlaceholder")}
        error={fields.message("name")}
      />
      <DisplayNameChoice
        value={values.displayNamePreference}
        onChange={(displayNamePreference) => setValues({ ...values, displayNamePreference })}
        name={values.name}
        username={username}
      />
      <div className="space-y-2">
        <Label htmlFor="bio">{t("details.bio")}</Label>
        <Textarea
          id="bio"
          name="bio"
          rows={4}
          maxLength={BIO_MAX}
          value={values.bio}
          onChange={(event) => setValues({ ...values, bio: event.target.value })}
          placeholder={t("details.bioPlaceholder")}
          aria-describedby="bio-count"
          aria-invalid={fields.message("bio") ? true : undefined}
          className="bg-accent/30"
        />
        <p id="bio-count" className="text-right text-xs text-muted-foreground">
          {fields.message("bio") ??
            t("details.bioCount", { count: values.bio.length, max: BIO_MAX })}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <SaveButton pending={pending} disabled={!dirty} />
        <UnsavedBadge dirty={dirty} />
      </div>
    </form>
  );
}

export function UsernameForm({
  username,
  availableFrom,
  cooldownDays,
}: {
  username: string;
  /** When the cooldown ends (ISO), or null when the name can be changed now. */
  availableFrom: string | null;
  cooldownDays: number;
}) {
  const t = useTranslations("profile.username");
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const fields = useFieldErrors();
  const [value, setValue] = useState(username);
  const dirty = value.trim().toLowerCase() !== username;
  useUnsavedChanges(dirty);
  const [pending, startTransition] = useTransition();
  const locked = availableFrom !== null;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    fields.set({});
    startTransition(async () => {
      const res = await changeUsername({ username: value });
      if (res.error) {
        fields.set(res.fieldErrors);
        toast.error(errorMessage(res.error));
        return;
      }
      toast.success(t("saved"));
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <UsernameField
        value={value}
        onChange={setValue}
        current={username}
        error={fields.message("username")}
        describedBy="username-cooldown"
        disabled={locked}
      />
      <p id="username-cooldown" className="text-xs text-muted-foreground">
        {locked
          ? t("cooldown", { date: new Date(availableFrom).toLocaleDateString() })
          : t("cooldownInfo", { days: cooldownDays })}
      </p>
      <SaveButton pending={pending} disabled={!dirty || locked} />
    </form>
  );
}
