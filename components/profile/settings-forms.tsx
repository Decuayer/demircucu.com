"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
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
import { setBlogStatusEmails } from "@/app/actions/notifications";
import { signOutOtherSessions } from "@/app/actions/profile";
import { deleteOwnAccount } from "@/app/actions/admin-users";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { navigateTo } from "@/lib/react/navigate";

/** Saved on toggle: one switch needs no save button. */
export function StatusEmailsSwitch({ enabled: initial }: { enabled: boolean }) {
  const t = useTranslations("profile.notifications");
  const errorMessage = useActionErrorMessage();
  const [enabled, setEnabled] = useState(initial);
  const [pending, startTransition] = useTransition();

  const change = (next: boolean) => {
    setEnabled(next);
    startTransition(async () => {
      const res = await setBlogStatusEmails(next);
      if (res.error) {
        setEnabled(!next);
        toast.error(errorMessage(res.error));
      } else toast.success(t("updated"));
    });
  };

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1">
        <Label htmlFor="status-emails">{t("statusEmails")}</Label>
        <p id="status-emails-hint" className="text-sm text-muted-foreground">
          {t("statusEmailsHint")}
        </p>
      </div>
      <Switch
        id="status-emails"
        checked={enabled}
        disabled={pending}
        onCheckedChange={change}
        aria-describedby="status-emails-hint"
      />
    </div>
  );
}

export function SignOutOthersButton() {
  const t = useTranslations("profile.security");
  const errorMessage = useActionErrorMessage();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={pending}
      aria-busy={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await signOutOtherSessions();
          if (res.error) toast.error(errorMessage(res.error));
          else toast.success(t("signedOutOthers"));
        })
      }
    >
      {t("signOutOthers")}
    </Button>
  );
}

/**
 * Account deletion: the choice for published posts, the username typed as confirmation, then a
 * last dialog. The server deletes in one transaction (lib/admin/users.ts `deleteAccount`).
 */
export function DeleteAccountForm({ username, hasPosts }: { username: string; hasPosts: boolean }) {
  const t = useTranslations("profile.danger");
  const locale = useLocale();
  const errorMessage = useActionErrorMessage();
  const [posts, setPosts] = useState<"anonymize" | "remove">("anonymize");
  const [typed, setTyped] = useState("");
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const confirmed = typed.trim().toLowerCase() === username;

  const remove = () =>
    startTransition(async () => {
      const res = await deleteOwnAccount({ posts });
      if (res.error) {
        setOpen(false);
        toast.error(errorMessage(res.error));
        return;
      }
      navigateTo(`/${locale}`);
    });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed) setOpen(true);
      }}
    >
      {hasPosts && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("posts")}</legend>
          {(["anonymize", "remove"] as const).map((option) => (
            <label key={option} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="posts"
                value={option}
                checked={posts === option}
                onChange={() => setPosts(option)}
                className="accent-primary"
              />
              {option === "anonymize" ? t("postsAnonymize") : t("postsRemove")}
            </label>
          ))}
        </fieldset>
      )}
      <div className="space-y-2">
        <Label htmlFor="delete-confirm">{t("confirmLabel", { username })}</Label>
        <Input
          id="delete-confirm"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={t("confirmPlaceholder")}
          className="bg-background"
        />
      </div>
      <Button type="submit" variant="destructive" disabled={!confirmed || pending}>
        {t("delete")}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("dialogTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("dialogBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={remove}>
              {pending ? t("deleting") : t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}
