"use client";

import type { DisplayNamePreference, Role } from "@prisma/client";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  UnsavedBadge,
  useFormBaseline,
  useUnsavedChanges,
} from "@/components/admin/unsaved-changes";
import {
  banUser,
  deleteUserAccount,
  setUserRole,
  unbanUser,
  updateUserProfile,
} from "@/app/actions/admin-users";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";

type Result = { error?: string; fieldErrors?: Record<string, string[]> };

function useRun() {
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<Result>, success: string, after?: () => void) =>
    startTransition(async () => {
      const res = await action();
      if (res.error) {
        toast.error(errorMessage(res.error));
        return;
      }
      toast.success(success);
      after?.();
      router.refresh();
    });
  return { pending, run };
}

export function ProfileEditForm({
  userId,
  initial,
  hasAvatar,
}: {
  userId: string;
  initial: {
    name: string;
    username: string;
    bio: string;
    displayNamePreference: DisplayNamePreference;
  };
  hasAvatar: boolean;
}) {
  const t = useTranslations("adminUsers");
  const [values, setValues] = useState(initial);
  const { dirty, markSaved } = useFormBaseline(values);
  useUnsavedChanges(dirty);
  const { pending, run } = useRun();
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => updateUserProfile(userId, { ...values, bio: values.bio || null }),
          t("saved"),
          markSaved,
        );
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="user-name">{t("name")}</Label>
          <Input
            id="user-name"
            value={values.name}
            maxLength={80}
            onChange={(event) => setValues({ ...values, name: event.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="user-username">{t("username")}</Label>
          <Input
            id="user-username"
            value={values.username}
            maxLength={30}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => setValues({ ...values, username: event.target.value })}
            aria-describedby="user-username-hint"
          />
          <p id="user-username-hint" className="text-xs text-muted-foreground">
            {t("usernameHint")}
          </p>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="user-bio">{t("bio")}</Label>
        <Textarea
          id="user-bio"
          rows={3}
          maxLength={500}
          value={values.bio}
          onChange={(event) => setValues({ ...values, bio: event.target.value })}
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("displayName")}</legend>
        <div className="flex flex-wrap gap-4">
          {(["FULL_NAME", "USERNAME"] as const).map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="displayNamePreference"
                checked={values.displayNamePreference === option}
                onChange={() => setValues({ ...values, displayNamePreference: option })}
                className="accent-primary"
              />
              {t(`displayNames.${option}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={pending || !dirty}>
          {t("save")}
        </Button>
        <UnsavedBadge dirty={dirty} />
        {hasAvatar && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() =>
              run(() => updateUserProfile(userId, { removeAvatar: true }), t("avatarRemoved"))
            }
          >
            {t("removeAvatar")}
          </Button>
        )}
      </div>
    </form>
  );
}

export function BanForm({ userId, banned }: { userId: string; banned: boolean }) {
  const t = useTranslations("adminUsers");
  const [permanent, setPermanent] = useState(false);
  const [until, setUntil] = useState("");
  const [reason, setReason] = useState("");
  const { pending, run } = useRun();
  if (banned) {
    return (
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => run(() => unbanUser(userId), t("unbanned"))}
      >
        {t("unban")}
      </Button>
    );
  }
  const valid = reason.trim().length >= 3 && (permanent || until !== "");
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () =>
            banUser(userId, { until: permanent ? null : new Date(until).toISOString(), reason }),
          t("bannedDone"),
          () => setReason(""),
        );
      }}
    >
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={permanent}
          onChange={(event) => setPermanent(event.target.checked)}
          className="accent-primary"
        />
        {t("permanent")}
      </label>
      {!permanent && (
        <div className="space-y-2">
          <Label htmlFor="ban-until">{t("until")}</Label>
          <Input
            id="ban-until"
            type="datetime-local"
            value={until}
            onChange={(event) => setUntil(event.target.value)}
            className="max-w-xs"
          />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="ban-reason">{t("reason")}</Label>
        <Textarea
          id="ban-reason"
          rows={2}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
      <Button type="submit" variant="destructive" disabled={pending || !valid}>
        {t("ban")}
      </Button>
    </form>
  );
}

export function RoleForm({ userId, role }: { userId: string; role: Role }) {
  const t = useTranslations("adminUsers");
  const [value, setValue] = useState<Role>(role);
  const { pending, run } = useRun();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => setUserRole(userId, value), t("roleChanged"));
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="user-role">{t("role")}</Label>
        <select
          id="user-role"
          value={value}
          onChange={(event) =>
            setValue(
              event.target.value === "ADMIN"
                ? "ADMIN"
                : event.target.value === "MODERATOR"
                  ? "MODERATOR"
                  : "USER",
            )
          }
          className="block h-9 rounded-md border border-input bg-background px-2 text-sm"
        >
          {(["USER", "MODERATOR", "ADMIN"] as const).map((option) => (
            <option key={option} value={option}>
              {t(`roles.${option}`)}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="outline" disabled={pending || value === role}>
        {t("changeRole")}
      </Button>
    </form>
  );
}

export function DeleteUserForm({ userId, label }: { userId: string; label: string }) {
  const t = useTranslations("adminUsers");
  const locale = useLocale();
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [posts, setPosts] = useState<"anonymize" | "remove">("anonymize");
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-3">
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">{t("deletePosts")}</legend>
        {(["anonymize", "remove"] as const).map((option) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="delete-posts"
              checked={posts === option}
              onChange={() => setPosts(option)}
              className="accent-primary"
            />
            {t(`deleteModes.${option}`)}
          </label>
        ))}
      </fieldset>
      <Button type="button" variant="destructive" onClick={() => setOpen(true)}>
        {t("delete")}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle", { name: label })}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const res = await deleteUserAccount(userId, { posts });
                  setOpen(false);
                  if (res.error) {
                    toast.error(errorMessage(res.error));
                    return;
                  }
                  toast.success(t("deleted"));
                  router.push(`/${locale}/admin/users`);
                })
              }
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
