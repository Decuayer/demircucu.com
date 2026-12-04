"use client";

import type { BlogPostStatus, RevisionStatus } from "@prisma/client";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { reviewCommunityPost, reviewPostRevision } from "@/app/actions/community-blog";
import { deleteBlogPost } from "@/app/actions/admin";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";

type Decision = "approve" | "requestChanges" | "reject" | "archive" | "republish";

/** Decisions that need a note for the author (the server refuses them without one). */
export const NOTE_REQUIRED: readonly Decision[] = ["requestChanges", "reject", "archive"];

export function decisionsFor(
  target: { kind: "post"; status: BlogPostStatus } | { kind: "revision"; status: RevisionStatus },
  canManage: boolean,
): Decision[] {
  if (target.status === "PENDING_REVIEW") return ["approve", "requestChanges", "reject"];
  if (target.kind === "post" && target.status === "PUBLISHED") return ["archive"];
  if (target.kind === "post" && target.status === "ARCHIVED" && canManage) return ["republish"];
  return [];
}

/**
 * Review decisions with a note to the author; approving publishes (or applies the revision) in
 * one transaction on the server. Deleting is for admins (`content.manage`).
 */
export function ReviewActions({
  target,
  canManage,
  title,
}: {
  target:
    | { kind: "post"; id: string; status: BlogPostStatus }
    | { kind: "revision"; id: string; status: RevisionStatus };
  canManage: boolean;
  title: string;
}) {
  const t = useTranslations("adminReview");
  const locale = useLocale();
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();
  const decisions = decisionsFor(target, canManage);

  const decide = (decision: Decision) =>
    startTransition(async () => {
      const res =
        target.kind === "post"
          ? await reviewCommunityPost(target.id, decision, note)
          : await reviewPostRevision(target.id, decision, note);
      if (res.error) {
        toast.error(errorMessage(res.error));
        return;
      }
      toast.success(t(`done.${decision}`));
      setNote("");
      router.refresh();
    });

  return (
    <div className="space-y-4" data-testid="review-actions">
      {decisions.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="review-note">{t("note")}</Label>
          <Textarea
            id="review-note"
            rows={3}
            maxLength={2000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            aria-describedby="review-note-hint"
          />
          <p id="review-note-hint" className="text-xs text-muted-foreground">
            {t("noteHint")}
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {decisions.map((decision) => (
          <Button
            key={decision}
            type="button"
            variant={
              decision === "approve" || decision === "republish"
                ? "default"
                : decision === "reject"
                  ? "destructive"
                  : "outline"
            }
            disabled={pending || (NOTE_REQUIRED.includes(decision) && !note.trim())}
            onClick={() => decide(decision)}
          >
            {t(`decisions.${decision}`)}
          </Button>
        ))}
        {canManage && target.kind === "post" && (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={pending}
            onClick={() => setConfirmDelete(true)}
          >
            {t("delete")}
          </Button>
        )}
      </div>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteBody", { title })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                startTransition(async () => {
                  const res = await deleteBlogPost(target.id);
                  setConfirmDelete(false);
                  if (res.error) {
                    toast.error(errorMessage(res.error));
                    return;
                  }
                  toast.success(t("deleted"));
                  router.push(`/${locale}/admin/blog/review`);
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
