"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  startPostRevision,
  withdrawCommunityPost,
  withdrawPostRevision,
} from "@/app/actions/community-blog";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";

/** "Start editing" on a published post: opens a revision; the live post stays as it is. */
export function StartRevisionButton({ postId }: { postId: string }) {
  const t = useTranslations("writer");
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res = await startPostRevision(postId);
          if (res.error) toast.error(errorMessage(res.error));
          else router.refresh();
        })
      }
    >
      {t("startRevision")}
    </Button>
  );
}

/** Takes a post or revision back from review so it can be edited again. */
export function WithdrawButton({ kind, id }: { kind: "post" | "revision"; id: string }) {
  const t = useTranslations("writer");
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const res =
            kind === "post" ? await withdrawCommunityPost(id) : await withdrawPostRevision(id);
          if (res.error) toast.error(errorMessage(res.error));
          else router.refresh();
        })
      }
    >
      {t("withdraw")}
    </Button>
  );
}
