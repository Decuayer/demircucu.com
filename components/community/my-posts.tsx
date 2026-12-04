"use client";

import type { BlogPostStatus } from "@prisma/client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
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
  deleteCommunityPost,
  submitCommunityPost,
  withdrawCommunityPost,
} from "@/app/actions/community-blog";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";

/** Edit, submit, withdraw and delete for one row of "My posts". */
export function PostRowActions({
  postId,
  title,
  status,
}: {
  postId: string;
  title: string;
  status: BlogPostStatus;
}) {
  const t = useTranslations("myPosts");
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState(false);

  const run = (action: () => Promise<{ error?: string }>, success: string) =>
    startTransition(async () => {
      const res = await action();
      if (res.error) toast.error(errorMessage(res.error));
      else {
        toast.success(success);
        router.refresh();
      }
    });

  const canSubmit = status === "DRAFT" || status === "CHANGES_REQUESTED" || status === "REJECTED";
  const canDelete = status !== "PUBLISHED" && status !== "PENDING_REVIEW";

  return (
    <div className="flex flex-wrap gap-2">
      <Link
        href={`/profile/posts/${postId}`}
        className={buttonVariants({ size: "sm", variant: "outline" })}
      >
        {status === "PENDING_REVIEW" || status === "ARCHIVED" ? t("view") : t("edit")}
      </Link>
      {canSubmit && (
        <Button
          size="sm"
          disabled={pending}
          onClick={() => run(() => submitCommunityPost(postId), t("submitted"))}
        >
          {t("submit")}
        </Button>
      )}
      {status === "PENDING_REVIEW" && (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => run(() => withdrawCommunityPost(postId), t("withdrawn"))}
        >
          {t("withdraw")}
        </Button>
      )}
      {canDelete && (
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => setConfirm(true)}>
          {t("delete")}
        </Button>
      )}
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("delete")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteConfirm", { title })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirm(false);
                run(() => deleteCommunityPost(postId), t("deleted"));
              }}
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
